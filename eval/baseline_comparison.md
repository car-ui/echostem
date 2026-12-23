# Plain Alt-Text Baseline vs. EchoSTEM Structured Output

Checks how many gold diagram node labels are explicitly present in ordinary LLM-generated alt-text.

| Figure | Gold Nodes | Plain Alt-Text Label Recall | Alt-Text Excerpt |
| :--- | ---: | ---: | :--- |
| `fig_11_12_combo_circuit.png` | 8 | `0.875` | A textbook diagram labeled Figure 11.12 showing an electric circuit with a battery, a switch K, an ammeter A measuring c |
| `fig_11_13_joule_circuit.png` | 5 | `0.6` | Circuit diagram labeled 'Figure 11.13 A steady current in a purely resistive electric circuit'. It shows a closed loop w |
| `fig_11_1_simple_circuit.png` | 4 | `1.0` | A schematic diagram of a closed electrical circuit labeled 'Figure 11.1'. The circuit consists of a battery cell with po |
| `fig_11_2_ohms_circuit.png` | 5 | `0.8` | An illustration labeled Figure 11.2, showing an electric circuit for studying Ohm's law. A closed loop circuit contains  |
| `fig_11_6_series_resistors.png` | 6 | `0.833` | Figure 11.6 shows a circuit diagram of three resistors R1, R2, and R3 connected in series. A battery is connected in ser |
| `fig_11_7_parallel_resistors.png` | 9 | `0.667` | Circuit diagram titled 'Figure 11.7 Resistors in parallel'. It shows three resistors, labeled R1, R2, and R3, connected  |
| `fig_5_10_human_heart.png` | 9 | `1.0` | Figure 5.10 shows a schematic sectional view of the human heart, depicting the four chambers (right and left atria, righ |
| `fig_5_11_double_circulation.png` | 6 | `1.0` | Figure 5.11 shows a schematic representation of the human circulatory system. The diagram is vertically oriented, featur |
| `fig_5_14_nephron.png` | 4 | `1.0` | A detailed textbook diagram titled 'Figure 5.14 Structure of a nephron' illustrates the anatomy of a kidney's functional |
| `fig_9_10_glass_slab.png` | 3 | `1.0` | Figure 9.10 titled 'Refraction of light through a rectangular glass slab'. It shows a rectangular glass slab with air ab |
| `fig_9_7_concave_mirror.png` | 4 | `1.0` | Diagram labeled (a) showing light rays from an object at infinity entering a concave mirror. Parallel rays from object A |

**Mean Plain Alt-Text Label Recall:** `0.889` across `11` diagram(s).
