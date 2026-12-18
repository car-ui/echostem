# EchoSTEM — Honest 3-Minute Round 2 Demo Script

> **Tip:** Record at 1080p / 30fps with desktop audio enabled so judges hear stereo panning, pitch sweeps, and Hindi/English speech clearly. Make sure every claim matches what is actually measured.

### 0:00 – 0:25 | Concrete User Problem
- Show an actual NCERT Class 10 Science page (*Chapter 11: Electricity*, Fig 11.6) and demonstrate what standard assistive tech exposes on that specific file (untagged figure + flat math text).

### 0:25 – 1:25 | Core Flow: Compile, Uncertainty & Spatial Navigation
- Switch to **Compile a page** (`Tab 3`): upload an unseen supported circuit diagram image (with live `GEMINI_API_KEY` active), show the source preview beside the extracted nodes/relations, and point out low-confidence flagging.
- Open in **Explore**: toggle **Curtain (`Ctrl+B`)**, walk through nodes with `→` / `↓` (stereo panning + verbal position cues; also show the **Stereo / Mono** toggle for mono headphones), fix/confirm a flagged node with **Edit label**, and ask one Hindi question (`L` + `Space`) focused on `R2`.

### 1:25 – 2:10 | Pitch-Sonified Plot & Equation AST
- Open **Quadratic Equations**: press `P` on `y = x² - 3x - 4` to sweep the curve in pitch (`220–880 Hz`) and hear the roots (`x = -1, 4`) and vertex (`1.5, -6.25`).
- Open **Quadratic Formula**: press `↓` to drill into `Right Side Fraction → Numerator → Square Root → Discriminant`, noting that **SymPy parses the symbolic expression** separately from human visual verification.

### 2:10 – 2:35 | Evidence & Formative Testing
- Open **Evidence**: show the **PDF Visual Accessibility Triage** (counts untagged figures and math-pattern anomalies per page — *explicitly framed as heuristic triage, not a screen-reader score*) and the **Prototype Evaluation Runner** (share any real pilot feedback/numbers honestly, or state the planned pilot with blind/low-vision learners).

### 2:35 – 3:00 | Offline Saved Packs & Focused Next Steps
- Click **Save chapter offline** (`~23 KB` in IndexedDB), clearly separating **offline saved-pack navigation** from **online AI compilation/cloud TTS**, and close with the next step: usability pilot with blind/low-vision learners and accessibility educators.
