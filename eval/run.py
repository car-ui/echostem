"""EchoSTEM Compiler Evaluation Harness (v2).

Scores live multimodal compilation output against hand-authored gold STEM JSONs.
- Dispatches across diagram_graph, plot_series, and equation_tree
- Reports both text-only and text+IoU node recall/precision, normalized role accuracy,
  mean bbox IoU, strict edge F1 AND matched-pair edge F1, plot RMSE & landmark F1,
  SymPy equation equivalence, flagged share, and latency
- Auto-generates eval/RESULTS.md directly from the raw JSON output so numbers never drift.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import sys
import time
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sympy import Abs, Eq, Rational, Symbol, Tuple, simplify, solve, sqrt, sympify  # noqa: E402

from app.services.compiler_service import compile_stem_upload  # noqa: E402
from app.services.validator_service import _assert_safe_expression  # noqa: E402


_ROLE_ALIASES = {
    "cell": "power_source",
    "battery": "power_source",
    "voltage_source": "power_source",
    "power": "power_source",
    "key": "switch",
    "plug_key": "switch",
    "ammeter": "meter",
    "voltmeter": "meter",
    "measuring_instrument": "meter",
    "bulb": "load",
    "lamp": "load",
    "heart_chamber_ox": "heart_chamber",
    "heart_chamber_deox": "heart_chamber",
    "chamber": "heart_chamber",
    "blood_vessel": "vessel",
    "artery": "vessel",
    "vein": "vessel",
    "systemic_capillaries": "organ",
    "oxygenation_site": "organ",
    "ray": "optical_ray",
    "lens_mirror": "mirror",
    "concave_mirror": "mirror",
    "convex_mirror": "mirror",
    "vessel_in": "vessel",
    "vessel_out": "vessel",
}


def _norm(text: str) -> str:
    return " ".join(text.lower().replace("-", " ").replace("_", " ").split())


def _norm_role(role: str) -> str:
    r = _norm(role).replace(" ", "_")
    return _ROLE_ALIASES.get(r, r)


def _bbox_iou(a: list[float], b: list[float]) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return (inter / union) if union > 0 else 0.0


def _has_semantic_label_conflict(g_label: str, p_label: str) -> bool:
    """Reject fuzzy matches that flip critical STEM distinctions (left/right, artery/vein, meter, or index)."""
    import re as _re

    opposites = [
        ("left", "right"),
        ("artery", "vein"),
        ("arteries", "veins"),
        ("ammeter", "voltmeter"),
        ("atrium", "ventricle"),
        ("input", "output"),
    ]
    g_words = set(_re.findall(r"[a-z]+", g_label.lower()))
    p_words = set(_re.findall(r"[a-z]+", p_label.lower()))
    for a, b in opposites:
        if (a in g_words and b in p_words and a not in p_words) or (b in g_words and a in p_words and b not in p_words):
            return True
    # Any explicit numbers in the gold label (e.g., r1 vs r7, 5 vs 10) must not conflict with prediction numbers
    g_nums = set(_re.findall(r"\d+", g_label))
    p_nums = set(_re.findall(r"\d+", p_label))
    if g_nums and p_nums and g_nums != p_nums:
        return True
    return False


def _norm_edge_type(edge_type: str | None) -> str:
    et = (edge_type or "").strip().lower()
    if et in {"current_flow", "electrical_connection", "wire", "circuit_connection"}:
        return "wire"
    return et


def score_diagram(gold: dict, pred: dict) -> dict[str, float]:
    g_nodes = gold.get("nodes", [])
    p_nodes = pred.get("nodes", [])

    # Text-only matching (ablation without noisy bbox IoU) + ID mapping for matched-pair edges
    matched_p: set[int] = set()
    gold_to_pred_id: dict[str, str] = {}
    hits = 0
    role_hits = 0
    ious: list[float] = []
    for gn in g_nodes:
        g_label = _norm(gn["label"]["en"])
        best_i, best_sim = -1, 0.0
        for i, pn in enumerate(p_nodes):
            if i in matched_p:
                continue
            p_label = _norm(pn["label"]["en"])
            if _has_semantic_label_conflict(g_label, p_label):
                continue
            sim = SequenceMatcher(None, g_label, p_label).ratio()
            # Also allow containment boost for e.g. "Ammeter" vs "Ammeter A"
            if g_label in p_label or p_label in g_label:
                sim = max(sim, 0.78)
            if sim > best_sim and sim >= 0.55:
                best_sim = sim
                best_i = i
        if best_i >= 0:
            matched_p.add(best_i)
            hits += 1
            gold_to_pred_id[gn["id"]] = p_nodes[best_i]["id"]
            if _norm_role(gn.get("role", "")) == _norm_role(p_nodes[best_i].get("role", "")):
                role_hits += 1
            ious.append(_bbox_iou(gn.get("bbox", [0, 0, 1, 1]), p_nodes[best_i].get("bbox", [0, 0, 1, 1])))

    recall = hits / max(1, len(g_nodes))
    precision = hits / max(1, len(p_nodes))
    role_acc = role_hits / max(1, hits) if hits else 0.0
    flagged = sum(1 for n in p_nodes if n.get("needs_review")) / max(1, len(p_nodes))

    # Strict raw-ID edge scoring
    g_edges_raw = {(e.get("from") or e.get("source"), e.get("to") or e.get("target"), e.get("edge_type")) for e in gold.get("edges", [])}
    p_edges_raw = {(e.get("from") or e.get("source"), e.get("to") or e.get("target"), e.get("edge_type")) for e in pred.get("edges", [])}
    tp_strict = len(g_edges_raw & p_edges_raw)
    strict_rec = tp_strict / len(g_edges_raw) if g_edges_raw else (1.0 if not p_edges_raw else 0.0)
    strict_prec = tp_strict / len(p_edges_raw) if p_edges_raw else (1.0 if not g_edges_raw else 0.0)
    strict_f1 = (2 * strict_prec * strict_rec / (strict_prec + strict_rec)) if (strict_prec + strict_rec) > 0 else 0.0

    # Matched-pair undirected endpoint edge scoring + directed typed matched-pair edge scoring
    g_pairs_mapped = {
        tuple(sorted((gold_to_pred_id.get(e.get("from") or e.get("source"), f"__unmatched_{e.get('from')}"), gold_to_pred_id.get(e.get("to") or e.get("target"), f"__unmatched_{e.get('to')}"))))
        for e in gold.get("edges", [])
    }
    p_pairs = {
        tuple(sorted((e.get("from") or e.get("source"), e.get("to") or e.get("target"))))
        for e in pred.get("edges", [])
    }
    tp_matched = len(g_pairs_mapped & p_pairs)
    m_rec = tp_matched / len(g_pairs_mapped) if g_pairs_mapped else (1.0 if not p_pairs else 0.0)
    m_prec = tp_matched / len(p_pairs) if p_pairs else (1.0 if not g_pairs_mapped else 0.0)
    m_f1 = (2 * m_prec * m_rec / (m_prec + m_rec)) if (m_prec + m_rec) > 0 else 0.0

    g_typed_mapped = {
        (
            gold_to_pred_id.get(e.get("from") or e.get("source"), f"__unmatched_{e.get('from')}"),
            gold_to_pred_id.get(e.get("to") or e.get("target"), f"__unmatched_{e.get('to')}"),
            e.get("edge_type"),
        )
        for e in gold.get("edges", [])
    }
    p_typed = {
        (e.get("from") or e.get("source"), e.get("to") or e.get("target"), e.get("edge_type"))
        for e in pred.get("edges", [])
    }
    tp_typed = len(g_typed_mapped & p_typed)
    dt_rec = tp_typed / len(g_typed_mapped) if g_typed_mapped else (1.0 if not p_typed else 0.0)
    dt_prec = tp_typed / len(p_typed) if p_typed else (1.0 if not g_typed_mapped else 0.0)
    dt_f1 = (2 * dt_prec * dt_rec / (dt_prec + dt_rec)) if (dt_prec + dt_rec) > 0 else 0.0

    # Fair normalized wire-equivalent undirected edge F1 (treats current_flow & electrical_connection as wire)
    g_wire_mapped = {
        (
            tuple(sorted((gold_to_pred_id.get(e.get("from") or e.get("source"), f"__unmatched_{e.get('from')}"), gold_to_pred_id.get(e.get("to") or e.get("target"), f"__unmatched_{e.get('to')}")))),
            _norm_edge_type(e.get("edge_type")),
        )
        for e in gold.get("edges", [])
    }
    p_wire = {
        (
            tuple(sorted((e.get("from") or e.get("source"), e.get("to") or e.get("target")))),
            _norm_edge_type(e.get("edge_type")),
        )
        for e in pred.get("edges", [])
    }
    tp_wire = len(g_wire_mapped & p_wire)
    nw_rec = tp_wire / len(g_wire_mapped) if g_wire_mapped else (1.0 if not p_wire else 0.0)
    nw_prec = tp_wire / len(p_wire) if p_wire else (1.0 if not g_wire_mapped else 0.0)
    nw_f1 = (2 * nw_prec * nw_rec / (nw_prec + nw_rec)) if (nw_prec + nw_rec) > 0 else 0.0

    # Relation-aware edge F1 (Section 01):
    # - Symmetric/bidirectional edges compare unordered endpoint pairs + edge_type + direction
    # - Forward/directional edges compare ordered (u, v) + edge_type + direction
    def _rel_key(u: str, v: str, etype: str | None, direction: str | None) -> tuple:
        d = (direction or "forward").lower()
        t = (etype or "").lower()
        if d == "bidirectional":
            pair = tuple(sorted((u, v)))
        else:
            pair = (u, v)
        return (pair, t, d)

    g_rel = {
        _rel_key(
            gold_to_pred_id.get(e.get("from") or e.get("source"), f"__unmatched_{e.get('from')}"),
            gold_to_pred_id.get(e.get("to") or e.get("target"), f"__unmatched_{e.get('to')}"),
            e.get("edge_type"),
            e.get("direction"),
        )
        for e in gold.get("edges", [])
    }
    p_rel = {
        _rel_key(
            e.get("from") or e.get("source"),
            e.get("to") or e.get("target"),
            e.get("edge_type"),
            e.get("direction"),
        )
        for e in pred.get("edges", [])
    }
    tp_rel = len(g_rel & p_rel)
    rel_rec = tp_rel / len(g_rel) if g_rel else (1.0 if not p_rel else 0.0)
    rel_prec = tp_rel / len(p_rel) if p_rel else (1.0 if not g_rel else 0.0)
    rel_f1 = (2 * rel_prec * rel_rec / (rel_prec + rel_rec)) if (rel_prec + rel_rec) > 0 else 0.0

    return {
        "node_recall": round(recall, 3),
        "node_precision": round(precision, 3),
        "role_accuracy": round(role_acc, 3),
        "mean_bbox_iou": round(sum(ious) / max(1, len(ious)), 3) if ious else 0.0,
        "strict_edge_f1": round(strict_f1, 3),
        "matched_edge_precision": round(m_prec, 3),
        "matched_edge_recall": round(m_rec, 3),
        "matched_edge_f1": round(m_f1, 3),
        "matched_typed_edge_f1": round(dt_f1, 3),
        "normalized_wire_edge_f1": round(nw_f1, 3),
        "relation_aware_edge_f1": round(rel_f1, 3),
        "flagged_share": round(flagged, 3),
    }


def score_plot(gold: dict, pred: dict) -> dict[str, float]:
    g_pts = sorted(gold.get("points", []), key=lambda p: p["x"])
    p_pts = sorted(pred.get("points", []), key=lambda p: p["x"])

    sq_errs: list[float] = []
    if len(p_pts) >= 2:
        for gp in g_pts:
            gx, gy = gp["x"], gp["y"]
            if gx <= p_pts[0]["x"]:
                py = p_pts[0]["y"]
            elif gx >= p_pts[-1]["x"]:
                py = p_pts[-1]["y"]
            else:
                py = p_pts[0]["y"]
                for i in range(len(p_pts) - 1):
                    x0, y0 = p_pts[i]["x"], p_pts[i]["y"]
                    x1, y1 = p_pts[i + 1]["x"], p_pts[i + 1]["y"]
                    if x0 <= gx <= x1:
                        t = (gx - x0) / (x1 - x0) if x1 > x0 else 0.0
                        py = y0 + t * (y1 - y0)
                        break
            sq_errs.append((gy - py) ** 2)
    rmse = math.sqrt(sum(sq_errs) / len(sq_errs)) if sq_errs else float("inf")
    y_vals = [p["y"] for p in g_pts]
    y_span = max(1e-6, (max(y_vals) - min(y_vals)) if y_vals else 1.0)
    nrmse = (rmse / y_span) if math.isfinite(rmse) else float("inf")

    # Enforce strict one-to-one landmark matching
    g_lm = [p for p in g_pts if p.get("landmark_kind")]
    p_lm = [p for p in p_pts if p.get("landmark_kind")]
    matched_p_lm: set[int] = set()
    lm_hits = 0
    for gl in g_lm:
        match_j = next(
            (
                j
                for j, pl in enumerate(p_lm)
                if j not in matched_p_lm
                and pl.get("landmark_kind") == gl.get("landmark_kind")
                and abs(pl["x"] - gl["x"]) <= 0.3
                and abs(pl["y"] - gl["y"]) <= 0.5
            ),
            None,
        )
        if match_j is not None:
            matched_p_lm.add(match_j)
            lm_hits += 1
    lm_rec = lm_hits / len(g_lm) if g_lm else 1.0
    lm_prec = lm_hits / len(p_lm) if p_lm else (1.0 if not g_lm else 0.0)

    return {
        "curve_rmse": round(rmse, 4) if math.isfinite(rmse) else -1.0,
        "curve_nrmse": round(nrmse, 4) if math.isfinite(nrmse) else -1.0,
        "landmark_recall": round(lm_rec, 3),
        "landmark_precision": round(lm_prec, 3),
        "flagged_share": 1.0 if pred.get("needs_review") else 0.0,
    }


def _count_tree_nodes(node: dict | None) -> int:
    if not node:
        return 0
    return 1 + sum(_count_tree_nodes(c) for c in node.get("children", []))


def _safe_sympy_parse(raw: str):
    import re

    # Normalize R_1 -> R1 so subscript underscores don't break symbol matching
    cleaned = re.sub(r"([A-Za-z])_([A-Za-z0-9]+)", r"\1\2", raw.strip())
    names = _assert_safe_expression(cleaned)
    ns = {
        "Eq": Eq,
        "Tuple": Tuple,
        "sqrt": sqrt,
        "Rational": Rational,
        "Abs": Abs,
        **{n: Symbol(n) for n in names},
    }
    return sympify(cleaned, locals=ns)


def _eq_pair_equiv(ge, pe) -> bool:
    if isinstance(ge, Eq) and isinstance(pe, Eq):
        g_diff = ge.lhs - ge.rhs
        p_diff = pe.lhs - pe.rhs
        if simplify(g_diff - p_diff) == 0 or simplify(g_diff + p_diff) == 0:
            return True
        common = sorted(g_diff.free_symbols & p_diff.free_symbols, key=lambda s: s.name)
        for sym in common:
            gs = solve(ge, sym)
            ps = solve(pe, sym)
            if len(gs) == 1 and len(ps) == 1 and simplify(gs[0] - ps[0]) == 0:
                return True
        return False
    return simplify(ge - pe) == 0


def score_equation(gold: dict, pred: dict) -> dict[str, float]:
    try:
        ge = _safe_sympy_parse(gold.get("sympy_raw", ""))
        pe = _safe_sympy_parse(pred.get("sympy_raw", ""))
        if isinstance(ge, Tuple) and isinstance(pe, Tuple) and len(ge) == len(pe):
            used: set[int] = set()
            eq_ok = True
            for g_item in ge:
                match = next((j for j, p_item in enumerate(pe) if j not in used and _eq_pair_equiv(g_item, p_item)), None)
                if match is None:
                    eq_ok = False
                    break
                used.add(match)
        elif not isinstance(ge, Tuple) and not isinstance(pe, Tuple):
            eq_ok = _eq_pair_equiv(ge, pe)
        else:
            eq_ok = False
    except Exception:
        eq_ok = False
    g_cnt = _count_tree_nodes(gold.get("root"))
    p_cnt = _count_tree_nodes(pred.get("root"))
    return {
        "sympy_equivalent": 1.0 if eq_ok else 0.0,
        "tree_node_ratio": round(min(g_cnt, p_cnt) / max(1, max(g_cnt, p_cnt)), 3),
        "flagged_share": 1.0 if pred.get("needs_review") else 0.0,
    }


def _mean(vals: list[float]) -> float:
    return round(sum(vals) / len(vals), 3) if vals else 0.0


SCORER_VERSION = "2.3"


def _range_str(vals: list[float]) -> str:
    if not vals:
        return "0.0"
    lo, hi = min(vals), max(vals)
    return f"{round(lo, 3)}" if lo == hi else f"{_mean(vals)} ({round(lo, 3)}–{round(hi, 3)})"


def generate_results_markdown(rows: list[dict], stamp: str, json_rel: str) -> str:
    diags = [r for r in rows if r["type"] == "diagram_graph"]
    plots = [r for r in rows if r["type"] == "plot_series"]
    eqs = [r for r in rows if r["type"] == "equation_tree"]
    negs = [r for r in rows if r["type"] == "none"]
    pos_runs = diags + plots + eqs
    valid_plots = [r for r in plots if r.get("curve_rmse", -1.0) >= 0.0]
    false_abstains = sum(1 for r in pos_runs if "Abstained:" in str(r.get("error", "")))
    false_abstain_pct = round(100.0 * false_abstains / max(1, len(pos_runs)), 1)
    scorer_ver = rows[0].get("scorer_version", SCORER_VERSION) if rows else SCORER_VERSION
    models_used = ", ".join(sorted({r.get("provider", "unknown") for r in rows})) if rows else "unknown"

    lines = [
        "# Compiler Evaluation Results (Auto-Generated from Raw JSON)",
        "",
        f"**Run timestamp:** `{stamp}` · **Scorer version:** `{scorer_ver}` · **Models:** `{models_used}` · **Runs:** `{len(rows)}` (`{len({r['figure'] for r in rows})}` audited cases) · **Raw JSON:** [{json_rel}]({json_rel})",
        "",
        "## Aggregate Metrics — Mean (Min–Max Range Across Repeats)",
        "",
        "| Modality | Runs | Mean Latency | Primary Measured Metrics |",
        "| :--- | ---: | ---: | :--- |",
        f"| **Diagrams** | {len(diags)} | {_mean([r['latency_sec'] for r in diags])}s | Node R `{_range_str([r['node_recall'] for r in diags])}`, Node P `{_range_str([r['node_precision'] for r in diags])}`, Role Acc `{_range_str([r['role_accuracy'] for r in diags])}`, Strict Edge F1 `{_range_str([r['strict_edge_f1'] for r in diags])}`, Matched Undirected Edge F1 `{_range_str([r['matched_edge_f1'] for r in diags])}`, **Directed Typed Edge F1 `{_range_str([r['matched_typed_edge_f1'] for r in diags])}`**, Fair Wire Edge F1 `{_range_str([r.get('normalized_wire_edge_f1', r['matched_typed_edge_f1']) for r in diags])}`, **Relation-Aware Edge F1 `{_range_str([r.get('relation_aware_edge_f1', r['matched_typed_edge_f1']) for r in diags])}`**, Det-Gate Flagged `{sum(1 for r in diags if r.get('det_flagged'))}/{len(diags)}` |",
        f"| **2D Plots** | {len(plots)} | {_mean([r['latency_sec'] for r in plots])}s | Valid Plots `{len(valid_plots)}/{len(plots)}`, Landmark R `{_range_str([r['landmark_recall'] for r in plots])}`, Landmark P `{_range_str([r['landmark_precision'] for r in plots])}`, Curve RMSE `{_range_str([r['curve_rmse'] for r in valid_plots])}`, **NRMSE `{_range_str([r['curve_nrmse'] for r in valid_plots])}`** |",
        f"| **Equations** | {len(eqs)} | {_mean([r['latency_sec'] for r in eqs])}s | **SymPy Equivalence `{_range_str([r['sympy_equivalent'] for r in eqs])}`**, Tree Node Ratio `{_range_str([r['tree_node_ratio'] for r in eqs])}`, Det-Gate Flagged `{sum(1 for r in eqs if r.get('det_flagged'))}/{len(eqs)}` |",
        f"| **No-Visual Negatives** | {len(negs)} | {_mean([r['latency_sec'] for r in negs])}s | **Abstention Rate `{_mean([r['abstained'] for r in negs])}`** (`{sum(1 for r in negs if r.get('abstained') == 1.0)}/{len(negs)}` prose pages rejected without fabrication) |",
        "",
        f"**Positive-Crop False Abstention Rate:** `{false_abstains}/{len(pos_runs)}` (`{false_abstain_pct}%`) · *Note: positive runs that abstained or errored are scored `0.0` in the aggregates above.*",
        "",
        "## Per-Run Measured Results",
        "",
        "| Figure | Repeat | Type | Latency | Metrics |",
        "| :--- | ---: | :--- | ---: | :--- |",
    ]
    for r in rows:
        if r["type"] == "diagram_graph":
            if r.get("error"):
                m = f"ERROR / ABSTAINED: `{r['error'][:80]}`"
            else:
                m = f"Node R `{r['node_recall']}`, P `{r['node_precision']}`, Role `{r['role_accuracy']}`, Edge F1 `{r['matched_edge_f1']}`, Typed Edge F1 `{r['matched_typed_edge_f1']}`, Wire Edge F1 `{r.get('normalized_wire_edge_f1', r['matched_typed_edge_f1'])}`"
        elif r["type"] == "plot_series":
            m = f"RMSE `{r['curve_rmse']}`, NRMSE `{r['curve_nrmse']}`, Landmark R `{r['landmark_recall']}`, P `{r['landmark_precision']}`"
        elif r["type"] == "equation_tree":
            m = f"SymPy Eq `{r['sympy_equivalent']}`, Tree Ratio `{r['tree_node_ratio']}`"
        else:
            m = f"Abstained `{r['abstained']}` ({r.get('note', '')})"
        lines.append(f"| `{r['figure']}` | {r.get('repeat', 1)} | `{r['type']}` | {r['latency_sec']}s | {m} |")

    lines.extend([
        "",
        "## Failure Analysis & Weak Figures",
        "",
        "- **Directed Typed Edge F1 & Role Accuracy:** Edge connectivity and component-role typing remain the weakest diagram metrics. Models frequently omit `direction` or collapse specific roles (`meter`, `resistor`, `chamber`) into generic labels, so educator review remains mandatory before classroom use.",
        "- **2D Plot Scale & Landmarks (`fig_2_1_linear_graph.png`):** Prior Dec 19 runs clipped the upper grid of `fig_2_1_linear_graph.png`, hiding `(0, 3)` and `(2, 7)` and causing consistent landmark misses. The crop is now unclipped in `eval/manifest.json`.",
        "- **BBox Localization Dropped:** Model-predicted normalized bounding boxes (`mean_bbox_iou` ~`0.007` in prior runs) do not reliably align with component positions; the experimental bbox overlay was removed from Compiler Studio.",
        "- **Deterministic Gate Scope:** Structural checks catch missing `±` branches (`MISSING_PM_BRANCH`), invalid ASTs, and disconnected/isolated graph nodes, but passing the gate does not verify semantic faithfulness to the source textbook figure.",
        "",
    ])
    return "\n".join(lines)


async def run_eval(figures_dir: Path, gold_dir: Path, out_dir: Path, repeats: int = 1, delay: float = 4.2) -> int:
    gold_files = sorted(gold_dir.glob("*.json"))
    if not gold_files:
        print(f"No gold JSON files found in {gold_dir}.")
        return 0

    rows = []
    for gf in gold_files:
        fig_path = next((p for ext in (".png", ".jpg", ".jpeg", ".webp", ".pdf") if (p := figures_dir / f"{gf.stem}{ext}").exists()), None)
        if not fig_path:
            print(f"[skip] No figure image matching {gf.name}")
            continue
        gold = json.loads(gf.read_text(encoding="utf-8"))
        g_type = gold.get("type", "auto")
        req_type = "auto" if g_type == "none" else g_type
        for rep in range(1, repeats + 1):
            t0 = time.perf_counter()
            if g_type == "none":
                try:
                    resp = await compile_stem_upload(fig_path.read_bytes(), fig_path.name, page_number=1, target_type=req_type)
                    elapsed = round(time.perf_counter() - t0, 2)
                    pred = resp.element.model_dump(by_alias=True)
                    rows.append({"figure": fig_path.name, "repeat": rep, "type": "none", "scorer_version": SCORER_VERSION, "provider": resp.provider_used, "latency_sec": elapsed, "abstained": 0.0, "note": f"fabricated {resp.element.type}", "pred": pred})
                    print(f"[done] {fig_path.name} (r{rep}/{repeats}, {elapsed}s): fabricated {resp.element.type}")
                except ValueError as exc:
                    elapsed = round(time.perf_counter() - t0, 2)
                    ok = 1.0 if "Abstained:" in str(exc) else 0.0
                    rows.append({"figure": fig_path.name, "repeat": rep, "type": "none", "scorer_version": SCORER_VERSION, "provider": "gemini", "latency_sec": elapsed, "abstained": ok, "note": str(exc)[:100], "pred": None})
                    print(f"[done] {fig_path.name} (r{rep}/{repeats}, {elapsed}s): abstained={ok}")
                except Exception as exc:
                    elapsed = round(time.perf_counter() - t0, 2)
                    rows.append({"figure": fig_path.name, "repeat": rep, "type": "none", "scorer_version": SCORER_VERSION, "provider": "gemini", "latency_sec": elapsed, "abstained": 0.0, "note": f"error: {type(exc).__name__}", "pred": None})
                    print(f"[err ] {fig_path.name} (r{rep}/{repeats}, {elapsed}s): {exc}")
            else:
                try:
                    resp = await compile_stem_upload(fig_path.read_bytes(), fig_path.name, page_number=1, target_type=req_type)
                    elapsed = round(time.perf_counter() - t0, 2)
                    pred = resp.element.model_dump(by_alias=True)
                    det_flagged = bool((pred.get("validation") or {}).get("requires_educator_review") or pred.get("needs_review"))
                    if g_type == "equation_tree":
                        metrics = score_equation(gold, pred)
                    elif g_type == "plot_series":
                        metrics = score_plot(gold, pred)
                    else:
                        metrics = score_diagram(gold, pred)
                    rows.append({"figure": fig_path.name, "repeat": rep, "type": g_type, "scorer_version": SCORER_VERSION, "provider": resp.provider_used, "latency_sec": elapsed, "det_flagged": det_flagged, **metrics, "pred": pred})
                    print(f"[done] {fig_path.name} (r{rep}/{repeats}, {elapsed}s): {metrics}")
                except Exception as exc:
                    elapsed = round(time.perf_counter() - t0, 2)
                    zero = {"sympy_equivalent": 0.0, "tree_node_ratio": 0.0, "flagged_share": 1.0} if g_type == "equation_tree" else {"curve_rmse": -1.0, "curve_nrmse": -1.0, "landmark_recall": 0.0, "landmark_precision": 0.0, "flagged_share": 1.0} if g_type == "plot_series" else {"node_recall": 0.0, "node_precision": 0.0, "role_accuracy": 0.0, "mean_bbox_iou": 0.0, "strict_edge_f1": 0.0, "matched_edge_precision": 0.0, "matched_edge_recall": 0.0, "matched_edge_f1": 0.0, "matched_typed_edge_f1": 0.0, "normalized_wire_edge_f1": 0.0, "flagged_share": 1.0}
                    rows.append({"figure": fig_path.name, "repeat": rep, "type": g_type, "scorer_version": SCORER_VERSION, "provider": "gemini", "latency_sec": elapsed, "det_flagged": True, "error": str(exc)[:120], **zero, "pred": None})
                    print(f"[err ] {fig_path.name} (r{rep}/{repeats}, {elapsed}s): {exc}")
            if delay > 0:
                await asyncio.sleep(delay)

    quota_errors = sum(1 for r in rows if "429" in str(r.get("error", "")) or "RESOURCE_EXHAUSTED" in str(r.get("error", "")) or "ResourceExhausted" in str(r.get("note", "")))
    if rows and quota_errors * 2 >= len(rows):
        print(f"Aborting write: {quota_errors}/{len(rows)} runs failed with 429/quota errors; keeping existing RESULTS.md.")
        return 2

    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_file = out_dir / f"eval_{stamp}.json"
    out_file.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    md_path = out_dir.parent / "RESULTS.md"
    md_path.write_text(generate_results_markdown(rows, stamp, f"results/{out_file.name}"), encoding="utf-8")
    print(f"Saved {len(rows)} result(s) to {out_file} and regenerated {md_path}")
    return 0


def rescore_json(json_path: Path, gold_dir: Path) -> int:
    rows = json.loads(json_path.read_text(encoding="utf-8"))
    for r in rows:
        r["scorer_version"] = SCORER_VERSION
        if r.get("pred") is None or r.get("type") == "none":
            continue
        stem = Path(r["figure"]).stem
        gf = gold_dir / f"{stem}.json"
        if not gf.exists():
            continue
        gold = json.loads(gf.read_text(encoding="utf-8"))
        if r["type"] == "equation_tree":
            r.update(score_equation(gold, r["pred"]))
        elif r["type"] == "plot_series":
            r.update(score_plot(gold, r["pred"]))
        else:
            r.update(score_diagram(gold, r["pred"]))
    stamp = json_path.stem.replace("eval_", "")
    json_path.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    md_path = json_path.parent.parent / "RESULTS.md"
    md_path.write_text(generate_results_markdown(rows, stamp, f"results/{json_path.name}"), encoding="utf-8")
    print(f"Rescored {len(rows)} row(s) from {json_path.name} with scorer_version={SCORER_VERSION} -> {md_path}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate EchoSTEM visual compiler against gold NCERT JSONs.")
    parser.add_argument("--figures", type=Path, default=Path(__file__).parent / "figures")
    parser.add_argument("--gold", type=Path, default=Path(__file__).parent / "gold")
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "results")
    parser.add_argument("--repeats", type=int, default=1)
    parser.add_argument("--delay", type=float, default=4.2)
    parser.add_argument("--rescore", type=Path, default=None, help="Re-score an existing eval JSON into RESULTS.md without calling the LLM.")
    args = parser.parse_args()
    if args.rescore is not None:
        return rescore_json(args.rescore, args.gold)
    return asyncio.run(run_eval(args.figures, args.gold, args.out, repeats=max(1, args.repeats), delay=max(0.0, args.delay)))


if __name__ == "__main__":
    raise SystemExit(main())
