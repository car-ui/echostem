"""Compare ordinary VLM plain alt-text against EchoSTEM's structured output on audited NCERT figures.

Usage (from backend/ venv):
    python ../eval/alt_text_baseline.py --figures ../eval/figures --gold ../eval/gold --out ../eval/baseline_comparison.md
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.services.llm_provider import llm_provider  # noqa: E402


async def compare_baseline(figures_dir: Path, gold_dir: Path, out_md: Path, max_figs: int = 5) -> int:
    gold_files = [
        p for p in sorted(gold_dir.glob("*.json"))
        if json.loads(p.read_text(encoding="utf-8")).get("type") == "diagram_graph"
    ][:max_figs]

    rows: list[str] = [
        "# Plain Alt-Text Baseline vs. EchoSTEM Structured Output",
        "",
        "Checks how many gold diagram node labels are explicitly present in ordinary LLM-generated alt-text.",
        "",
        "| Figure | Gold Nodes | Plain Alt-Text Label Recall | Alt-Text Excerpt |",
        "| :--- | ---: | ---: | :--- |",
    ]
    recalls: list[float] = []

    for gf in gold_files:
        fig_path = next((p for ext in (".png", ".jpg", ".jpeg", ".webp") if (p := figures_dir / f"{gf.stem}{ext}").exists()), None)
        if not fig_path:
            continue
        gold = json.loads(gf.read_text(encoding="utf-8"))
        labels = [str(n["label"]["en"] if isinstance(n["label"], dict) else n["label"]).lower() for n in gold.get("nodes", [])]
        prompt = (
            "Write ONE concise plain alt-text paragraph describing this textbook diagram for a blind student. "
            'Return ONLY JSON: {"alt_text": "..."}'
        )
        data, _ = await llm_provider.generate_json_from_image(prompt, fig_path.read_bytes(), "image/png")
        alt_text = str(data.get("alt_text") or "").strip()
        alt_low = alt_text.lower()
        hit = sum(1 for lbl in labels if any(tok in alt_low for tok in lbl.replace("(", " ").replace(")", " ").split() if len(tok) >= 4))
        recall = round(hit / max(1, len(labels)), 3)
        recalls.append(recall)
        excerpt = alt_text.replace("|", "/").replace("\n", " ")[:120]
        rows.append(f"| `{fig_path.name}` | {len(labels)} | `{recall}` | {excerpt} |")

    mean_r = round(sum(recalls) / max(1, len(recalls)), 3)
    rows.extend(["", f"**Mean Plain Alt-Text Label Recall:** `{mean_r}` across `{len(recalls)}` diagram(s).", ""])
    out_md.write_text("\n".join(rows), encoding="utf-8")
    print(f"Wrote baseline comparison to {out_md} (mean plain alt-text recall: {mean_r})")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Compare plain VLM alt-text baseline against EchoSTEM gold diagrams.")
    parser.add_argument("--figures", type=Path, default=Path(__file__).parent / "figures")
    parser.add_argument("--gold", type=Path, default=Path(__file__).parent / "gold")
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "baseline_comparison.md")
    parser.add_argument("--max-figs", type=int, default=5)
    args = parser.parse_args()
    return asyncio.run(compare_baseline(args.figures, args.gold, args.out, max_figs=max(1, args.max_figs)))


if __name__ == "__main__":
    raise SystemExit(main())
