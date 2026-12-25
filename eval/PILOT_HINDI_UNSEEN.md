# Hindi & Unseen NCERT Pilot Evaluation (E7 / E8)

**Timestamp:** `20261225T1827Z` · **Scorer version:** `2.1` · **Raw JSON:** [results/pilot_hindi_unseen_20261225.json](results/pilot_hindi_unseen_20261225.json)

> **Scope & Honesty Note:** This is a **4-case pilot holdout** run with zero prompt modifications on freshly cropped **2026–27 official NCERT Class 10** pages (kept out of git to respect NCERT copyright). It is kept strictly separate from the 21-case seen benchmark in [RESULTS.md](RESULTS.md). A single repeat per case is indicative only; Hindi label fluency still requires review by a Hindi-medium science teacher.

## Measured Pilot Results (Live Gemini, Zero Prompt Changes)

| Case | Group | Source | Latency | Result |
| :--- | :--- | :--- | ---: | :--- |
| `hi_fig_11_1_simple_circuit.png` | Hindi (E7) | `jhsc111.pdf` p. 2 | 5.89s | Node R `1.0`, Node P `1.0`, Role Acc `1.0`, Edge F1 `1.0`, **Typed Edge F1 `1.0`** |
| `hi_fig_11_7_parallel_resistors.png` | Hindi (E7) | `jhsc111.pdf` p. 13 | 7.01s | Node R `0.889`, Node P `0.889`, Role Acc `1.0`, Edge F1 `0.833`, **Typed Edge F1 `0.667`** |
| `unseen_fig_10_1_human_eye.png` | Unseen (E8) | `jesc110.pdf` p. 1 | 6.24s | Node R **`1.0`**, Node P **`1.0`**, Role Acc `0.0` *(gold used generic `organ`/`medium` placeholders; edges omitted in pilot gold)* |
| `unseen_neg_prism_prose.png` | Unseen Neg (E8) | `jesc110.pdf` p. 5 | 2.19s | **Abstained (`1/1`)** — rejected text-only `Activity 10.1` without fabricating a prism diagram |

## Takeaways
- **Hindi Edition (`jhsc111.pdf`):** Confirmed that the official 2026–27 Hindi NCERT chapter prints **`पार्श्वक्रम संयोजन`** (matching our E14 fix across the app). Both Hindi circuit crops compiled cleanly with high node and edge accuracy.
- **Unseen Chapter (`jesc110.pdf`):** On an untouched chapter (*The Human Eye and the Colourful World*), the compiler detected all **9/9** printed anatomical labels (`1.0` precision, `1.0` recall) and correctly abstained on a harder prose-only prism activity page.
- **Next step for a full E7/E8 benchmark:** Expand to 20+ unseen figures across additional chapters/classes with teacher-verified gold graphs (including directed edges and Hindi-medium label sign-off) and run 3 repeats per figure.
