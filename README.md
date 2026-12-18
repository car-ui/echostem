# EchoSTEM — Spatial-Audio & Semantic Graph Navigator for Blind & Low-Vision STEM Learners

> **AnitaB.org India — GHCI 27 Hackathon** | Problem Statement 2: *Accessible Learning*  
> **One Learner Group:** Blind & low-vision Class 9–12 STEM learners in India  
> **One Real Barrier:** Visual STEM diagrams (circuits, biology pathways, 2D plots) and multi-step equations in NCERT/DIKSHA PDFs read out as `"Image"` or garbled text by screen readers.

---

## Key Capabilities

1. **Multimodal Visual-to-Semantic-Graph Compiler:** Converts static NCERT PDF pages or textbook photos into strictly validated JSON representations — **Node-Edge Scene Graphs**, **2D Coordinate Plot Series**, and **Hierarchical Equation ASTs** — with 1-shot automated self-repair, automatic Gemini model fallback (`gemini-2.5-flash` → `gemini-3.5-flash-lite`), and **Save & open in explorer** persistence.
2. **Deterministic Verification Gate (Zero Silent Hallucination):** Validates topology with **NetworkX**, equations with **SymPy** (behind an AST expression whitelist), schemas with **Pydantic v2**, and flags uncertain labels (`confidence < 0.80`) for **Inline Educator Edit & Verification**.
3. **Web Audio Spatial-Audio & Pitch Sonification:**
   - **Stereo Panning (`StereoPannerNode`)** maps diagram node X-position left-to-right in standard earphones (both earcons and spoken Hindi/English voice pan spatially!).
   - **Logarithmic Pitch Sonification (`220 Hz – 880 Hz`)** lets learners literally *hear* 2D physics/math curves rise, chime at roots (`y = 0`), pulse at vertices, and fall.
   - **Blindfold / Screen Curtain Mode (`Ctrl + B`)** blacks out visuals so sighted judges can experience true non-visual navigation.
4. **Context-Locked Bilingual Socratic Voice Tutor (`en-IN` / `hi-IN`):** Press `Space` at any focused node or math term to ask voice doubts in **Hindi or English**, strictly grounded in the verified graph topology, spoken with natural neural audio (`edge-tts` + Web Speech offline fallback) and adjustable **Speech Speed (`0.8×–1.5×`)**.
5. **Automated PDF Access Audit & Before-vs-After Comprehension Lab:** Audits real NCERT PDFs via `PyMuPDF` and runs timed Control (Static Alt-Text) vs. EchoSTEM comprehension benchmarks with one-click CSV export.
6. **Editorial Overview & Offline-First PWA:** Includes an Overview landing page, 1-click **Save chapter offline** (IndexedDB + Service Worker), and Light / Dark / AAA High-Contrast themes.

---

## Quick Start

### 1. Configure Optional LLM API Key
Copy `.env.example` to `.env` in `D:\EchoSTEM\`:
```bash
copy .env.example .env
```
Add your preferred key (`GEMINI_API_KEY` recommended for Gemini 2.5 Flash, or `OPENAI_API_KEY` / `OPENROUTER_API_KEY`).  
*Even without an API key, EchoSTEM runs immediately in Demo Mode with 3 pre-compiled NCERT Class 10 chapters (*Electricity*, *Life Processes*, *Quadratic Equations*), live upload compilation, and grounded bilingual tutoring.*

### 2. Run Backend & Frontend
Option A — One-command launcher (Windows PowerShell):
```powershell
.\start_dev.ps1
```

Option B — Manual two terminals:
```powershell
# Terminal 1: Backend (http://127.0.0.1:8000)
cd D:\EchoSTEM\backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000

# Terminal 2: Frontend (http://localhost:5173)
cd D:\EchoSTEM\frontend
npm run dev
```

### 3. Run Automated Tests
```powershell
cd D:\EchoSTEM\backend
.\.venv\Scripts\pytest.exe -v
```

---

## WCAG 2.2 AA Keyboard Shortcuts
- `←` / `→` : Step across diagram nodes, plot points, or sibling equation terms
- `↑` / `↓` : Follow circuit/organ flow, jump curve landmarks (roots/vertices), or drill into equation children
- `P` : Play guided spatial tour / continuous 2D curve pitch sweep
- `R` : Repeat active node/point/term
- `L` : Toggle language (`English en-IN` ↔ `हिंदी hi-IN`)
- `Space` : Push-to-Talk Bilingual Socratic Voice Tutor
- `Ctrl + B` : Toggle Blindfold / Screen Curtain Mode
