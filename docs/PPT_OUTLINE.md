# EchoSTEM — Round 2 Presentation (PPT) Slide-by-Slide Outline

1. **Slide 1 — Title:** *EchoSTEM: Turning Selected NCERT STEM Diagrams, Graphs & Equations into Navigable Audio Experiences* (GHCI 27 — Problem Statement 2: Accessible Learning).
2. **Slide 2 — Target Learner Group & Barrier:** Blind & low-vision Class 9–12 learners in India blocked by untagged diagrams and flat math in digital textbooks (show one concrete NCERT Class 10 example).
3. **Slide 3 — Interaction Model (Three Modalities):** Stereo/Mono-compatible Scene Graphs, Pitch-Sonified 2D Plots (`220–880 Hz`), Hierarchical Equation ASTs + Node-Focused Hindi/English Tutor.
4. **Slide 4 — Architecture & Offline Separation:** React PWA + Web Audio DSP + IndexedDB (`~23 KB` saved packs offline) ↔ FastAPI + PyMuPDF + Gemini (`gemini-2.5-flash` / `3.5-flash-lite` fallback) + `edge-tts` (online compilation/tutoring vs. offline saved-pack navigation).
5. **Slide 5 — Structural Validation & Educator Review (Why Not "Auto-Verified"):** Explain clearly what Pydantic, NetworkX, and AST-whitelisted SymPy check (schema, connectivity, symbolic parseability) vs. what they do **not** check (visual match to source image) — and how uncalibrated uncertainty triggers educator edit & confirmation.
6. **Slide 6 — Heuristic PDF Triage & Prototype Evaluation Protocol:** Present PDF Visual Triage counts honestly and show formative usability / prototype comparison protocol (with sample size & limitations).
7. **Slide 7 — Known Limitations & Responsible AI:** External API dependency for live compilation/cloud TTS, no PII/student accounts, single-user prototype persistence, and planned pilot with blind/low-vision learners using NVDA & TalkBack.
8. **Slide 8 — Focused Next Steps:** Usability pilot with 3–5 blind/low-vision learners, source-crop provenance per node, and expanded NCERT Class 9–12 chapter coverage.
