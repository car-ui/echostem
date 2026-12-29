# Compiler Evaluation Results (Auto-Generated from Raw JSON)

**Run timestamp:** `20261223T083607Z` · **Scorer version:** `2.3` · **Models:** `gemini, gemini:gemini-2.5-flash, gemini:gemini-3.5-flash-lite` · **Runs:** `63` (`21` audited cases) · **Raw JSON:** [results/eval_20261223T083607Z.json](results/eval_20261223T083607Z.json)

## Aggregate Metrics — Mean (Min–Max Range Across Repeats)

| Modality | Runs | Mean Latency | Primary Measured Metrics |
| :--- | ---: | ---: | :--- |
| **Diagrams** | 33 | 10.108s | Node R `0.97 (0.667–1.0)`, Node P `0.849 (0.5–1.0)`, Role Acc `0.902 (0.25–1.0)`, Strict Edge F1 `0.035 (0.0–0.5)`, Matched Undirected Edge F1 `0.676 (0.0–1.0)`, **Directed Typed Edge F1 `0.489 (0.0–1.0)`**, Fair Wire Edge F1 `0.666 (0.0–1.0)`, **Relation-Aware Edge F1 `0.474 (0.0–1.0)`**, Det-Gate Flagged `11/33` |
| **2D Plots** | 9 | 8.972s | Valid Plots `9/9`, Landmark R `0.861 (0.5–1.0)`, Landmark P `0.394 (0.25–0.5)`, Curve RMSE `0.019 (0.0–0.095)`, **NRMSE `0.007 (0.0–0.019)`** |
| **Equations** | 15 | 6.829s | **SymPy Equivalence `0.867 (0.0–1.0)`**, Tree Node Ratio `0.628 (0.0–1.0)`, Det-Gate Flagged `2/15` |
| **No-Visual Negatives** | 6 | 4.102s | **Abstention Rate `1.0`** (`6/6` prose pages rejected without fabrication) |

**Positive-Crop False Abstention Rate:** `0/57` (`0.0%`) · *Note: positive runs that abstained or errored are scored `0.0` in the aggregates above.*

## Per-Run Measured Results

| Figure | Repeat | Type | Latency | Metrics |
| :--- | ---: | :--- | ---: | :--- |
| `eq_11_14_series_resistance.png` | 1 | `equation_tree` | 13.17s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_14_series_resistance.png` | 2 | `equation_tree` | 5.72s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_14_series_resistance.png` | 3 | `equation_tree` | 6.44s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_18_parallel_resistance.png` | 1 | `equation_tree` | 6.74s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_18_parallel_resistance.png` | 2 | `equation_tree` | 5.48s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_18_parallel_resistance.png` | 3 | `equation_tree` | 4.08s | SymPy Eq `1.0`, Tree Ratio `0.5` |
| `eq_11_21_joule_heating.png` | 1 | `equation_tree` | 9.2s | SymPy Eq `1.0`, Tree Ratio `0.75` |
| `eq_11_21_joule_heating.png` | 2 | `equation_tree` | 4.15s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_21_joule_heating.png` | 3 | `equation_tree` | 4.22s | SymPy Eq `1.0`, Tree Ratio `1.0` |
| `eq_11_5_ohms_law.png` | 1 | `equation_tree` | 6.3s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_11_5_ohms_law.png` | 2 | `equation_tree` | 3.51s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_11_5_ohms_law.png` | 3 | `equation_tree` | 6.04s | SymPy Eq `1.0`, Tree Ratio `0.6` |
| `eq_4_4_quadratic_formula.png` | 1 | `equation_tree` | 11.12s | SymPy Eq `0.0`, Tree Ratio `0.0` |
| `eq_4_4_quadratic_formula.png` | 2 | `equation_tree` | 4.96s | SymPy Eq `1.0`, Tree Ratio `0.375` |
| `eq_4_4_quadratic_formula.png` | 3 | `equation_tree` | 11.31s | SymPy Eq `0.0`, Tree Ratio `0.0` |
| `fig_11_12_combo_circuit.png` | 1 | `diagram_graph` | 10.48s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `0.462`, Typed Edge F1 `0.0`, Wire Edge F1 `0.462` |
| `fig_11_12_combo_circuit.png` | 2 | `diagram_graph` | 12.45s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `0.462`, Typed Edge F1 `0.0`, Wire Edge F1 `0.462` |
| `fig_11_12_combo_circuit.png` | 3 | `diagram_graph` | 6.2s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `0.462`, Typed Edge F1 `0.0`, Wire Edge F1 `0.462` |
| `fig_11_13_joule_circuit.png` | 1 | `diagram_graph` | 10.91s | Node R `1.0`, P `0.714`, Role `1.0`, Edge F1 `0.154`, Typed Edge F1 `0.0`, Wire Edge F1 `0.154` |
| `fig_11_13_joule_circuit.png` | 2 | `diagram_graph` | 9.23s | Node R `1.0`, P `0.714`, Role `1.0`, Edge F1 `0.154`, Typed Edge F1 `0.0`, Wire Edge F1 `0.154` |
| `fig_11_13_joule_circuit.png` | 3 | `diagram_graph` | 7.57s | Node R `1.0`, P `0.714`, Role `1.0`, Edge F1 `0.154`, Typed Edge F1 `0.0`, Wire Edge F1 `0.154` |
| `fig_11_1_simple_circuit.png` | 1 | `diagram_graph` | 6.64s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `1.0`, Wire Edge F1 `1.0` |
| `fig_11_1_simple_circuit.png` | 2 | `diagram_graph` | 6.11s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `1.0`, Wire Edge F1 `1.0` |
| `fig_11_1_simple_circuit.png` | 3 | `diagram_graph` | 10.27s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `1.0`, Wire Edge F1 `1.0` |
| `fig_11_2_ohms_circuit.png` | 1 | `diagram_graph` | 7.58s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `0.2`, Wire Edge F1 `1.0` |
| `fig_11_2_ohms_circuit.png` | 2 | `diagram_graph` | 7.15s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `0.2`, Wire Edge F1 `1.0` |
| `fig_11_2_ohms_circuit.png` | 3 | `diagram_graph` | 6.27s | Node R `0.8`, P `0.8`, Role `1.0`, Edge F1 `0.6`, Typed Edge F1 `0.2`, Wire Edge F1 `0.6` |
| `fig_11_3_vi_graph.png` | 1 | `plot_series` | 10.02s | RMSE `0.0265`, NRMSE `0.0189`, Landmark R `1.0`, P `0.429` |
| `fig_11_3_vi_graph.png` | 2 | `plot_series` | 3.78s | RMSE `0.0265`, NRMSE `0.0189`, Landmark R `1.0`, P `0.429` |
| `fig_11_3_vi_graph.png` | 3 | `plot_series` | 5.21s | RMSE `0.0265`, NRMSE `0.0189`, Landmark R `1.0`, P `0.429` |
| `fig_11_6_series_resistors.png` | 1 | `diagram_graph` | 9.73s | Node R `1.0`, P `0.667`, Role `1.0`, Edge F1 `0.5`, Typed Edge F1 `0.0`, Wire Edge F1 `0.5` |
| `fig_11_6_series_resistors.png` | 2 | `diagram_graph` | 7.26s | Node R `1.0`, P `0.667`, Role `1.0`, Edge F1 `0.5`, Typed Edge F1 `0.0`, Wire Edge F1 `0.5` |
| `fig_11_6_series_resistors.png` | 3 | `diagram_graph` | 8.61s | Node R `1.0`, P `0.667`, Role `1.0`, Edge F1 `0.5`, Typed Edge F1 `0.25`, Wire Edge F1 `0.5` |
| `fig_11_7_parallel_resistors.png` | 1 | `diagram_graph` | 8.09s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `0.833`, Typed Edge F1 `0.667`, Wire Edge F1 `0.833` |
| `fig_11_7_parallel_resistors.png` | 2 | `diagram_graph` | 13.62s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `0.583`, Wire Edge F1 `1.0` |
| `fig_11_7_parallel_resistors.png` | 3 | `diagram_graph` | 9.31s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `0.833`, Wire Edge F1 `1.0` |
| `fig_2_1_linear_graph.png` | 1 | `plot_series` | 8.18s | RMSE `0.0`, NRMSE `0.0`, Landmark R `0.5`, P `0.25` |
| `fig_2_1_linear_graph.png` | 2 | `plot_series` | 11.06s | RMSE `0.0`, NRMSE `0.0`, Landmark R `0.5`, P `0.25` |
| `fig_2_1_linear_graph.png` | 3 | `plot_series` | 9.33s | RMSE `0.0`, NRMSE `0.0`, Landmark R `1.0`, P `0.5` |
| `fig_2_2_parabola.png` | 1 | `plot_series` | 5.11s | RMSE `0.0945`, NRMSE `0.0077`, Landmark R `0.75`, P `0.375` |
| `fig_2_2_parabola.png` | 2 | `plot_series` | 21.39s | RMSE `0.0`, NRMSE `0.0`, Landmark R `1.0`, P `0.444` |
| `fig_2_2_parabola.png` | 3 | `plot_series` | 6.67s | RMSE `0.0`, NRMSE `0.0`, Landmark R `1.0`, P `0.444` |
| `fig_5_10_human_heart.png` | 1 | `diagram_graph` | 12.77s | Node R `1.0`, P `0.9`, Role `1.0`, Edge F1 `0.8`, Typed Edge F1 `0.8`, Wire Edge F1 `0.8` |
| `fig_5_10_human_heart.png` | 2 | `diagram_graph` | 11.27s | Node R `0.889`, P `0.889`, Role `1.0`, Edge F1 `0.714`, Typed Edge F1 `0.714`, Wire Edge F1 `0.714` |
| `fig_5_10_human_heart.png` | 3 | `diagram_graph` | 11.86s | Node R `0.889`, P `0.889`, Role `0.875`, Edge F1 `0.714`, Typed Edge F1 `0.714`, Wire Edge F1 `0.714` |
| `fig_5_11_double_circulation.png` | 1 | `diagram_graph` | 14.98s | Node R `1.0`, P `0.75`, Role `1.0`, Edge F1 `0.667`, Typed Edge F1 `0.667`, Wire Edge F1 `0.667` |
| `fig_5_11_double_circulation.png` | 2 | `diagram_graph` | 8.87s | Node R `1.0`, P `0.75`, Role `1.0`, Edge F1 `0.667`, Typed Edge F1 `0.667`, Wire Edge F1 `0.667` |
| `fig_5_11_double_circulation.png` | 3 | `diagram_graph` | 11.83s | Node R `1.0`, P `0.857`, Role `1.0`, Edge F1 `0.667`, Typed Edge F1 `0.667`, Wire Edge F1 `0.667` |
| `fig_5_14_nephron.png` | 1 | `diagram_graph` | 17.77s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `0.833`, Wire Edge F1 `0.833` |
| `fig_5_14_nephron.png` | 2 | `diagram_graph` | 16.07s | Node R `1.0`, P `1.0`, Role `0.714`, Edge F1 `1.0`, Typed Edge F1 `0.833`, Wire Edge F1 `0.833` |
| `fig_5_14_nephron.png` | 3 | `diagram_graph` | 9.42s | Node R `1.0`, P `1.0`, Role `1.0`, Edge F1 `1.0`, Typed Edge F1 `1.0`, Wire Edge F1 `1.0` |
| `fig_9_10_glass_slab.png` | 1 | `diagram_graph` | 6.95s | Node R `1.0`, P `0.75`, Role `0.667`, Edge F1 `0.4`, Typed Edge F1 `0.4`, Wire Edge F1 `0.4` |
| `fig_9_10_glass_slab.png` | 2 | `diagram_graph` | 14.03s | Node R `1.0`, P `0.6`, Role `0.667`, Edge F1 `0.4`, Typed Edge F1 `0.4`, Wire Edge F1 `0.4` |
| `fig_9_10_glass_slab.png` | 3 | `diagram_graph` | 7.56s | Node R `0.667`, P `0.5`, Role `1.0`, Edge F1 `0.0`, Typed Edge F1 `0.0`, Wire Edge F1 `0.0` |
| `fig_9_7_concave_mirror.png` | 1 | `diagram_graph` | 9.69s | Node R `1.0`, P `0.8`, Role `0.25`, Edge F1 `1.0`, Typed Edge F1 `1.0`, Wire Edge F1 `1.0` |
| `fig_9_7_concave_mirror.png` | 2 | `diagram_graph` | 6.71s | Node R `0.75`, P `0.6`, Role `0.333`, Edge F1 `0.5`, Typed Edge F1 `0.5`, Wire Edge F1 `0.5` |
| `fig_9_7_concave_mirror.png` | 3 | `diagram_graph` | 16.31s | Node R `1.0`, P `0.8`, Role `0.25`, Edge F1 `1.0`, Typed Edge F1 `1.0`, Wire Edge F1 `1.0` |
| `neg_prose_biology.png` | 1 | `none` | 4.48s | Abstained `1.0` (Abstained: No STEM visual found in image. The image contains only plain prose text discussing life p) |
| `neg_prose_biology.png` | 2 | `none` | 2.86s | Abstained `1.0` (Abstained: No STEM visual found in image. The page contains only plain prose and text paragraphs.) |
| `neg_prose_biology.png` | 3 | `none` | 2.45s | Abstained `1.0` (Abstained: No STEM visual found in image.) |
| `neg_prose_electricity.png` | 1 | `none` | 7.76s | Abstained `1.0` (Abstained: No STEM visual found in image. The image contains only plain prose paragraphs introducing) |
| `neg_prose_electricity.png` | 2 | `none` | 3.83s | Abstained `1.0` (Abstained: No STEM visual found in image. The image contains only textbook prose and headings.) |
| `neg_prose_electricity.png` | 3 | `none` | 3.23s | Abstained `1.0` (Abstained: No STEM visual found in image. The image contains only textbook prose and section heading) |

## Failure Analysis & Weak Figures

- **Directed Typed Edge F1 & Role Accuracy:** Edge connectivity and component-role typing remain the weakest diagram metrics. Models frequently omit `direction` or collapse specific roles (`meter`, `resistor`, `chamber`) into generic labels, so educator review remains mandatory before classroom use.
- **2D Plot Scale & Landmarks (`fig_2_1_linear_graph.png`):** Prior Dec 19 runs clipped the upper grid of `fig_2_1_linear_graph.png`, hiding `(0, 3)` and `(2, 7)` and causing consistent landmark misses. The crop is now unclipped in `eval/manifest.json`.
- **BBox Localization Dropped:** Model-predicted normalized bounding boxes (`mean_bbox_iou` ~`0.007` in prior runs) do not reliably align with component positions; the experimental bbox overlay was removed from Compiler Studio.
- **Deterministic Gate Scope:** Structural checks catch missing `±` branches (`MISSING_PM_BRANCH`), invalid ASTs, and disconnected/isolated graph nodes, but passing the gate does not verify semantic faithfulness to the source textbook figure.
