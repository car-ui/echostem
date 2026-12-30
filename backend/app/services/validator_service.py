"""Deterministic Verification Gate: Pydantic + NetworkX + SymPy + Confidence Flagging."""
from __future__ import annotations

import networkx as nx
from sympy import Eq, Symbol, sympify

from app.config import settings
from app.models.schemas import (
    ChapterPack,
    DiagramGraph,
    EquationNode,
    EquationTree,
    EquationValidationReport,
    GraphValidationReport,
    PlotSeries,
    PlotValidationReport,
    StemElement,
)


_ALLOWED_FUNCS = {"Eq", "sqrt", "Rational", "Abs", "Tuple", "sin", "cos", "tan", "log", "exp"}
_ALLOWED_CONSTANTS = {"pi"}


def _assert_safe_expression(expr: str) -> set[str]:
    """
    sympify() uses eval(), and `sympy_raw` can come from an LLM (untrusted).
    Whitelist the AST before evaluating so only plain math is ever executed.
    Returns the set of discovered identifier symbols matching [A-Za-z][A-Za-z0-9_]*.
    """
    import ast
    import re

    if len(expr) > 400:
        raise ValueError("expression too long")
    tree = ast.parse(expr, mode="eval")
    nodes = list(ast.walk(tree))
    if len(nodes) > 120:
        raise ValueError("expression AST exceeds node limit (120)")

    def _ast_depth(n: ast.AST) -> int:
        children = list(ast.iter_child_nodes(n))
        return 1 + max((_ast_depth(c) for c in children), default=0)

    if _ast_depth(tree) > 16:
        raise ValueError("expression AST exceeds depth limit (16)")

    discovered_symbols: set[str] = set()
    ident_re = re.compile(r"^[A-Za-z][A-Za-z0-9_]*$")
    for node in nodes:
        if isinstance(node, ast.Call):
            if not (isinstance(node.func, ast.Name) and node.func.id in _ALLOWED_FUNCS):
                raise ValueError("function call not allowed in sympy_raw")
            if node.keywords:
                raise ValueError("keyword arguments not allowed")
        elif isinstance(node, ast.Name):
            if node.id not in _ALLOWED_FUNCS and node.id not in _ALLOWED_CONSTANTS:
                if not ident_re.match(node.id) or node.id.startswith("_"):
                    raise ValueError(f"invalid symbol '{node.id}'")
                discovered_symbols.add(node.id)
        elif isinstance(node, ast.Constant):
            if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
                raise ValueError("only numeric constants allowed")
        elif isinstance(node, ast.BinOp) and isinstance(node.op, ast.Pow):
            # Reject nested exponentiation in BOTH base and exponent (e.g. (2**12)**12 or 2**(2**12))
            for sub in ast.walk(node.right):
                if isinstance(sub, ast.BinOp) and isinstance(sub.op, ast.Pow):
                    raise ValueError("nested exponentiation is not allowed")
            for sub in ast.walk(node.left):
                if isinstance(sub, ast.BinOp) and isinstance(sub.op, ast.Pow):
                    raise ValueError("nested exponentiation is not allowed")

            def _simple_num(n: ast.AST) -> float | None:
                if isinstance(n, ast.Constant) and not isinstance(n.value, bool) and isinstance(n.value, (int, float)):
                    return float(n.value)
                if isinstance(n, ast.UnaryOp) and isinstance(n.op, (ast.USub, ast.UAdd)):
                    inner = _simple_num(n.operand)
                    if inner is not None:
                        return -inner if isinstance(n.op, ast.USub) else inner
                if isinstance(n, ast.BinOp) and isinstance(n.op, ast.Div):
                    num = _simple_num(n.left)
                    den = _simple_num(n.right)
                    if num is not None and den is not None and den != 0:
                        return num / den
                return None

            exp_val = _simple_num(node.right)
            if exp_val is None:
                raise ValueError("exponent must be a simple numeric constant <= 12")
            if abs(exp_val) > 12:
                raise ValueError("exponent magnitude exceeds safe limit (12)")
        elif not isinstance(
            node,
            (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Load, ast.Add, ast.Sub,
             ast.Mult, ast.Div, ast.Pow, ast.USub, ast.UAdd),
        ):
            raise ValueError(f"disallowed syntax: {type(node).__name__}")
    return discovered_symbols


def _check_unit_and_circuit_consistency(graph: DiagramGraph) -> tuple[list[str], list[str], set[str]]:
    """
    Table-driven role-to-unit sanity checks and parallel-resistor consistency check.
    Returns (warning_messages, typed_warning_codes, flagged_node_ids).
    """
    import re

    warnings: list[str] = []
    codes: list[str] = []
    flagged_nodes: set[str] = set()

    # 1. Table-driven role-to-unit sanity rules
    bad_unit_rules = {
        "resistor": [
            (r"(?<![A-Za-z])(m/s|kg|Hz)(?![A-Za-z])", "UNIT_MISMATCH_RESISTOR"),
            (r"^\s*\d+(?:\.\d+)?\s*A\s*$", "UNIT_MISMATCH_RESISTOR"),
        ],
        "power_source": [
            (r"Ω|ohm", "UNIT_MISMATCH_POWER_SOURCE"),
        ],
    }
    for node in graph.nodes:
        val = (node.value or "").strip()
        if not val:
            continue
        role = node.role.lower()
        for pattern, code in bad_unit_rules.get(role, []):
            if re.search(pattern, val, re.IGNORECASE):
                warnings.append(f"Unit sanity warning: {role} '{node.id}' has incompatible value '{val}'.")
                codes.append(code)
                flagged_nodes.add(node.id)

    # 2. Parallel-resistor consistency check (matches resistors sharing identical (in, out) endpoints)
    resistors_by_id = {}
    for node in graph.nodes:
        if node.role.lower() == "resistor" and node.value:
            m = re.search(r"(\d+(?:\.\d+)?)\s*(?:Ω|ohms?)", node.value, re.IGNORECASE)
            if m:
                resistors_by_id[node.id] = float(m.group(1))

    if len(resistors_by_id) >= 2:
        groups: dict[tuple[str, str], list[tuple[str, float]]] = {}
        for rid, r_val in resistors_by_id.items():
            ins = {e.source for e in graph.edges if e.target == rid and e.edge_type != "measures_across"}
            outs = {e.target for e in graph.edges if e.source == rid and e.edge_type != "measures_across"}
            if len(ins) == 1 and len(outs) == 1:
                key = (next(iter(ins)), next(iter(outs)))
                groups.setdefault(key, []).append((rid, r_val))

        for (_, dst), items in groups.items():
            r_vals = [rv for _, rv in items]
            if len(r_vals) >= 2 and all(r > 0 for r in r_vals):
                rp_calc = 1.0 / sum(1.0 / r for r in r_vals)
                dst_node = next((n for n in graph.nodes if n.id == dst), None)
                if dst_node and dst_node.value:
                    m_rp = re.search(r"Rp\s*=\s*(\d+(?:\.\d+)?)", dst_node.value, re.IGNORECASE)
                    if m_rp:
                        stated_rp = float(m_rp.group(1))
                        if abs(stated_rp - rp_calc) > max(0.1, 0.05 * rp_calc):
                            warnings.append(
                                f"Parallel-resistor consistency mismatch: stated Rp={stated_rp} Ω at '{dst}' differs from calculated Rp={rp_calc:.2f} Ω."
                            )
                            codes.append("PARALLEL_RP_MISMATCH")
                            flagged_nodes.add(dst)
                # Generalize meter lookup by role=='meter' + Ampere value rather than id=='ammeter'
                battery = next((n for n in graph.nodes if n.role.lower() == "power_source" and n.value), None)
                ammeter = next(
                    (
                        n
                        for n in graph.nodes
                        if n.role.lower() == "meter" and n.value and re.search(r"\d+(?:\.\d+)?\s*A\b", n.value)
                    ),
                    None,
                )
                if battery and ammeter:
                    mv = re.search(r"(\d+(?:\.\d+)?)\s*V", battery.value or "")
                    mi = re.search(r"(\d+(?:\.\d+)?)\s*A", ammeter.value or "")
                    if mv and mi:
                        v_val = float(mv.group(1))
                        i_stated = float(mi.group(1))
                        i_calc = v_val / rp_calc
                        if abs(i_stated - i_calc) > max(0.1, 0.05 * i_calc):
                            warnings.append(
                                f"Parallel-resistor consistency mismatch: stated meter I={i_stated} A differs from V/Rp={v_val}/{rp_calc:.2f}={i_calc:.2f} A."
                            )
                            codes.append("PARALLEL_CURRENT_MISMATCH")
                            flagged_nodes.add(ammeter.id)
    return warnings, sorted(set(codes)), flagged_nodes


def validate_diagram_graph(graph: DiagramGraph) -> DiagramGraph:
    """Validate node/edge topology using NetworkX and flag low-confidence labels."""
    threshold = settings.confidence_review_threshold
    node_ids = {n.id for n in graph.nodes}
    warnings: list[str] = []
    low_conf: list[str] = []

    for node in graph.nodes:
        if node.confidence < threshold and not node.teacher_verified:
            node.needs_review = True
            low_conf.append(node.id)
        elif node.teacher_verified:
            node.needs_review = False

    # Filter dangling edges and flag for review instead of silently treating as verified
    valid_edges = []
    dangling = 0
    for edge in graph.edges:
        if edge.source in node_ids and edge.target in node_ids:
            valid_edges.append(edge)
        else:
            dangling += 1
            warnings.append(
                f"Dangling edge '{edge.source}' -> '{edge.target}' references missing node; human review required."
            )

    graph.edges = valid_edges

    # Build undirected graph for connectivity analysis
    g_nx = nx.Graph()
    for nid in node_ids:
        g_nx.add_node(nid)
    for edge in valid_edges:
        g_nx.add_edge(edge.source, edge.target)

    components = nx.number_connected_components(g_nx) if len(node_ids) > 0 else 0
    isolated = [nid for nid, deg in g_nx.degree() if deg == 0] if len(node_ids) > 1 else []

    warning_codes: list[str] = []
    if dangling > 0:
        warning_codes.append("DANGLING_EDGES")
    if components > 1:
        warning_codes.append("DISCONNECTED_COMPONENTS")
        warnings.append(
            f"Diagram has {components} disconnected components; verify if a wire or pathway edge was missed."
        )
    if isolated:
        warning_codes.append("ISOLATED_NODES")
        warnings.append(f"Isolated nodes without edges: {', '.join(isolated)}.")
    if low_conf:
        warning_codes.append("LOW_MODEL_CONFIDENCE")
        warnings.append(
            f"{len(low_conf)} node(s) below {int(threshold * 100)}% confidence flagged for teacher verification."
        )

    sem_warnings, sem_codes, sem_flagged = _check_unit_and_circuit_consistency(graph)
    warnings.extend(sem_warnings)
    warning_codes.extend(sem_codes)
    # Circuit closed-loop sanity check: if a power_source exists in a >=3-node circuit, it should have degree >= 2
    power_nodes = [n.id for n in graph.nodes if n.role.lower() == "power_source"]
    if power_nodes and len(graph.nodes) >= 3:
        for pid in power_nodes:
            if g_nx.degree(pid) < 2:
                warning_codes.append("CIRCUIT_OPEN_LOOP")
                warnings.append(f"Power source '{pid}' has fewer than 2 connections; circuit may be missing a return loop.")
                sem_flagged.add(pid)
    for node in graph.nodes:
        if node.id in sem_flagged and not node.teacher_verified:
            node.needs_review = True

    requires_review = bool(warning_codes)

    graph.validation = GraphValidationReport(
        schema_valid=True,
        connected_components=components,
        dangling_edges=dangling,
        isolated_nodes=len(isolated),
        low_confidence_nodes=low_conf,
        warnings=warnings,
        warning_codes=sorted(set(warning_codes)),
        requires_educator_review=requires_review,
    )
    return graph


def find_interpolated_roots(points: list, tol: float = 1e-6) -> list[float]:
    """Return deduplicated roots via exact zeros or linear interpolation across sign changes (Section 05)."""
    ordered = sorted(points, key=lambda p: p.x)
    roots: list[float] = []

    def _add(val: float) -> None:
        if not any(abs(val - r) <= max(tol, 1e-3) for r in roots):
            roots.append(round(val, 4))

    for i, p in enumerate(ordered):
        if abs(p.y) <= tol:
            _add(p.x)
        if i + 1 < len(ordered):
            q = ordered[i + 1]
            if p.y * q.y < 0 and q.x != p.x:
                t = -p.y / (q.y - p.y)
                _add(p.x + t * (q.x - p.x))
    return sorted(roots)


def validate_plot_series(plot: PlotSeries) -> PlotSeries:
    """Validate 2D coordinate plot monotonicity, finite values, axis bounds, and landmarks."""
    import math

    warnings: list[str] = []
    if plot.x_axis.max_val <= plot.x_axis.min_val:
        warnings.append("X-axis max must exceed min.")
    if plot.y_axis.max_val <= plot.y_axis.min_val:
        warnings.append("Y-axis max must exceed min.")

    raw_pts = plot.points
    for p in raw_pts:
        if not (math.isfinite(p.x) and math.isfinite(p.y)):
            raise ValueError("Plot contains non-finite coordinates.")
        if p.x < plot.x_axis.min_val or p.x > plot.x_axis.max_val:
            warnings.append(f"Point x={p.x} lies outside x-axis range [{plot.x_axis.min_val}, {plot.x_axis.max_val}].")
        if p.y < plot.y_axis.min_val or p.y > plot.y_axis.max_val:
            warnings.append(f"Point y={p.y} lies outside y-axis range [{plot.y_axis.min_val}, {plot.y_axis.max_val}].")

    monotonic = all(raw_pts[i].x <= raw_pts[i + 1].x for i in range(len(raw_pts) - 1))
    if not monotonic:
        plot.needs_review = True
        warnings.append("Input X coordinates were out of order and have been sorted ascending; educator review required.")
    pts = sorted(raw_pts, key=lambda p: p.x)
    plot.points = pts

    # Axis range coverage check: a line/curve plot should span at least half of its declared x-axis
    x_span = plot.x_axis.max_val - plot.x_axis.min_val
    if x_span > 0 and len(pts) >= 2:
        covered = pts[-1].x - pts[0].x
        if covered < 0.5 * x_span and not plot.teacher_verified:
            plot.needs_review = True
            warnings.append(
                f"PLOT_SPARSE_RANGE: sampled points cover only {round(100 * covered / x_span, 1)}% of the declared x-axis range."
            )

    landmarks = sum(1 for p in pts if p.landmark is not None)
    if landmarks == 0:
        warnings.append("No key landmarks (roots/peaks/intercepts) annotated on plot.")

    # Semantic landmark sanity checks
    for i, p in enumerate(pts):
        if p.landmark_kind == "root" and abs(p.y) > settings.plot_residual_abs_tol:
            plot.needs_review = True
            warnings.append(f"Landmark marked 'root' at ({p.x}, {p.y}) has |y| > {settings.plot_residual_abs_tol}; verify zero crossing.")
        if p.landmark_kind == "vertex_min" and 0 < i < len(pts) - 1:
            if not (pts[i - 1].y >= p.y and pts[i + 1].y >= p.y):
                plot.needs_review = True
                warnings.append(f"Landmark marked 'vertex_min' at ({p.x}, {p.y}) is not a local minimum of neighboring points.")
        if p.landmark_kind == "vertex_max" and 0 < i < len(pts) - 1:
            if not (pts[i - 1].y <= p.y and pts[i + 1].y <= p.y):
                plot.needs_review = True
                warnings.append(f"Landmark marked 'vertex_max' at ({p.x}, {p.y}) is not a local maximum of neighboring points.")

    # Cross-check plot points against simple y = f(x) equation_hint when parseable
    hint = (plot.equation_hint or "").strip()
    if "=" in hint and "(" not in hint:
        rhs = hint.split("=", 1)[1].strip().replace("^", "**")
        try:
            syms = _assert_safe_expression(rhs)
            if syms == {"x"}:
                x_sym = Symbol("x")
                expr = sympify(rhs, locals={"x": x_sym})
                for p in pts:
                    expected_y = float(expr.subs(x_sym, p.x))
                    tol = max(settings.plot_residual_abs_tol, settings.plot_residual_rel_tol * abs(expected_y))
                    if abs(expected_y - p.y) > tol:
                        plot.needs_review = True
                        warnings.append(
                            f"Plot point ({p.x}, {p.y}) deviates from equation_hint '{plot.equation_hint}' (expected y≈{expected_y:.2f})."
                        )
                        break
        except Exception:
            pass

    if plot.confidence < settings.confidence_review_threshold and not plot.teacher_verified:
        plot.needs_review = True
        warnings.append("Plot extraction confidence below threshold; flagged for review.")

    # Wire continuous sign-change root interpolation into validation (Dec 30 Page 6)
    interp_roots = find_interpolated_roots(pts)
    marked_roots = [p.x for p in pts if p.landmark_kind == "root"]
    if interp_roots and not marked_roots and len(pts) >= 3:
        x_span = max(1e-6, plot.x_axis.max_val - plot.x_axis.min_val)
        if any(plot.x_axis.min_val <= r <= plot.x_axis.max_val for r in interp_roots):
            warnings.append(f"Interpolated sign-change root(s) detected at x={interp_roots} (span={x_span:.2f}).")

    plot.validation = PlotValidationReport(
        schema_valid=True,
        monotonic_x=monotonic,
        point_count=len(pts),
        landmark_count=landmarks,
        warnings=warnings,
    )
    return plot


def _walk_equation_tree(
    node: EquationNode,
    depth: int = 1,
    seen_ids: set[str] | None = None,
) -> tuple[int, int, list[str]]:
    if seen_ids is None:
        seen_ids = set()
    errs: list[str] = []
    if depth > 12:
        errs.append("Equation tree exceeds maximum depth of 12.")
        return 1, depth, errs
    if node.id in seen_ids:
        errs.append(f"Duplicate equation node ID '{node.id}'.")
    seen_ids.add(node.id)

    count = 1
    max_d = depth
    for child in node.children:
        c, d, child_errs = _walk_equation_tree(child, depth + 1, seen_ids)
        count += c
        max_d = max(max_d, d)
        errs.extend(child_errs)
    return count, max_d, errs


def validate_equation_tree(eq_tree: EquationTree) -> EquationTree:
    """Deterministically check SymPy parseability and AST bounds (does not prove visual match)."""
    warnings: list[str] = []
    node_count, max_depth, tree_errs = _walk_equation_tree(eq_tree.root)
    warnings.extend(tree_errs)
    if node_count > 120:
        warnings.append(f"Equation tree has {node_count} nodes (exceeds 120 limit).")
    if tree_errs or node_count > 120:
        eq_tree.needs_review = True

    sympy_ok = False
    sympy_repr = None

    raw_expr = (eq_tree.sympy_raw or "").strip()
    if raw_expr:
        try:
            import concurrent.futures
            from sympy import Abs, Rational, Tuple, cos, exp, log, pi, sin, sqrt, tan

            discovered = _assert_safe_expression(raw_expr)
            local_ns = {
                "Eq": Eq,
                "sqrt": sqrt,
                "Rational": Rational,
                "Abs": Abs,
                "Tuple": Tuple,
                "sin": sin,
                "cos": cos,
                "tan": tan,
                "log": log,
                "exp": exp,
                "pi": pi,
                **{name: Symbol(name) for name in discovered},
            }
            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                fut = pool.submit(sympify, raw_expr, local_ns)
                parsed = fut.result(timeout=2.0)
            sympy_ok = parsed is not None
            sympy_repr = str(parsed)
            # Cross-representation check: if LaTeX has ± / \pm, sympy_raw must encode multiple branches (Tuple)
            if ("\\pm" in eq_tree.latex or "±" in eq_tree.latex) and not raw_expr.startswith("Tuple("):
                warnings.append(
                    "MISSING_PM_BRANCH: LaTeX contains '±' but sympy_raw encodes only a single branch instead of Tuple(...)."
                )
                eq_tree.needs_review = True
        except Exception as exc:
            warnings.append(f"SymPy parsing failed for '{raw_expr}': {exc}")
            eq_tree.needs_review = True
    else:
        warnings.append("No sympy_raw string provided; symbolic parsing skipped.")
        eq_tree.needs_review = True

    if eq_tree.confidence < settings.confidence_review_threshold and not eq_tree.teacher_verified:
        eq_tree.needs_review = True
        warnings.append("Equation confidence below threshold; flagged for review.")

    eq_tree.validation = EquationValidationReport(
        schema_valid=True,
        sympy_parseable=sympy_ok,
        visual_grounding_verified=False,
        sympy_expression=sympy_repr,
        node_count=node_count,
        max_depth=max_depth,
        warnings=warnings,
    )
    return eq_tree


def validate_stem_element(element: StemElement) -> StemElement:
    if isinstance(element, DiagramGraph):
        return validate_diagram_graph(element)
    if isinstance(element, PlotSeries):
        return validate_plot_series(element)
    return validate_equation_tree(element)


def validate_chapter_pack(pack: ChapterPack) -> ChapterPack:
    pack.elements = [validate_stem_element(el) for el in pack.elements]
    return pack
