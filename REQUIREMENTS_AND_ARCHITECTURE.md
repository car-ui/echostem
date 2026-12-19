# EchoSTEM — System Architecture (Aligned with Current Implementation)

> This document strictly reflects what is currently implemented in the repository. See [`README.md`](README.md) for quick start, controls, and known limitations.

## 1. High-Level Architecture

- **Frontend (`frontend/`):** React 19 + TypeScript + Vite single-page application using CSS custom properties (`Newsreader`, `Inter`, `Noto Sans Devanagari`, `JetBrains Mono`), native Web Audio API (`StereoPannerNode`, `OscillatorNode`, band-passed noise for `y < 0`), native `<math>` MathML for bundled equations, Unicode Braille curve preview (`U+2800–U+28FF`), IndexedDB (`idb`) offline chapter cache, and a Service Worker app shell.
- **Backend (`backend/`):** FastAPI (single Uvicorn worker) exposing REST endpoints for chapter packs, live PDF/image compilation, node-focused tutoring, neural TTS (`edge-tts` with atomic disk cache), heuristic PDF visual triage, and prototype task-trial logging.

## 2. Core Data Contracts (`backend/app/models/schemas.py`)

Every textbook visual is represented as one of three Pydantic v2 models:
1. **`DiagramGraph`:** Nodes (`x`, `y`, `bbox`, bilingual `label`/`description`, model-reported `confidence`, `needs_review`, `teacher_verified`, `verified_at`) + **typed** edges (`edge_type`: `current_flow`, `electrical_connection`, `measures_across`, `contains`, `anatomical_flow`, `structural_boundary`, `optical_ray`).
2. **`PlotSeries`:** Ordered `(x, y)` coordinate samples, validated axis bounds (`max > min`, finite), landmarks (`root`, `vertex_min`, `vertex_max`, `intercept`, `linear_point`), and optional `equation_hint`.
3. **`EquationTree`:** LaTeX string, `sympy_raw`, recursive bilingual AST (`EquationNode`, bounded depth `<= 12`, nodes `<= 120`, unique IDs), and `EquationValidationReport` (`sympy_parseable`, `visual_grounding_verified: false`).

## 3. Offline vs. Online Boundary

| Capability | Offline (Saved Packs) | Online (Backend + External APIs) |
| :--- | :---: | :---: |
| Navigate saved NCERT chapters & AST trees | Yes | Yes |
| Stereo/Mono earcons, pitch sweeps & negative-`y` hush | Yes | Yes |
| Browser Web Speech API synthesis fallback | Yes (device voices) | Yes |
| Live PDF/image multimodal compilation | No | Yes (requires LLM API key) |
| Generative Hindi/English tutor | No (local node facts only) | Yes (requires LLM API key) |
| Neural `edge-tts` audio synthesis | No (cached clips only) | Yes |

## 4. Storage & Concurrency Note

Chapter packs and benchmark records use atomic temp-file replacement (`os.replace`) protected by an in-process `threading.Lock()`. Run the backend with a **single worker (`--workers 1`)**. Multi-worker production deployment requires migrating storage to SQLite/PostgreSQL and adding role-based authentication for write routes.
