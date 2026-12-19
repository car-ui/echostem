# EchoSTEM Compiler Evaluation Harness

Reproducible script to evaluate live multimodal compilation accuracy, latency, and uncertainty flagging against gold-labeled NCERT STEM figures.

## Layout
```
eval/
├── figures/          # Add 15–20 real NCERT figure PNG crops (e.g. fig_11_6_parallel.png)
├── gold/             # Matching gold JSON files (same stem, e.g. fig_11_6_parallel.json)
├── results/          # Timestamped JSON outputs written by run.py
├── run.py            # Runner + scorer
└── RESULTS.md        # Summary results table (update honestly after each live run)
```

## Run
```powershell
cd backend
.\.venv\Scripts\python.exe ..\eval\run.py --figures ..\eval\figures --gold ..\eval\gold
```

## Metrics Reported
- **Node Recall & Precision** (fuzzy normalized English label match + bbox IoU `>= 0.30`)
- **Edge Accuracy** (exact `(source, target, edge_type)` match)
- **Equation SymPy Equivalence** (`simplify(lhs_gold - lhs_pred) == 0` when both parse)
- **Flagged Share** (% of nodes flagged `needs_review` — used to check the `0.80` confidence threshold)
- **Latency (s/figure)**
