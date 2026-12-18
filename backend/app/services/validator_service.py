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


_ALLOWED_FUNCS = {"Eq", "sqrt", "Rational", "Abs"}


def _assert_safe_expression(expr: str, known_names: set[str]) -> None:
    """
    sympify() uses eval(), and `sympy_raw` can come from an LLM (untrusted).
    Whitelist the AST before evaluating so only plain math is ever executed.
    """
    import ast

    if len(expr) > 400:
        raise ValueError("expression too long")
    tree = ast.parse(expr, mode="eval")
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            if not (isinstance(node.func, ast.Name) and node.func.id in _ALLOWED_FUNCS):
                raise ValueError("function call not allowed in sympy_raw")
            if node.keywords:
                raise ValueError("keyword arguments not allowed")
        elif isinstance(node, ast.Name):
            if node.id not in known_names and node.id not in _ALLOWED_FUNCS:
                raise ValueError(f"unknown symbol '{node.id}'")
        elif isinstance(node, ast.Constant):
            if not isinstance(node.value, (int, float)):
                raise ValueError("only numeric constants allowed")
        elif not isinstance(
            node,
            (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Load, ast.Add, ast.Sub,
             ast.Mult, ast.Div, ast.Pow, ast.USub, ast.UAdd),
        ):
            raise ValueError(f"disallowed syntax: {type(node).__name__}")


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

    # Filter or count dangling edges
    valid_edges = []
    dangling = 0
    for edge in graph.edges:
        if edge.source in node_ids and edge.target in node_ids:
            valid_edges.append(edge)
        else:
            dangling += 1
            warnings.append(
                f"Removed dangling edge '{edge.source}' -> '{edge.target}' referencing missing node."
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

    if components > 1:
        warnings.append(
            f"Diagram has {components} disconnected components; verify if a wire or pathway edge was missed."
        )
    if isolated:
        warnings.append(f"Isolated nodes without edges: {', '.join(isolated)}.")
    if low_conf:
        warnings.append(
            f"{len(low_conf)} node(s) below {int(threshold * 100)}% confidence flagged for teacher verification."
        )

    graph.validation = GraphValidationReport(
        schema_valid=True,
        connected_components=components,
        dangling_edges=dangling,
        isolated_nodes=len(isolated),
        low_confidence_nodes=low_conf,
        warnings=warnings,
    )
    return graph


def validate_plot_series(plot: PlotSeries) -> PlotSeries:
    """Validate 2D coordinate plot monotonicity, bounds, and landmark count."""
    warnings: list[str] = []
    raw_pts = plot.points
    monotonic = all(raw_pts[i].x <= raw_pts[i + 1].x for i in range(len(raw_pts) - 1))
    if not monotonic:
        warnings.append("Input X coordinates were out of order and have been sorted ascending.")
    pts = sorted(raw_pts, key=lambda p: p.x)
    plot.points = pts

    landmarks = sum(1 for p in pts if p.landmark is not None)
    if landmarks == 0:
        warnings.append("No key landmarks (roots/peaks/intercepts) annotated on plot.")

    if plot.confidence < settings.confidence_review_threshold:
        plot.needs_review = True
        warnings.append("Plot extraction confidence below threshold; flagged for review.")

    plot.validation = PlotValidationReport(
        schema_valid=True,
        monotonic_x=monotonic,
        point_count=len(pts),
        landmark_count=landmarks,
        warnings=warnings,
    )
    return plot


def _walk_equation_tree(node: EquationNode, depth: int = 1) -> tuple[int, int]:
    count = 1
    max_d = depth
    for child in node.children:
        c, d = _walk_equation_tree(child, depth + 1)
        count += c
        max_d = max(max_d, d)
    return count, max_d


def validate_equation_tree(eq_tree: EquationTree) -> EquationTree:
    """Deterministically verify mathematical expression via SymPy + AST tree checks."""
    warnings: list[str] = []
    node_count, max_depth = _walk_equation_tree(eq_tree.root)
    sympy_ok = False
    sympy_repr = None

    raw_expr = (eq_tree.sympy_raw or "").strip()
    if raw_expr:
        try:
            # Safe symbol namespace for common NCERT STEM variables
            local_ns = {
                "Eq": Eq,
                **{
                    name: Symbol(name)
                    for name in [
                        "x", "y", "z", "a", "b", "c", "d", "t", "n",
                        "V", "I", "R", "R1", "R2", "R3", "Rp", "Rs",
                        "H", "P", "Q", "W", "F", "m", "g", "v", "u", "f",
                    ]
                },
            }
            _assert_safe_expression(raw_expr, set(local_ns))
            parsed = sympify(raw_expr, locals=local_ns)
            sympy_ok = parsed is not None
            sympy_repr = str(parsed)
        except Exception as exc:
            warnings.append(f"SymPy verification failed for '{raw_expr}': {exc}")
            eq_tree.needs_review = True
    else:
        warnings.append("No sympy_raw string provided; symbolic verification skipped.")
        eq_tree.needs_review = True

    if eq_tree.confidence < settings.confidence_review_threshold:
        eq_tree.needs_review = True
        warnings.append("Equation confidence below threshold; flagged for review.")

    eq_tree.validation = EquationValidationReport(
        schema_valid=True,
        sympy_verified=sympy_ok,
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
