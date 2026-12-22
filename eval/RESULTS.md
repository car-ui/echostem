# Compiler Evaluation Results (Auto-Generated from Raw JSON)

**Run timestamp:** `20261219T141347Z` · **Scorer version:** `2.1` · **Model:** `gemini:gemini-2.5-flash` · **Runs:** `63` (`21` audited cases) · **Raw JSON:** [results/eval_20261219T141347Z.json](results/eval_20261219T141347Z.json)

## Aggregate Metrics — Mean (Min–Max Range Across Repeats)

| Modality | Runs | Mean Latency | Primary Measured Metrics |
| :--- | ---: | ---: | :--- |
| **Diagrams** | 33 | 5.164s | Node R `0.591 (0.0–1.0)`, Node P `0.627 (0.0–1.0)`, Role Acc `0.394 (0.0–1.0)`, Strict Edge F1 `0.02 (0.0–0.333)`, Matched Undirected Edge F1 `0.371 (0.0–1.0)`, **Directed Typed Edge F1 `0.192 (0.0–1.0)`**, Det-Gate Flagged `17/33` |
| **2D Plots** | 9 | 8.149s | Landmark R `0.667 (0.0–1.0)`, Landmark P `0.347 (0.0–0.5)`, Curve RMSE `1.371 (0.0–3.81)`, **NRMSE `0.208 (0.0–0.476)`** |
| **Equations** | 15 | 3.934s | **SymPy Equivalence `0.8 (0.0–1.0)`**, Tree Node Ratio `0.729 (0.429–1.0)`, Det-Gate Flagged `0/15` |
| **No-Visual Negatives** | 6 | 2.962s | **Abstention Rate `1.0`** (`6/6` prose pages rejected without fabrication) |

**Positive-Crop False Abstention Rate:** `7/57` (`12.3%`) · *Note: positive runs that abstained or errored are scored `0.0` in the aggregates above.*

## Per-Run Measured Results

| Figure | Repeat | Type | Latency | Metrics |
| :--- | ---: | :--- | ---: | :--- |
| `eq_11_14_series_resistance.png` | 1 | `equation_tree` | 7.92s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_14_series_resistance.png` | 2 | `equation_tree` | 4.54s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_14_series_resistance.png` | 3 | `equation_tree` | 3.92s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_18_parallel_resistance.png` | 1 | `equation_tree` | 3.96s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_18_parallel_resistance.png` | 2 | `equation_tree` | 3.46s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_18_parallel_resistance.png` | 3 | `equation_tree` | 3.8s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_21_joule_heating.png` | 1 | `equation_tree` | 3.8s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_21_joule_heating.png` | 2 | `equation_tree` | 3.37s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_21_joule_heating.png` | 3 | `equation_tree` | 3.62s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_5_ohms_law.png` | 1 | `equation_tree` | 3.7s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_11_5_ohms_law.png` | 2 | `equation_tree` | 3.86s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_11_5_ohms_law.png` | 3 | `equation_tree` | 2.78s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_4_4_quadratic_formula.png` | 1 | `equation_tree` | 2.94s | SymPy Eq `0.0`, Tree Ratio `0.6` |
| `eq_4_4_quadratic_formula.png` | 2 | `equation_tree` | 3.8s | SymPy Eq `0.0`, Tree Ratio `0.429` |
| `eq_4_4_quadratic_formula.png` | 3 | `equation_tree` | 3.54s | SymPy Eq `0.0`, Tree Ratio `0.6` |
| `fig_11_12_combo_circuit.png` | 1 | `diagram_graph` | 2.04s | ERROR / ABSTAINED: `Abstained: No STEM visual found in image.` |
| `fig_11_12_combo_circuit.png` | 2 | `diagram_graph` | 2.72s | Node R `0.25`, P `1.0`, Role `0.0`, Edge F1 `0.0`, Typed Edge F1 `0.0` |
| `fig_11_12_combo_circuit.png` | 3 | `diagram_graph` | 4.3s | Node R `0.375`, P `1.0`, Role `0.0`, Edge F1 `0.4`, Typed Edge F1 `0.0` |
| `fig_11_13_joule_circuit.png` | 1 | `diagram_graph` | 5.03s | Node R `0.8`, P `1.0`, Role `0.0`, Edge F1 `0.222`, Typed Edge F1 `0.0` |
| `fig_11_13_joule_circuit.png` | 2 | `diagram_graph` | 4.27s | Node R `0.8`, P `1.0`, Role `0.75`, Edge F1 `0.5`, Typed Edge F1 `0.0` |
| `fig_11_13_joule_circuit.png` | 3 | `diagram_graph` | 4.29s | Node R `0.8`, P `1.0`, Role `1.0`, Edge F1 `0.222`, Typed Edge F1 `0.0` |
| `fig_11_1_simple_circuit.png` | 1 | `diagram_graph` | 5.03s | Node R `0.5`, P `1.0`, Role `0.0`, Edge F1 `0.4`, Typed Edge F1 `0.0` |
| `fig_11_1_simple_circuit.png` | 2 | `diagram_graph` | 3.66s | Node R `0.5`, P `1.0`, Role `0.0`, Edge F1 `0.4`, Typed Edge F1 `0.0` |
| `fig_11_1_simple_circuit.png` | 3 | `diagram_graph` | 3.68s | Node R `0.5`, P `1.0`, Role `0.0`, Edge F1 `0.4`, Typed Edge F1 `0.0` |
| `fig_11_2_ohms_circuit.png` | 1 | `diagram_graph` | 6.2s | Node R `0.8`, P `0.8`, Role `0.0`, Edge F1 `0.6`, Typed Edge F1 `0.2` |
| `fig_11_2_ohms_circuit.png` | 2 | `diagram_graph` | 5.15s | Node R `0.8`, P `0.8`, Role `0.75`, Edge F1 `0.667`, Typed Edge F1 `0.0` |
| `fig_11_2_ohms_circuit.png` | 3 | `diagram_graph` | 5.29s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `0.2` |
| `fig_11_3_vi_graph.png` | 1 | `plot_series` | 7.95s | RMSE `0.1841`, NRMSE `0.1096`, Landmark R `1.0`, P `0.429` |
| `fig_11_3_vi_graph.png` | 2 | `plot_series` | 7.73s | RMSE `0.2924`, NRMSE `0.174`, Landmark R `1.0`, P `0.5` |
| `fig_11_3_vi_graph.png` | 3 | `plot_series` | 7.97s | RMSE `0.2492`, NRMSE `0.1484`, Landmark R `1.0`, P `0.5` |
| `fig_11_6_series_resistors.png` | 1 | `diagram_graph` | 7.81s | Node R `1.0`, P `0.667`, Role `0.333`, Edge F1 `0.5`, Typed Edge F1 `0.0` |
| `fig_11_6_series_resistors.png` | 2 | `diagram_graph` | 7.82s | Node R `1.0`, P `0.667`, Role `1.0`, Edge F1 `0.5`, Typed Edge F1 `0.0` |
| `fig_11_6_series_resistors.png` | 3 | `diagram_graph` | 7.36s | Node R `1.0`, P `0.667`, Role `1.0`, Edge F1 `0.5`, Typed Edge F1 `0.0` |
| `fig_11_7_parallel_resistors.png` | 1 | `diagram_graph` | 2.52s | ERROR / ABSTAINED: `Abstained: No STEM visual found in image. The image contains only descriptive te` |
| `fig_11_7_parallel_resistors.png` | 2 | `diagram_graph` | 3.03s | ERROR / ABSTAINED: `Abstained: No STEM visual found in image. The image contains only textual descri` |
| `fig_11_7_parallel_resistors.png` | 3 | `diagram_graph` | 3.03s | ERROR / ABSTAINED: `Abstained: No STEM visual found in image. The image contains only textual headin` |
| `fig_2_1_linear_graph.png` | 1 | `plot_series` | 7.99s | RMSE `3.81`, NRMSE `0.4762`, Landmark R `0.5`, P `0.5` |
| `fig_2_1_linear_graph.png` | 2 | `plot_series` | 7.44s | RMSE `3.8079`, NRMSE `0.476`, Landmark R `0.0`, P `0.0` |
| `fig_2_1_linear_graph.png` | 3 | `plot_series` | 8.43s | RMSE `3.81`, NRMSE `0.4762`, Landmark R `0.0`, P `0.0` |
| `fig_2_2_parabola.png` | 1 | `plot_series` | 9.43s | RMSE `0.0945`, NRMSE `0.0077`, Landmark R `0.75`, P `0.375` |
| `fig_2_2_parabola.png` | 2 | `plot_series` | 7.85s | RMSE `0.0`, NRMSE `0.0`, Landmark R `1.0`, P `0.444` |
| `fig_2_2_parabola.png` | 3 | `plot_series` | 8.55s | RMSE `0.0945`, NRMSE `0.0077`, Landmark R `0.75`, P `0.375` |
| `fig_5_10_human_heart.png` | 1 | `diagram_graph` | 6.74s | Node R `0.889`, P `0.889`, Role `0.875`, Edge F1 `0.714`, Typed Edge F1 `0.714` |
| `fig_5_10_human_heart.png` | 2 | `diagram_graph` | 7.22s | Node R `1.0`, P `0.9`, Role `0.889`, Edge F1 `0.8`, Typed Edge F1 `0.8` |
| `fig_5_10_human_heart.png` | 3 | `diagram_graph` | 7.85s | Node R `1.0`, P `0.9`, Role `0.889`, Edge F1 `0.8`, Typed Edge F1 `0.8` |
| `fig_5_11_double_circulation.png` | 1 | `diagram_graph` | 6.3s | Node R `1.0`, P `0.857`, Role `1.0`, Edge F1 `0.667`, Typed Edge F1 `0.667` |
| `fig_5_11_double_circulation.png` | 2 | `diagram_graph` | 8.03s | Node R `1.0`, P `0.667`, Role `1.0`, Edge F1 `0.286`, Typed Edge F1 `0.286` |
| `fig_5_11_double_circulation.png` | 3 | `diagram_graph` | 6.63s | Node R `1.0`, P `0.857`, Role `1.0`, Edge F1 `0.667`, Typed Edge F1 `0.667` |
| `fig_5_14_nephron.png` | 1 | `diagram_graph` | 7.27s | Node R `0.25`, P `0.333`, Role `0.0`, Edge F1 `0.0`, Typed Edge F1 `0.0` |
| `fig_5_14_nephron.png` | 2 | `diagram_graph` | 3.42s | Node R `0.25`, P `0.333`, Role `0.0`, Edge F1 `0.0`, Typed Edge F1 `0.0` |
| `fig_5_14_nephron.png` | 3 | `diagram_graph` | 8.3s | Node R `0.25`, P `0.333`, Role `0.0`, Edge F1 `0.0`, Typed Edge F1 `0.0` |
| `fig_9_10_glass_slab.png` | 1 | `diagram_graph` | 2.88s | ERROR / ABSTAINED: `Abstained: No STEM visual found in image.` |
| `fig_9_10_glass_slab.png` | 2 | `diagram_graph` | 1.74s | ERROR / ABSTAINED: `Abstained: The provided image contains only instructional text paragraphs and ex` |
| `fig_9_10_glass_slab.png` | 3 | `diagram_graph` | 2.82s | ERROR / ABSTAINED: `Abstained: No STEM visual found in image. The image contains only instructional ` |
| `fig_9_7_concave_mirror.png` | 1 | `diagram_graph` | 7.93s | Node R `0.75`, P `0.429`, Role `1.0`, Edge F1 `0.0`, Typed Edge F1 `0.0` |
| `fig_9_7_concave_mirror.png` | 2 | `diagram_graph` | 4.81s | Node R `1.0`, P `0.8`, Role `0.25`, Edge F1 `1.0`, Typed Edge F1 `1.0` |
| `fig_9_7_concave_mirror.png` | 3 | `diagram_graph` | 5.24s | Node R `1.0`, P `0.8`, Role `0.25`, Edge F1 `1.0`, Typed Edge F1 `1.0` |
| `neg_prose_biology.png` | 1 | `none` | 3.19s | Abstained `1.0` (Abstained: No STEM visual found in image. The image contains only plain textbook prose regarding liv) |
| `neg_prose_biology.png` | 2 | `none` | 3.46s | Abstained `1.0` (Abstained: No STEM visual found in image.) |
| `neg_prose_biology.png` | 3 | `none` | 2.49s | Abstained `1.0` (Abstained: The image contains only plain textbook prose and introductory text regarding life process) |
| `neg_prose_electricity.png` | 1 | `none` | 2.87s | Abstained `1.0` (Abstained: No STEM visual found in image.) |
| `neg_prose_electricity.png` | 2 | `none` | 3.03s | Abstained `1.0` (Abstained: No STEM visual found in image.) |
| `neg_prose_electricity.png` | 3 | `none` | 2.73s | Abstained `1.0` (Abstained: No STEM visual found in image.) |

## Failure Analysis & Weak Figures

- **Directed Typed Edge F1 & Role Accuracy:** Edge connectivity and component-role typing remain the weakest diagram metrics. Models frequently omit `direction` or collapse specific roles (`meter`, `resistor`, `chamber`) into generic labels, so educator review remains mandatory before classroom use.
- **2D Plot Scale & Landmarks (`fig_2_1_linear_graph.png`):** On textbook coordinate grids without dense tick labels, sampled `(x, y)` points drift in scale (elevating NRMSE) and key landmarks (intercepts/slope endpoints) are inconsistently detected across repeats.
- **BBox Localization Dropped:** Model-predicted normalized bounding boxes (`mean_bbox_iou` ~`0.007` in prior runs) do not reliably align with component positions; the experimental bbox overlay was removed from Compiler Studio.
- **Deterministic Gate Scope:** Structural checks catch missing `±` branches (`MISSING_PM_BRANCH`), invalid ASTs, and disconnected/isolated graph nodes, but passing the gate does not verify semantic faithfulness to the source textbook figure.
