# EchoSTEM Compiler Evaluation Harness

Reproducible script to evaluate live multimodal compilation accuracy, latency, and uncertainty flagging against gold-labeled NCERT STEM figures.

## Layout
```
eval/
├── figures/          # Add 15–20 real NCERT figure PNG crops (e.g. fig_11_7_parallel_resistors.png)
├── gold/             # Matching gold JSON files (same stem, e.g. fig_11_7_parallel_resistors.json)
├── results/          # Timestamped JSON outputs written by run.py
├── run.py            # Runner + scorer
└── RESULTS.md        # Summary results table (update honestly after each live run)
```

## Run
1. Fetch & crop the official NCERT Class 10 figures locally (kept out of git to respect NCERT copyright):
```powershell
cd backend
.\.venv\Scripts\python.exe ..\eval\fetch_figures.py
```
2. Run the 3-repeat evaluation harness:
```powershell
.\.venv\Scripts\python.exe ..\eval\run.py --figures ..\eval\figures --gold ..\eval\gold --repeats 3 --delay 4.2
```

## Metrics Reported
- **Node Recall & Precision** (fuzzy normalized English label match `>= 0.55`, with **Mean BBox IoU** reported separately)
- **Matched-Pair Edge F1** (both undirected endpoint F1 and **directed typed edge F1** `(src, dst, edge_type)`)
- **2D Plot NRMSE & 1-to-1 Landmark Recall/Precision** (axis-range normalized RMSE + strict 1-to-1 landmark matching)
- **Equation SymPy Equivalence** (AST-safe symbolic equality across single and `Tuple` multi-branch equations)
- **Flagged Share** (% flagged by deterministic gate or model confidence)
- **No-Visual Abstention Rate** (% of prose-only negative pages rejected via `type="none"` without fabrication)
- **Latency (s/figure)**
