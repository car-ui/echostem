# EchoSTEM — Spatial-Audio & Semantic Graph Navigator for Blind & Low-Vision STEM Learners

> **AnitaB.org India — GHCI 27 Hackathon** | Problem Statement 2: *Accessible Learning*  
> **Target Learner Group:** Blind & low-vision Class 9–12 STEM learners in India  
> **Target Barrier:** Visual STEM diagrams (circuits, biology pathways, 2D plots) and multi-step equations in NCERT/DIKSHA PDFs announced as `"Image"` or garbled text by screen readers.

---

## Key Capabilities

1. **Verified NCERT Class 10 Chapters (English & Hindi):** Pre-compiled, hand-verified chapters (*Electricity*, *Life Processes*, *Quadratic Equations*) ready to explore immediately with zero API key or network.
2. **Multimodal Visual-to-Semantic-Graph Compiler:** Converts uploaded NCERT PDF pages or textbook photos into structured JSON (**Diagram Scene Graphs**, **2D Coordinate Plots**, and **Hierarchical Equation ASTs**) when configured with `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `OPENROUTER_API_KEY` (with automatic Gemini model fallback `gemini-2.5-flash` → `gemini-3.5-flash-lite` and 1-shot schema self-repair). Without a key, arbitrary uploads are explicitly blocked rather than returning canned outputs.
3. **Structural Validation & Educator Review Flags:**
   - **What is checked:** Pydantic v2 JSON schema, NetworkX graph connectivity & dangling-edge pruning, AST-whitelisted SymPy expression parsing, and `< 0.80` extraction confidence flagging.
   - **What is NOT checked automatically:** Semantic accuracy against the printed textbook image (e.g., whether an AI misread `30 Ω` as `80 Ω`) — which is why flagged and verified nodes support **Inline Educator Edit & Confirmation**.
4. **Web Audio Spatial-Audio, Mono Mode & Pitch Sonification:**
   - **Stereo Panning (`StereoPannerNode`)** maps diagram node X-position left-to-right in earphones, paired with verbal position cues (`"on the left"`, `"in the center"`, `"on the right"`).
   - **Mono Toggle:** One-click **Stereo / Mono** switch in the header centers audio for mono earphones or single-ear hearing differences while keeping verbal spatial cues.
   - **Logarithmic Pitch Sonification (`220 Hz – 880 Hz`)** lets learners hear 2D curves rise, chime at roots (`y = 0`), pulse at vertices, and fall.
   - **Blindfold / Screen Curtain Mode (`Ctrl + B`)** hides the visual canvas for non-visual demonstration.
5. **Context-Locked Bilingual Socratic Tutor (`en-IN` / `hi-IN`):** Press `Space` at any focused node or math term to ask voice or typed doubts grounded in the active node's verified graph facts, spoken via `edge-tts` (when online) or browser Web Speech API (offline), with adjustable **Speech Speed (`0.8×–1.5×`)**. Without an LLM key, the tutor falls back to deterministic template replies built from the focused node's verified data.
6. **PDF Visual Accessibility Triage & Prototype Evaluation Runner:** `PyMuPDF` triage counts untagged figures, `/Alt` tags, and math-pattern anomalies per page; the timed runner logs prototype comparison trials to CSV.
7. **Offline-First PWA:** 1-click **Save chapter offline** caches chapter JSON in IndexedDB (`~20–30 KB` per chapter) alongside a Service Worker app shell.

---

## Quick Start (2-Minute Setup)

```bash
git clone https://github.com/car-ui/echostem.git
cd echostem
```

### 1. Backend Setup (Python 3.11+)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
*(Optional for live PDF/photo compilation & generative tutoring: copy `.env.example` to `.env` in the repo root and set `GEMINI_API_KEY=...`.)*

### 2. Frontend Setup (Node 20+)
```powershell
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** (or run `.\start_dev.ps1` from the repo root on Windows).

### 3. Run Automated Tests
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```
*(Tested on Windows 11, Python 3.11.9, Node v25.3.0, Chromium/Edge desktop & 420 px mobile viewport.)*

---

## Keyboard Shortcuts (Explore View)
- `←` / `→` : Step across diagram nodes, plot points, or sibling equation terms
- `↑` / `↓` : Follow circuit/organ flow, jump curve landmarks (roots/vertices), or drill into equation children
- `P` : Play guided spatial tour / continuous 2D curve pitch sweep / full equation
- `R` : Repeat active node/point/term
- `L` : Toggle language (`English` ↔ `हिंदी`)
- `Space` : Push-to-Talk Bilingual Socratic Tutor
- `Ctrl + B` : Toggle Screen Curtain Mode

---

## Known Limitations & Data Privacy
- **Live Compilation Requires an API Key:** Uploaded pages and voice-transcribed questions are sent to the configured LLM provider (`GEMINI_API_KEY` / `OPENAI_API_KEY` / `OPENROUTER_API_KEY`) when online; `edge-tts` calls Microsoft's public TTS endpoint when online and falls back to local browser speech offline. No student accounts or PII are collected.
- **Usability Validation Status:** The Comprehension Lab is a prototype evaluation runner; controlled usability trials with blind and low-vision learners using their own screen readers (NVDA / TalkBack) are required before claiming comprehension gains.
- **Storage:** Chapter packs and benchmark runs are stored as local JSON files for single-user prototype execution, not a multi-user database.
