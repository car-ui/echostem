# EchoSTEM — Honest 4-Minute Round 2 Demo Script

> **Tip:** Record at 1080p / 30fps with desktop audio enabled so judges hear stereo panning, pitch sweeps, Nemeth/ClearSpeak math reading, and Hindi/English speech clearly. Keep every claim strictly tied to what is actually measured in `eval/RESULTS.md` and `docs/USABILITY_LOG.md`.

### 0:00 – 0:30 | Concrete User Problem
- Show an actual NCERT Class 10 Science page (*Chapter 11: Electricity*, **Fig 11.7** parallel resistors) and demonstrate what standard assistive tech exposes on that specific file (untagged figure + flat garbled math text).

### 0:30 – 1:45 | Core Flow: Recorded Live Compile, Uncertainty & Spatial Navigation
- Switch to **Compile a page** (`Tab 3`): play a recorded live compile of an unseen NCERT diagram image (keep a pre-recorded backup clip ready in case of API rate limits/outage). Show the source preview beside the extracted nodes/relations, plus an abstention example (`unseen_neg_prism_prose.png` rejected cleanly with no hallucinated diagram).
- Open in **Explore**: toggle **Curtain (`Ctrl+B`)**, walk through nodes with `→` / `↓` (stereo panning + concise verbal position cues; show **Stereo / Mono** toggle), press `R` / `Enter` for full details, fix/confirm a flagged node with **Edit label** (requiring the educator token), and ask one Hindi question (`L` + `Space`) focused on `R2`.

### 1:45 – 2:35 | Pitch-Sonified Plot & Equation Tree
- Open **Quadratic Equations**: press `P` on `y = x² - 3x - 4` to sweep the curve in pitch (`220–880 Hz`) and hear the roots (`x = -1, 4`) and vertex (`1.5, -6.25`).
- Open **Quadratic Formula**: press `↓` to drill into `Right Side Fraction → Numerator → Square Root → Discriminant`, noting that **SymPy parses the symbolic expression** separately from human visual verification, and show the lazy-loaded Nemeth Braille / ClearSpeak output.

### 2:35 – 3:25 | Evidence & Qualitative Testing
- Open **Evidence**: show the **PDF Visual Accessibility Triage** (counts untagged figures and math-pattern anomalies per page — *explicitly framed as heuristic triage, not a screen-reader score*).
- Summarize the **measured evaluation** (`eval/RESULTS.md`, 63 runs / 21 audited NCERT cases, both **Directed Typed Edge F1** and **Fair Wire Edge F1**) and the **qualitative session log** (`docs/USABILITY_LOG.md`, `n = 1` Windows Narrator session — *do not claim statistical learning gains or a "planned pilot" as completed proof*).

### 3:25 – 4:00 | Offline Saved Packs & Honest Next Steps
- Click **Save chapter offline** (stores chapter JSON in IndexedDB + caches concise stepping voice clips in EN and HI via Cache API), clearly separating **offline saved-pack navigation** from **online AI compilation / live tutor**.
- Close with the concrete remaining items: named teacher sign-off on the 7 bundled figures, real NVDA + Windows / TalkBack + Android clips, and a controlled multi-learner study.
