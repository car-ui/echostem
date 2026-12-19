# Compiler Evaluation Results

**Run timestamp:** `2026-12-19T12:38:15Z` · **Model:** `gemini-2.5-flash` · **Dataset:** `15` real cropped NCERT Class 10 figures (`eval/figures/` + `eval/gold/`) · **Raw output:** [eval_20261219T123815Z.json](results/eval_20261219T123815Z.json)

## Summary
- **Mean latency:** `6.92 s / figure` (`4.02 s` – `10.93 s`)
- **Diagrams (`11` figures):** Mean node recall **`0.757`** (`1.0` on 6/11 figures, `0.75–0.80` on 3/11, `0.0` on 2/11); mean node precision **`0.637`**; `fig_5_10_human_heart` achieved edge F1 **`0.667`**.
- **2D Plots (`3` figures):** **`1.000` landmark recall** across all 3 plots (`fig_11_3_vi_graph` RMSE `0.1736`, `fig_2_2_parabola` RMSE `0.5669`, `fig_2_1_linear_graph` RMSE `2.000`).
- **Equations (`1` figure):** `eq_11_18_parallel_resistance` scored `0.0` (honest failure documented below).
- **Flagged share (`needs_review` at `0.80` threshold):** **`0.0%`** across all 15 runs — demonstrating that raw model-reported confidence is overconfident/uncalibrated and cannot replace deterministic checks + educator review.

## Per-Figure Measured Results

| Figure | Type | Latency | Primary Metrics | Notes |
| :--- | :--- | ---: | :--- | :--- |
| `fig_11_7_parallel_resistors.png` | `diagram_graph` | 10.93s | Node R `1.000`, P `1.000`, Role `0.667`, IoU `0.484` | All 9 nodes matched |
| `fig_5_11_double_circulation.png` | `diagram_graph` | 8.10s | Node R `1.000`, P `0.667`, Role `0.333`, IoU `0.522` | Highest bbox IoU |
| `fig_5_10_human_heart.png` | `diagram_graph` | 8.03s | Node R `0.778`, P `0.700`, Edge F1 `0.667`, IoU `0.176` | Best edge F1 |
| `fig_9_10_glass_slab.png` | `diagram_graph` | 5.72s | Node R `1.000`, P `0.750`, Role `0.667`, IoU `0.144` | All optical nodes found |
| `fig_11_12_combo_circuit.png` | `diagram_graph` | 5.90s | Node R `1.000`, P `1.000`, IoU `0.000` | Labels matched; bbox shifted |
| `fig_11_13_joule_circuit.png` | `diagram_graph` | 6.37s | Node R `1.000`, P `0.714`, Role `0.400`, IoU `0.019` | All 5 nodes found |
| `fig_5_14_nephron.png` | `diagram_graph` | 6.53s | Node R `1.000`, P `0.571`, IoU `0.003` | Extra tubule sub-nodes added |
| `fig_11_2_ohms_circuit.png` | `diagram_graph` | 5.62s | Node R `0.800`, P `0.800`, IoU `0.000` | 4/5 nodes matched |
| `fig_9_7_concave_mirror.png` | `diagram_graph` | 5.63s | Node R `0.750`, P `0.600`, IoU `0.000` | 3/4 nodes matched |
| `fig_11_1_simple_circuit.png` | `diagram_graph` | 4.02s | Node R `0.000`, P `0.000` | Honest failure (see below) |
| `fig_11_6_series_resistors.png` | `diagram_graph` | 5.41s | Node R `0.000`, P `0.000` | Honest failure (see below) |
| `fig_11_3_vi_graph.png` | `plot_series` | 8.06s | RMSE `0.1736`, Landmark R `1.000`, P `0.429` | Accurate slope extraction |
| `fig_2_2_parabola.png` | `plot_series` | 8.28s | RMSE `0.5669`, Landmark R `1.000`, P `0.667` | Roots & vertex recovered |
| `fig_2_1_linear_graph.png` | `plot_series` | 7.66s | RMSE `2.0000`, Landmark R `1.000`, P `0.500` | Landmarks exact; scale offset |
| `eq_11_18_parallel_resistance.png` | `equation_tree` | 6.47s | SymPy Eq `0.0`, Tree Ratio `0.500` | Honest failure (multi-visual page) |

## Honest Failure Analysis & Next Fixes
1. **Multi-visual crop ambiguity (`eq_11_18_parallel_resistance.png`):** Because the NCERT page crop included `Figure 11.11` above equation `(11.18)`, `target_type="auto"` compiled the circuit diagram instead of the equation (`sympy_equivalent: 0.0`). This directly motivates an interactive crop-selection UI before compiling dense textbook pages.
2. **Edge ID alignment in scorer:** `score_diagram` compares raw `(source, target, edge_type)` IDs, so when the VLM names a node `cell` instead of `battery`, edge F1 drops to `0.0` even when the graph connections are correct. Mapping matched node pairs before scoring edges will give a truer edge metric.
3. **Overconfident VLM scores (`0.0%` flagged):** Gemini reported `confidence >= 0.80` even on `fig_11_1_simple_circuit.png` and `fig_11_6_series_resistors.png` where label/ID mismatches occurred, confirming that uncalibrated model confidence cannot substitute for deterministic validation + educator review.
