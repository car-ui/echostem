# EchoSTEM — Master Requirements & System Architecture Plan

> **Hackathon:** AnitaB.org India — GHCI 27 Hackathon (*Human-Centered AI: Solving for Scale, Solving for All*)  
> **Track:** Problem Statement 2 — *Accessible Learning* (Medium–Hard)  
> **Workspace Root:** `D:\EchoSTEM`  
> **Round 2 Build Window:** December 17, 2026 – January 3, 2027 (Submission Window: Jan 1–3, 2027)  
> **Deliverables Required:** Working Prototype + GitHub Repository, 3–5 min Demo Video (`.mp4`, <= 100 MB), Technical Presentation (PPT)

---

## 1. Executive Product Vision & Success Criteria

**EchoSTEM** eliminates the #1 barrier pushing blind and low-vision Class 9–12 students in India out of STEM: **inaccessible visual diagrams and mathematical equations in NCERT and DIKSHA digital textbooks**.

Instead of passive, working-memory-destroying alt-text dumps, EchoSTEM compiles static textbook pages into **machine-verified, interactive Spatial-Audio Semantic Graphs, Pitch-Sonified 2D Plots, and Navigable MathML/AST Equation Trees**, paired with a **node-aware Hindi/English Socratic Voice Tutor** that works offline on any browser or budget Android phone using standard stereo earphones.

---

## 2. Host Environment & Technology Stack

- **Python:** `3.11.9` (`FastAPI`, `Uvicorn`, `Pydantic v2`, `google-genai`, `openai`, `PyMuPDF`, `Pillow`, `SymPy`, `NetworkX`, `edge-tts`, `pytest`)
- **Node.js:** `v25.3.0` (`React 19`, `TypeScript`, `Vite`, `Tailwind CSS v4`, `idb`, `lucide-react`, `recharts`)
- **Audio / Accessibility:** Native Web Audio API (`StereoPannerNode`, `OscillatorNode`, `GainNode`), Web Speech API (`hi-IN` / `en-IN`), WCAG 2.2 AA keyboard-first navigation, Screen Curtain Mode (`Ctrl + B`), Service Worker + IndexedDB offline packs.

---

## 3. Core Modules

1. **Multimodal Visual-to-Semantic-Graph Compiler (`backend/app/services/compiler_service.py`):** Compiles NCERT PDF pages or photos into unified `DiagramGraph`, `PlotSeries`, and `EquationTree` JSON schemas with pluggable Gemini 2.5 Flash / OpenAI / OpenRouter support and automatic self-repair retry on validation error.
2. **Deterministic Verification Gate (`backend/app/services/validator_service.py`):** Pydantic v2 schema validation + NetworkX connectivity/edge checks + SymPy equation AST verification + low-confidence (`< 0.80`) teacher-review flagging.
3. **Raw PDF Screen-Reader Access Auditor (`backend/app/services/pdf_auditor.py`):** Audits real NCERT PDF chapters via `PyMuPDF`, comparing raw untagged images/broken math (`Before: ~0%`) against compiled EchoSTEM interactive coverage (`After: 90%+`).
4. **Context-Locked Bilingual Socratic Tutor (`backend/app/services/tutor_service.py`):** Node-aware Hindi & Indian English voice tutor grounded strictly in the verified graph topology.
5. **Neural Bilingual TTS (`backend/app/services/tts_service.py`):** `edge-tts` (`hi-IN-SwaraNeural`, `en-IN-NeerjaNeural`) with disk & IndexedDB caching + browser Web Speech offline fallback.
6. **Spatial-Audio DSP & WCAG 2.2 AA Explorers (`frontend/src/audio/`, `frontend/src/components/`):** Stereo-panned graph explorer, logarithmic pitch-sonified 2D plot explorer, hierarchical equation AST explorer, Blindfold/Curtain Mode (`Ctrl+B`), Live Compiler & Teacher Verify Studio, and Controlled Before-vs-After Comprehension Benchmark Lab with CSV/JSON export.

---

## 4. Phased Build Plan

- **Phase 1:** Scaffold `D:\EchoSTEM` (`backend`, `frontend`, Git init, venv, npm deps, Pydantic schemas, 3 Golden NCERT Class 10 Chapters: *Electricity*, *Life Processes*, *Quadratic Equations* in Hindi + English).
- **Phase 2:** Implement Backend AI Compiler, NetworkX/SymPy Verification Gate, PyMuPDF Access Auditor, Bilingual Socratic Tutor, Neural TTS Router, and `pytest` suite.
- **Phase 3:** Implement Web Audio Spatial DSP Engine, `DiagramExplorer`, `PlotExplorer`, `EquationExplorer`, Screen Curtain Mode, Push-to-Talk Bilingual Tutor, and IndexedDB offline caching.
- **Phase 4:** Implement Live Compiler & Teacher Verification Studio + Automated PDF Access Audit & Before-vs-After Comprehension Benchmark Lab with charts & CSV/JSON export.
- **Phase 5:** Accessibility hardening (WCAG 2.2 AA), offline PWA verification, end-to-end polish, `README.md`, `DEMO_SCRIPT_3MIN.md`, and `PPT_OUTLINE.md`.
