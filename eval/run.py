"""EchoSTEM Compiler Evaluation Harness.

Scores live multimodal compilation output against hand-authored gold STEM JSONs.
Dispatches across diagram_graph, plot_series, and equation_tree; reports node
recall/precision, role accuracy, bbox IoU, edge precision/recall/F1, plot RMSE
and landmark F1, SymPy equation equivalence, flagged share, and latency.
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

from sympy import Eq, simplify, sympify  # noqa: E402

from app.services.compiler_service import compile_stem_upload  # noqa: E402


def _norm(text: str) -> str:
    return " ".join(text.lower().replace("-", " ").replace("_", " ").split())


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


def score_diagram(gold: dict, pred: dict) -> dict[str, float]:
    g_nodes = gold.get("nodes", [])
    p_nodes = pred.get("nodes", [])
    matched_p: set[int] = set()
    hits = 0
    role_hits = 0
    ious: list[float] = []
    for gn in g_nodes:
        g_label = _norm(gn["label"]["en"])
        best_i, best_score = -1, 0.0
        for i, pn in enumerate(p_nodes):
            if i in matched_p:
                continue
            p_label = _norm(pn["label"]["en"])
            sim = SequenceMatcher(None, g_label, p_label).ratio()
            iou = _bbox_iou(gn.get("bbox", [0, 0, 1, 1]), pn.get("bbox", [0, 0, 1, 1]))
            combined = 0.65 * sim + 0.35 * iou
            if combined > best_score and (sim >= 0.55 or iou >= 0.35):
                best_score = combined
                best_i = i
        if best_i >= 0:
            matched_p.add(best_i)
            hits += 1
            if _norm(gn.get("role", "")) == _norm(p_nodes[best_i].get("role", "")):
                role_hits += 1
            ious.append(_bbox_iou(gn.get("bbox", [0, 0, 1, 1]), p_nodes[best_i].get("bbox", [0, 0, 1, 1])))

    recall = hits / max(1, len(g_nodes))
    precision = hits / max(1, len(p_nodes))
    role_acc = role_hits / max(1, hits) if hits else 0.0
    flagged = sum(1 for n in p_nodes if n.get("needs_review")) / max(1, len(p_nodes))

    g_edges = {(e.get("from") or e.get("source"), e.get("to") or e.get("target"), e.get("edge_type")) for e in gold.get("edges", [])}
    p_edges = {(e.get("from") or e.get("source"), e.get("to") or e.get("target"), e.get("edge_type")) for e in pred.get("edges", [])}
    tp = len(g_edges & p_edges)
    edge_rec = tp / len(g_edges) if g_edges else (1.0 if not p_edges else 0.0)
    edge_prec = tp / len(p_edges) if p_edges else (1.0 if not g_edges else 0.0)
    edge_f1 = (2 * edge_prec * edge_rec / (edge_prec + edge_rec)) if (edge_prec + edge_rec) > 0 else 0.0

    return {
        "node_recall": round(recall, 3),
        "node_precision": round(precision, 3),
        "role_accuracy": round(role_acc, 3),
        "mean_bbox_iou": round(sum(ious) / max(1, len(ious)), 3) if ious else 0.0,
        "edge_precision": round(edge_prec, 3),
        "edge_recall": round(edge_rec, 3),
        "edge_f1": round(edge_f1, 3),
        "flagged_share": round(flagged, 3),
    }


def score_plot(gold: dict, pred: dict) -> dict[str, float]:
    g_pts = sorted(gold.get("points", []), key=lambda p: p["x"])
    p_pts = sorted(pred.get("points", []), key=lambda p: p["x"])

    # Interpolate pred y at each gold x for curve RMSE
    sq_errs: list[float] = []
    if len(p_pts) >= 2:
        for gp in g_pts:
            gx, gy = gp["x"], gp["y"]
            # Find bracketing predicted points or clamp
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

    g_lm = [p for p in g_pts if p.get("landmark_kind")]
    p_lm = [p for p in p_pts if p.get("landmark_kind")]
    lm_hits = 0
    for gl in g_lm:
        if any(
            pl.get("landmark_kind") == gl.get("landmark_kind")
            and abs(pl["x"] - gl["x"]) <= 0.3
            and abs(pl["y"] - gl["y"]) <= 0.5
            for pl in p_lm
        ):
            lm_hits += 1
    lm_rec = lm_hits / len(g_lm) if g_lm else 1.0
    lm_prec = lm_hits / len(p_lm) if p_lm else (1.0 if not g_lm else 0.0)

    return {
        "curve_rmse": round(rmse, 4) if math.isfinite(rmse) else -1.0,
        "landmark_recall": round(lm_rec, 3),
        "landmark_precision": round(lm_prec, 3),
        "flagged_share": 1.0 if pred.get("needs_review") else 0.0,
    }


def _count_tree_nodes(node: dict | None) -> int:
    if not node:
        return 0
    return 1 + sum(_count_tree_nodes(c) for c in node.get("children", []))


def score_equation(gold: dict, pred: dict) -> dict[str, float]:
    try:
        ge = sympify(gold.get("sympy_raw", ""))
        pe = sympify(pred.get("sympy_raw", ""))
        if isinstance(ge, Eq) and isinstance(pe, Eq):
            eq_ok = simplify((ge.lhs - ge.rhs) - (pe.lhs - pe.rhs)) == 0
        else:
            eq_ok = simplify(ge - pe) == 0
    except Exception:
        eq_ok = False
    g_cnt = _count_tree_nodes(gold.get("root"))
    p_cnt = _count_tree_nodes(pred.get("root"))
    return {
        "sympy_equivalent": 1.0 if eq_ok else 0.0,
        "tree_node_ratio": round(min(g_cnt, p_cnt) / max(1, max(g_cnt, p_cnt)), 3),
        "flagged_share": 1.0 if pred.get("needs_review") else 0.0,
    }


async def run_eval(figures_dir: Path, gold_dir: Path, out_dir: Path) -> int:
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
        t0 = time.perf_counter()
        resp = await compile_stem_upload(fig_path.read_bytes(), fig_path.name, page_number=1, target_type="auto")
        elapsed = round(time.perf_counter() - t0, 2)
        pred = resp.element.model_dump(by_alias=True)
        g_type = gold.get("type")
        if g_type == "equation_tree":
            metrics = score_equation(gold, pred)
        elif g_type == "plot_series":
            metrics = score_plot(gold, pred)
        else:
            metrics = score_diagram(gold, pred)
        rows.append({"figure": fig_path.name, "type": g_type, "provider": resp.provider_used, "latency_sec": elapsed, **metrics})
        print(f"[done] {fig_path.name} ({elapsed}s): {metrics}")

    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_file = out_dir / f"eval_{stamp}.json"
    out_file.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    print(f"Saved {len(rows)} result(s) to {out_file}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate EchoSTEM visual compiler against gold NCERT JSONs.")
    parser.add_argument("--figures", type=Path, default=Path(__file__).parent / "figures")
    parser.add_argument("--gold", type=Path, default=Path(__file__).parent / "gold")
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "results")
    args = parser.parse_args()
    return asyncio.run(run_eval(args.figures, args.gold, args.out))


if __name__ == "__main__":
    raise SystemExit(main())
