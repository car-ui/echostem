# Compiler Evaluation Results (Auto-Generated from Raw JSON)

**Run timestamp:** `20261219T132750Z` · **Model:** `gemini:gemini-2.5-flash` · **Dataset:** `38` real cropped NCERT Class 10 figures · **Raw JSON:** [results/eval_20261219T132750Z.json](results/eval_20261219T132750Z.json)

## Aggregate Metrics (Computed Directly from JSON)

| Modality | Count | Mean Latency | Primary Measured Metrics |
| :--- | ---: | ---: | :--- |
| **Diagrams** | 22 | 5.495s | Node R `0.741`, Node P `0.694`, Role Acc `0.428`, Mean BBox IoU `0.136`, Strict Edge F1 `0.04`, **Matched-Pair Edge F1 `0.406`**, Flagged `0.0` |
| **2D Plots** | 6 | 6.903s | Landmark R `0.708`, Landmark P `0.313`, Mean Curve RMSE `0.935`, Flagged `0.0` |
| **Equations** | 10 | 3.256s | SymPy Equivalence `0.4`, Tree Node Ratio `0.553`, Flagged `0.0` |

## Per-Figure Measured Results

| Figure | Type | Latency | Metrics |
| :--- | :--- | ---: | :--- |
| `eq_11_14_series_resistance.png` | `equation_tree` | 3.92s | SymPy Eq `0.0`, Tree Ratio `1.0` |
| `eq_11_14_series_resistance.png` | `equation_tree` | 3.34s | SymPy Eq `0.0`, Tree Ratio `1.0` |
| `eq_11_18_parallel_resistance.png` | `equation_tree` | 6.14s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_18_parallel_resistance.png` | `equation_tree` | 2.57s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_21_joule_heating.png` | `equation_tree` | 2.66s | SymPy Eq `0.0`, Tree Ratio `0.0` |
| `eq_11_21_joule_heating.png` | `equation_tree` | 3.34s | SymPy Eq `0.0`, Tree Ratio `0.0` |
| `eq_11_5_ohms_law.png` | `equation_tree` | 2.75s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_11_5_ohms_law.png` | `equation_tree` | 2.69s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_4_4_quadratic_formula.png` | `equation_tree` | 2.24s | SymPy Eq `0.0`, Tree Ratio `0.333` |
| `eq_4_4_quadratic_formula.png` | `equation_tree` | 2.91s | SymPy Eq `0.0`, Tree Ratio `1.0` |
| `fig_11_12_combo_circuit.png` | `diagram_graph` | 14.7s | Node R `1.0`, P `1.0`, Role `0.125`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.462` |
| `fig_11_12_combo_circuit.png` | `diagram_graph` | 4.82s | Node R `0.875`, P `0.875`, Role `0.286`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.308` |
| `fig_11_13_joule_circuit.png` | `diagram_graph` | 4.29s | Node R `1.0`, P `1.0`, Role `0.8`, IoU `0.01`, Strict Edge F1 `0.0`, Matched Edge F1 `0.6` |
| `fig_11_13_joule_circuit.png` | `diagram_graph` | 4.9s | Node R `1.0`, P `0.714`, Role `0.6`, IoU `0.019`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_1_simple_circuit.png` | `diagram_graph` | 2.77s | Node R `0.5`, P `1.0`, Role `0.5`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_1_simple_circuit.png` | `diagram_graph` | 2.73s | Node R `0.5`, P `1.0`, Role `0.5`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_2_ohms_circuit.png` | `diagram_graph` | 4.36s | Node R `0.8`, P `0.8`, Role `0.75`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.667` |
| `fig_11_2_ohms_circuit.png` | `diagram_graph` | 4.75s | Node R `0.8`, P `0.8`, Role `0.75`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.6` |
| `fig_11_3_vi_graph.png` | `plot_series` | 9.19s | RMSE `0.1749`, Landmark R `1.0`, P `0.429` |
| `fig_11_3_vi_graph.png` | `plot_series` | 6.15s | RMSE `0.1791`, Landmark R `1.0`, P `0.429` |
| `fig_11_6_series_resistors.png` | `diagram_graph` | 7.0s | Node R `0.0`, P `0.0`, Role `0.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_6_series_resistors.png` | `diagram_graph` | 3.88s | Node R `0.0`, P `0.0`, Role `0.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_11_7_parallel_resistors.png` | `diagram_graph` | 6.66s | Node R `1.0`, P `1.0`, Role `1.0`, IoU `0.447`, Strict Edge F1 `0.0`, Matched Edge F1 `1.0` |
| `fig_11_7_parallel_resistors.png` | `diagram_graph` | 6.04s | Node R `1.0`, P `1.0`, Role `1.0`, IoU `0.557`, Strict Edge F1 `0.0`, Matched Edge F1 `1.0` |
| `fig_2_1_linear_graph.png` | `plot_series` | 5.34s | RMSE `3.1623`, Landmark R `0.0`, P `0.0` |
| `fig_2_1_linear_graph.png` | `plot_series` | 6.07s | RMSE `2.0`, Landmark R `0.5`, P `0.2` |
| `fig_2_2_parabola.png` | `plot_series` | 6.98s | RMSE `0.0945`, Landmark R `0.75`, P `0.375` |
| `fig_2_2_parabola.png` | `plot_series` | 7.69s | RMSE `0.0`, Landmark R `1.0`, P `0.444` |
| `fig_5_10_human_heart.png` | `diagram_graph` | 6.22s | Node R `1.0`, P `0.9`, Role `0.889`, IoU `0.263`, Strict Edge F1 `0.0`, Matched Edge F1 `0.75` |
| `fig_5_10_human_heart.png` | `diagram_graph` | 6.7s | Node R `1.0`, P `0.9`, Role `0.889`, IoU `0.295`, Strict Edge F1 `0.0`, Matched Edge F1 `0.8` |
| `fig_5_11_double_circulation.png` | `diagram_graph` | 6.11s | Node R `1.0`, P `0.857`, Role `0.667`, IoU `0.631`, Strict Edge F1 `0.333`, Matched Edge F1 `0.667` |
| `fig_5_11_double_circulation.png` | `diagram_graph` | 5.89s | Node R `1.0`, P `0.857`, Role `0.0`, IoU `0.629`, Strict Edge F1 `0.333`, Matched Edge F1 `0.667` |
| `fig_5_14_nephron.png` | `diagram_graph` | 5.94s | Node R `1.0`, P `0.571`, Role `0.0`, IoU `0.002`, Strict Edge F1 `0.222`, Matched Edge F1 `0.667` |
| `fig_5_14_nephron.png` | `diagram_graph` | 5.37s | Node R `1.0`, P `0.571`, Role `0.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.75` |
| `fig_9_10_glass_slab.png` | `diagram_graph` | 4.35s | Node R `1.0`, P `0.75`, Role `0.667`, IoU `0.135`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_9_10_glass_slab.png` | `diagram_graph` | 4.76s | Node R `0.333`, P `0.167`, Role `0.0`, IoU `0.015`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_9_7_concave_mirror.png` | `diagram_graph` | 4.32s | Node R `0.25`, P `0.25`, Role `0.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
| `fig_9_7_concave_mirror.png` | `diagram_graph` | 4.34s | Node R `0.25`, P `0.25`, Role `0.0`, IoU `0.0`, Strict Edge F1 `0.0`, Matched Edge F1 `0.0` |
