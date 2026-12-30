<div align="center">

# EchoSTEM

**Turn selected Indian STEM diagrams, graphs, and equations into structured, navigable audio experiences.**

Built for **AnitaB.org India — GHCI 27 Hackathon** · *Problem Statement 2: Accessible Learning*

[![CI](https://github.com/car-ui/echostem/actions/workflows/ci.yml/badge.svg)](https://github.com/car-ui/echostem/actions/workflows/ci.yml)
![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Bilingual](https://img.shields.io/badge/Language-English%20%7C%20%E0%A4%B9%E0%A4%BF%E0%A4%82%E0%A4%A6%E0%A5%80-1d4ed8)

[Overview](#overview) · [Architecture](#architecture) · [Core Modalities](#core-modalities) · [Quick Start](#quick-start) · [Keyboard Controls](#keyboard-controls) · [Validation & Limits](#validation-privacy--known-limitations)

</div>

---

## Overview

When assistive technology encounters a circuit diagram, coordinate plot, or multi-step equation in an Indian digital textbook (NCERT/DIKSHA), screen readers often expose only `"Image"` or flattened, ambiguous math text. Flat alt-text paragraphs can describe *what* is pictured, but they make it hard to trace connections, hear a curve cross zero, or step inside a fraction.

**EchoSTEM** replaces passive descriptions with **structured, keyboard-first, bilingual (English & Hindi) exploration** — running in any modern browser with standard earphones and zero specialized hardware.

| Dimension | Standard Screen Reader on Untagged PDF | EchoSTEM |
| :--- | :--- | :--- |
| **Diagrams (Circuits, Biology)** | Announces `"Image"` or flat paragraph | Node-edge scene graph with **stereo/mono cues**, verbal `top/middle/bottom + left/center/right` position, and typed incoming/outgoing branches |
| **2D Plots (V–I, Parabolas)** | Static image, curve shape hidden | **Logarithmic pitch sonification** (`220–880 Hz`), Desmos-inspired soft **hush noise when `y < 0`**, landmark chimes, and **Unicode Braille curve strip** |
| **Equations** | Flat string (boundaries lost) | **Native `<math>` MathML** + drillable AST tree (`numerator` → `sqrt` → `discriminant`) |
| **Doubt Resolution** | None built in | Node-focused **English / Hindi Socratic tutor** with editable voice transcripts and adjustable speech rate (`0.8×–1.5×`) |
| **Uncertainty & Errors** | Silent | Low-confidence labels trigger audible cautions and **inline educator edit + confirmation** |

---

## Screenshots

| Overview (Playable Stereo Hero) | Diagram Explorer (NCERT Fig 11.7) |
| :---: | :---: |
| ![EchoSTEM Overview landing page showing editorial typography and playable parallel circuit preview](docs/screenshots/01-overview.png) | ![EchoSTEM Diagram Explorer showing parallel circuit nodes, stereo panning bar, and connected branches](docs/screenshots/02-circuit-explorer.png) |

| 2D Plot + Sonification + Braille Strip | Native MathML + Equation AST |
| :---: | :---: |
| ![EchoSTEM Plot Explorer showing parabola y = x squared minus 3x minus 4 with axis ticks, landmark chips, and Unicode Braille curve strip](docs/screenshots/03-parabola-braille.png) | ![EchoSTEM Equation Explorer showing native MathML Quadratic Formula and interactive expression tree](docs/screenshots/04-equation-mathml.png) |

---

## Evidence

- **Automated tests:** Backend `pytest -v` (`75` tests covering API contracts, auth `403` + placeholder rejection, rate limits `429` including compile `429` propagation, oversized history `422`, AST-safe SymPy security including negative/nested-exponentiation DoS + trig/log/fractional powers, `MISSING_PM_BRANCH`, `CIRCUIT_OPEN_LOOP` & `PLOT_SPARSE_RANGE` checks, unique server IDs + per-session temp store caps + corrupt-file backup, `overlays_writable` health check, stable edge IDs + legacy pack migration + add/reconnect/reverse/delete edge repair + self-loop/duplicate rejection + reverse resets review state + `HTTP 409 Conflict` stale-revision protection on nodes and edges, NetworkX parallel-net reasoning + unresolved-edge exclusion, active `circuit_state` tutor calculations, continuous sign-change plot root interpolation wired into validator, `PATCH /api/packs/{id}/elements/{el_id}` educator review, 30-question EN/HI tutor suite + refusals + live citation grounding + exact Ohm's-law/power/Joule checks + follow-up validation + physics/heart contradiction guards + flow-only `"where from"`/`"to where"` answers + unresolved-edge disclosure + hand-written `"simpler words"` mode + named-part lookup, `missed_concepts` length bounds, benchmark impossible-count rejection, `teacher_verified` protection on plots/equations, CSV export columns, PDF text-only triage honesty, huge-page PDF clamping, compiler `"none"` abstention, overlay persistence, gold-vs-gold & semantic-conflict & relation-aware eval scoring, and NCERT content checks) + frontend `npx tsc --noEmit && npm run build && npm test` (including `temml` LaTeX → MathML, local offline-ready `speech-rule-engine` Nemeth Braille & EN/HI ClearSpeak, `precache-manifest.json` excluding lazy `sre-*.js`, and 6 smoke tests).
- **Compiler evaluation harness (honest full metrics, 3× repeats + abstention):** Reproducible scorer (`scorer_version: 2.3`) in [eval/run.py](eval/run.py) ([methodology](eval/README.md) · [figure fetch script](eval/fetch_figures.py) · [auto-generated results](eval/RESULTS.md) · [raw predictions JSON](eval/results/eval_20261223T083607Z.json)). Evaluated live (`gemini:gemini-2.5-flash` with `gemini-3.5-flash-lite` fallback on transient spikes) across **21 audited NCERT cases × 3 repeats = 63 runs** on the fixed, visually verified crops:

  | Modality | Runs | Mean Latency | Mean (Min–Max Range) — All Metrics Reported |
  | :--- | ---: | ---: | :--- |
  | **Diagrams** | 33 | 10.108s | Node R **`0.97 (0.667–1.0)`**, Node P **`0.849 (0.5–1.0)`**, Role Acc **`0.902 (0.25–1.0)`**, Strict Edge F1 `0.035 (0.0–0.5)`, Matched Undirected Edge F1 **`0.676 (0.0–1.0)`**, **Directed Typed Edge F1 `0.489 (0.0–1.0)`**, Fair Wire Edge F1 `0.666 (0.0–1.0)`, **Relation-Aware Edge F1 `0.474 (0.0–1.0)`**, Det-Gate Flagged **`11/33`** |
  | **2D Plots** | 9 | 8.972s | Valid Plots `9/9`, Landmark R **`0.861 (0.5–1.0)`** (1-to-1), Landmark P `0.394 (0.25–0.5)`, Curve RMSE **`0.019 (0.0–0.095)`**, **NRMSE `0.007 (0.0–0.019)`** |
  | **Equations** | 15 | 6.829s | **SymPy Equivalence `0.867 (0.0–1.0)`** (`13/15`; `eq_4_4` passed `1.0` on repeat 2 and hit transient `503 UNAVAILABLE` on repeats 1 & 3), Tree Node Ratio `0.628 (0.0–1.0)`, Det-Gate Flagged `2/15` |
  | **No-Visual Negatives** | 6 | 4.102s | **Abstention Rate `1.0`** (`6/6` prose pages rejected via `type="none"` without fabrication) |

  > **Positive-crop false abstention rate:** **`0/57` (`0.0%`)** (down from `7/57` / `12.3%` in the Dec 19 clipped-crop run [eval_20261219T141347Z.json](eval/results/eval_20261219T141347Z.json)). **Hindi & unseen pilot ([eval/PILOT_HINDI_UNSEEN.md](eval/PILOT_HINDI_UNSEEN.md)):** with zero prompt changes on 4 fresh 2026–27 NCERT pages, Hindi `चित्र 11.1` scored `1.0` node/typed-edge F1, Hindi `चित्र 11.7` scored `0.889` node R / `0.667` typed-edge F1, unseen `Fig 10.1` (*Human eye*) scored `1.0` node P/R (`9/9` labels), and harder prose-only `Activity 10.1` abstained (`1/1`). **Plain alt-text baseline ([eval/baseline_comparison.md](eval/baseline_comparison.md)):** across the same `11` diagrams, ordinary VLM alt-text achieved **`0.889` mean label recall** (vs. EchoSTEM's **`0.97`** structured node recall) with no navigable nodes, typed/directed edges, stereo positions, or educator review flags. `Directed Typed Edge F1 (0.489)` and `Strict Edge F1 (0.035)` show relationship direction/typing is still imperfect, and VLM bounding-box localization was dropped from the UI, so educator review remains mandatory.
- **Usability & assistive technology:** Tested on Class 10 NCERT content only. See [docs/USABILITY_LOG.md](docs/USABILITY_LOG.md) for the anonymized `n = 1` qualitative session (26 Dec 2026, Windows Narrator + Self-voicing). Multi-participant trials, NVDA + MathCAT logs, and Android TalkBack logs remain pending — no statistical learning-gain percentages are claimed.

  | Issue observed ([docs/USABILITY_LOG.md](docs/USABILITY_LOG.md)) | What we changed |
  | :--- | :--- |
  | Quiz **Read question** read the question and all options continuously with no clear boundary between them. | Added visible and spoken **`A–D`** option labels, pauses between the question, `"Options."`, and each choice, and a **`Stop`** button (`4d5f238`). |
  | Spoken equations dropped `+`/`−` signs or read `x²` awkwardly (and the same gap appeared under Windows Narrator). | Added `normalizeMathForSpeech()` across Self-voicing, the global `aria-live` region, and quiz ARIA labels (`b7e330b`, `da8c879`). |
  | Diagram arrow steps read full descriptions and every edge on each step (too verbose with a screen reader). | Switched to concise stepping announcements (`label + value + position`); full details read on `R` / **Details** (`a07be2a`). |

---

## Core Modalities

### 1. Diagram Scene Graphs
Walk node by node through electrical circuits and biology pathways using arrow keys. Each edge carries a **semantic type** (`current_flow`, `measures_across`, `anatomical_flow`, `structural_boundary`) so a voltmeter connected *across* a parallel network is never narrated as a series current-flow step.

### 2. Pitch-Sonified 2D Plots + Braille Strip
- **Pitch:** Logarithmic frequency scaling (`220 Hz` → `880 Hz`, two clean octaves) maps `y`-values directly to tone height.
- **Negative `y` Texture:** Soft band-passed noise signals the exact moment a curve dips below the x-axis (`y < 0`).
- **Landmarks:** Double chimes mark roots (`y = 0`); harmonic bells mark turning points (vertices).
- **Tactile Braille Preview:** A live **Unicode Braille preview** (`U+2800–U+28FF`) mirrors the curve shape (hardware Braille display verification pending).
- **Calibration:** One-click **`Test L · C · R`** stereo check inside *Display & Audio*, plus a **Mono** toggle for single-ear listening or mono earphones.

### 3. Hierarchical Equation Trees & Native MathML
Rendered with native semantic **`<math display="block">` MathML** for screen readers (such as NVDA/MathCAT and VoiceOver; Android TalkBack verification pending device testing), an interactive AST tree you can drill into (`↑` parent, `↓` child, `←/→` sibling terms), and **lazy-loaded [`speech-rule-engine`](https://github.com/speech-rule-engine/speech-rule-engine)** auto-generation of **Nemeth Braille** (with copy button; hardware Braille display check pending) plus **English / Hindi ClearSpeak** speech synced directly to the rendered MathML.

### 4. Bundled NCERT Class 10 Chapters (English & Hindi)
Ready to explore immediately with zero API key or network:
- **Physics — Chapter 11 (Electricity):** Resistors in Parallel (Fig 11.7 with Example 11.8 values: 12 V, 5 Ω, 10 Ω, 30 Ω), Ohm's Law V–I Graph (Fig 11.3, R ≈ 2.8 Ω), Equivalent Resistance Equation (Eq 11.18)
- **Biology — Chapter 5 (Life Processes):** Human Heart Double Circulation (Fig 5.10–5.11), Nephron Structure — all 7 labeled parts (Fig 5.14)
- **Mathematics — Chapter 4 (Quadratic Equations):** Parabola `y = x² − 3x − 4` with roots & vertex, Quadratic Formula (both `±` root branches encoded symbolically)

---

## Architecture

```mermaid
flowchart LR
    U["Learner / Educator<br/>(Keyboard · Earphones · Voice)"] --> FE["React 19 + TS PWA<br/>(Newsreader / Inter / Hindi)"]
    FE --> DSP["Web Audio DSP<br/>(Stereo/Mono · Pitch · Hush · Braille)"]
    FE --> IDB["IndexedDB Cache<br/>(Saved Offline Chapters)"]

    FE -->|"/api/*"| API["FastAPI Gateway<br/>(X-Request-ID · Streaming Caps)"]
    API --> ING["PyMuPDF & Pillow<br/>(Magic Bytes · Pixel Limits)"]
    ING --> VLM["Multimodal Compiler<br/>(Gemini / OpenAI / OpenRouter)"]
    VLM --> VAL["Structural Validation Gate<br/>(Pydantic · NetworkX · SymPy AST)"]
    VAL --> STORE["Atomic Pack Store<br/>(Provenance · Educator Review)"]
    API --> TUTOR["Node-Focused Tutor<br/>(Canonical Server Lookup)"]
    API --> TTS["Neural Bilingual TTS<br/>(edge-tts · Atomic Disk Cache)"]
```

### API Surface
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, version, active provider, loaded pack count, storage health |
| `GET` | `/api/packs` | List bundled & saved chapter packs (deep-copied reads) |
| `POST` | `/api/packs/compiled` | Persist a compiled element into the local Custom Compiled Library |
| `PATCH` | `/api/packs/{pack_id}/elements/{el_id}/nodes/{node_id}` | Inline educator label/description edit & verification (preserves original model confidence + `verified_at`) |
| `POST` | `/api/compile` | Stream-capped PDF page or image → structured JSON + `SourceProvenance` + structural checks |
| `POST` | `/api/tutor/ask` | Node-focused bilingual Socratic response (canonical server-side element lookup; HTTP `400` on invalid focus ID) |
| `POST` | `/api/tts` | Neural `en-IN` / `hi-IN` speech with regex-validated rate and atomic disk cache (`200`-clip cap) |
| `POST` | `/api/audit/pdf` | Heuristic PDF visual accessibility triage (`50`-page cap, thread-pool execution) |
| `GET/POST/DELETE` | `/api/audit/benchmarks` | Prototype task-trial logger, weighted aggregates, CSV export (`POST` and `DELETE` guarded by `X-Admin-Token`) |

---

## Research & Open-Source Inspiration

EchoSTEM builds on established accessibility patterns from the open-source community:
- **[`xability/maidr`](https://github.com/xability/maidr)** *(UIUC)* — Multimodal Braille + Text + Sonification plot representation.
- **Desmos Audio Trace** — Acoustic negative-`y` noise texture ("hush") and curve-sweep pitch intuition.
- **[`julianna-langston/chart2music`](https://github.com/julianna-langston/chart2music)** — Audio-first onboarding and stereo/pitch calibration cues.
- **[`daisy/MathCAT`](https://github.com/daisy/MathCAT)** & **Speech-Rule-Engine** — Native semantic `<math>` MathML presentation for assistive technologies.

---

## Quick Start

```bash
git clone https://github.com/car-ui/echostem.git
cd echostem
```

### 1. Backend (Python 3.11+)
```powershell
# Windows PowerShell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
```bash
# Linux / macOS
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000
```
*(Optional for live compilation & educator writes: copy `.env.example` to `.env` in the repo root, set `GEMINI_API_KEY` / `OPENAI_API_KEY` / `OPENROUTER_API_KEY`, and set `ADMIN_TOKEN` — then enter `ADMIN_TOKEN` under **Display & Audio → Educator token** in the UI to confirm node labels or save compiled diagrams.)*

### 2. Frontend (Node 22 LTS recommended)
```powershell
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** (or run `.\start_dev.ps1` from the repo root on Windows).

### 3. Tests & Type-Checks
```powershell
# Backend (75 automated tests)
cd backend
.\.venv\Scripts\pip install -r requirements-dev.txt
.\.venv\Scripts\pytest.exe -v
# Linux/macOS: pip install -r requirements-dev.txt && pytest -v

# Frontend (strict TypeScript + compile-time Record<Key, string> i18n check + Vite build)
cd ..\frontend
npx tsc --noEmit && npm run build
```

---

## Keyboard Controls

| Shortcut | Action |
| :--- | :--- |
| `←` / `→` | Previous / next diagram node, plot point, or equation term |
| `↑` / `↓` | Follow connection, jump curve landmark (root/vertex), or climb/drill equation tree |
| `[` / `]` | Jump directly to minimum / maximum value on a 2D graph *(MAIDR-inspired)* |
| `Home` / `End` | Jump to first / last diagram part or graph point |
| `O` | Toggle quick-jump list of all diagram parts or graph points |
| `G` | Hear a concise Olli-inspired overview gist of the current diagram |
| `P` | Guided spatial tour, continuous curve pitch sweep, or read full equation |
| `R` | Repeat current node, point, or sub-expression |
| `L` | Toggle language (`English` ↔ `हिंदी`) |
| `Space` | Push-to-talk voice capture (populates editable input before sending) |
| `Ctrl + B` | Toggle **Curtain Mode** (hides visual panel / equation tree for non-visual practice) |
| `Escape` | Close *Display & Audio* popover |

---

## Validation, Privacy & Known Limitations

- **Structural & semantic validation ≠ visual verification:** Pydantic validates JSON shape, `bbox` finiteness, axis bounds, and unique IDs; NetworkX checks connectivity, closed power-source loops (`CIRCUIT_OPEN_LOOP`), and dangling edges; unit sanity checks flag mismatched roles/units; a parallel circuit solver compares stated `Rp` and ammeter current against calculated values; plot validation checks monotonicity, landmark sanity (`root`, `vertex_min`/`vertex_max`), and `equation_hint` residuals (tolerances in `config.py`); AST-whitelisted SymPy (rejecting `bool`, unsafe calls, and `|exponent| > 12`, with a 2 s evaluation timeout, while supporting `sin/cos/tan/log/exp/pi` and fractional powers) confirms symbolic parseability. None of these prove a diagram matches the printed textbook image — items use three honest labels: `AI-generated, not checked`, `Prepared by the team, teacher review pending`, or `Teacher-checked` (only when signed off with timestamp).
- **Offline vs. online capabilities:** *Offline* supports navigating saved chapter packs (cached in IndexedDB via **Save chapter offline**), precached built JS/CSS assets (`precache-manifest.json`), diagram stepping voice clips cached in the browser Cache API **when you click Save chapter offline** (preserved across app cache updates; Overview/Details/Maths fall back to browser speech synthesis), spatial tones, pitch sweeps, and browser speech synthesis fallback. *Online* is required for live multimodal compilation, cloud LLM tutoring, neural `edge-tts` for uncached text, and network-backed browser speech recognition.
- **Heuristic PDF triage:** The PDF triage tool counts embedded/vector figures, `/Alt` tags, and math-pattern anomalies as a diagnostic proxy. It does **not** report a measured screen-reader accessibility percentage.
- **Evaluation status:** The *Prototype Evaluation Runner* collects anonymous timed task trials (`L-xxxx` random codes), supports matched `Set A` / `Set B` question sets and `"I don't know / Skip"` tracking, and persists active trials across Explorer navigation. Structured usability sessions with blind and low-vision learners on NVDA/TalkBack are required before claiming learning gains.
- **Privacy, licenses & scaling:** No student accounts or PII are required (`participant_code` enforces anonymous alphanumeric IDs `^[A-Za-z0-9_-]{2,24}$`). When live compilation or tutoring is enabled, uploaded pages and typed/transcribed questions are sent to the configured LLM provider (Gemini / OpenAI / OpenRouter); browser Web Speech API recognition may also send audio to the browser vendor's speech service. When neural speech (`edge-tts`) is enabled, spoken text is sent to Microsoft Edge's unofficial TTS endpoint (use **Screen reader only** voice mode to disable internal TTS; a commercial/self-hosted TTS backend such as Piper/Azure Speech is recommended for production). Third-party licenses: `temml` (MIT), `SymPy` (BSD), `NetworkX` (BSD), `FastAPI`/`React` (MIT); `eval/fetch_figures.py` downloads public NCERT Class 10 chapters (`ncert.nic.in`) locally for non-commercial evaluation (if NCERT's server omits an intermediate CA on Linux, set `SSL_CERT_FILE`). Persistence uses atomic local JSON files (`packs`, `overlays`, `benchmarks`, `_temp_elements.json`) for single-server prototype execution; multi-school deployment would migrate storage to PostgreSQL/Redis.
- **Tools, models & data rights:**

  | Component | Tool / Source | License / Usage Note |
  | :--- | :--- | :--- |
  | Vision & Tutor AI | Gemini (`gemini-2.5-flash` / `gemini-3.5-flash-lite`), optional OpenAI / OpenRouter | API terms; never committed keys |
  | Neural Speech (TTS) | `edge-tts` (`en-IN` / `hi-IN`) + Cache API offline storage | Unofficial endpoint — switch to Piper / Azure Speech for production |
  | Math & Braille | `temml`, `speech-rule-engine` (lazy-loaded Nemeth + ClearSpeak) | MIT / Apache-2.0 |
  | Backend / Frontend | FastAPI, PyMuPDF, NetworkX, SymPy, React 19, Vite, Lucide | MIT / BSD / AGPL (PyMuPDF — check before commercial SaaS) |
  | Textbook Reference | NCERT Class 10 Science & Maths (`ncert.nic.in`) | Not republished in Git; fetched locally via `eval/fetch_figures.py` |

- **Tested environment:** Windows 11, Python 3.11.9, Node v25.3.0, Chromium/Edge desktop (`1280×800`) and mobile viewport (`420×800`).

---

<div align="center">
<sub>EchoSTEM · Built for the AnitaB.org India GHCI 27 Hackathon · <a href="LICENSE">MIT License</a></sub>
</div>
