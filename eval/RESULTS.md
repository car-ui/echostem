# Compiler Evaluation Results (Auto-Generated from Raw JSON)

**Run timestamp:** `20261219T125427Z` · **Model:** `gemini:gemini-2.5-flash` · **Dataset:** `19` real cropped NCERT Class 10 figures · **Raw JSON:** [results/eval_20261219T125427Z.json](results/eval_20261219T125427Z.json)

## Aggregate Metrics (Computed Directly from JSON)

| Modality | Count | Mean Latency | Primary Measured Metrics |
| :--- | ---: | ---: | :--- |
| **Diagrams** | 11 | 5.428s | Node R `0.811`, Node P `0.677`, Role Acc `0.583`, Mean BBox IoU `0.126`, Strict Edge F1 `0.015`, **Matched-Pair Edge F1 `0.344`**, Flagged `0.0` |
| **2D Plots** | 3 | 6.627s | Landmark R `0.667`, Landmark P `0.291`, Mean Curve RMSE `0.905`, Flagged `0.0` |
| **Equations** | 5 | 4.52s | SymPy Equivalence `0.0`, Tree Node Ratio `0.62`, Flagged `0.0` |

## Per-Figure Measured Results

| Figure | Type | Latency | Metrics |
| :--- | :--- | ---: | :--- |
| `eq_11_14_series_resistance.png` | `equation_tree` | 8.79s | SymPy Eq `0.0`, Tree Ratio `1.0` |
| `eq_11_18_parallel_resistance.png` | `equation_tree` | 3.68s | SymPy Eq `0.0`, Tree Ratio `0.5` |
| `eq_11_21_joule_heating.png` | `equation_tree` | 3.33s | SymPy Eq `0.0`, Tree Ratio `0.0` |
| `eq_11_5_ohms_law.png` | `equation_tree` | 3.59s | SymPy Eq `0.0`, Tree Ratio `0.6` |
| `eq_4_4_quadratic_formula.png` | `equation_tree` | 3.21s | SymPy Eq `0.0`, Tree Ratio `1.0` |
| `fig_11_12_combo_circuit.png` | `diagram_graph` | 5.32s | Node R `0.875`, P `0.875`, Role `1.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.308` |
| `fig_11_13_joule_circuit.png` | `diagram_graph` | 4.84s | Node R `1.0`, P `0.714`, Role `0.8`, IoU `0.029`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_1_simple_circuit.png` | `diagram_graph` | 3.65s | Node R `0.5`, P `0.667`, Role `0.5`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_2_ohms_circuit.png` | `diagram_graph` | 8.28s | Node R `0.8`, P `0.8`, Role `1.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.6` |
| `fig_11_3_vi_graph.png` | `plot_series` | 6.9s | RMSE `0.1667`, Landmark R `1.0`, P `0.429` |
| `fig_11_6_series_resistors.png` | `diagram_graph` | 4.19s | Node R `0.0`, P `0.0`, Role `0.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_7_parallel_resistors.png` | `diagram_graph` | 6.29s | Node R `1.0`, P `1.0`, Role `0.889`, IoU `0.297`, Strict Edge F1 `0.0`, Matched Edge F1 `1.0` |
| `fig_2_1_linear_graph.png` | `plot_series` | 5.73s | RMSE `2.5495`, Landmark R `0.0`, P `0.0` |
| `fig_2_2_parabola.png` | `plot_series` | 7.25s | RMSE `0.0`, Landmark R `1.0`, P `0.444` |
| `fig_5_10_human_heart.png` | `diagram_graph` | 6.98s | Node R `1.0`, P `0.9`, Role `0.889`, IoU `0.355`, Strict Edge F1 `0.0`, Matched Edge F1 `0.706` |
| `fig_5_11_double_circulation.png` | `diagram_graph` | 6.8s | Node R `1.0`, P `0.667`, Role `1.0`, IoU `0.556`, Strict Edge F1 `0.167`, Matched Edge F1 `0.5` |
| `fig_5_14_nephron.png` | `diagram_graph` | 5.35s | Node R `1.0`, P `0.571`, Role `0.0`, IoU `0.007`, Strict Edge F1 `0.0`, Matched Edge F1 `0.667` |
| `fig_9_10_glass_slab.png` | `diagram_graph` | 4.78s | Node R `1.0`, P `0.5`, Role `0.333`, IoU `0.14`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_9_7_concave_mirror.png` | `diagram_graph` | 3.23s | Node R `0.75`, P `0.75`, Role `0.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
