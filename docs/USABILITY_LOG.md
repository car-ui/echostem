# Assistive-Technology & Usability Log (Qualitative `n = 1` Session)

**Date:** 26 December 2026  
**Environment:** Windows 11 · Chromium desktop · Windows Narrator (`Screen reader only` mode) + EchoSTEM `Self-voicing` mode  
**Participant:** Anonymized `n = 1` informal usability session (blind friend, qualitative feedback; no PII stored)

> **Honesty & Scope Note:** This is a single qualitative feedback session used to identify and fix real usability issues. It is **not** a controlled study and does **not** claim statistically significant learning gains. Formal multi-participant Set A/B testing, NVDA + MathCAT logs, Android TalkBack testing, and physical refreshable Braille display verification remain planned next steps.

## Issues Observed & Fixes Shipped

| Issue Observed | Fix Shipped | Commit |
| :--- | :--- | :--- |
| Quiz **Read question** read the question and all options continuously with no clear boundary between them. | Added visible and spoken **`A–D`** option labels, pauses between the question, `"Options."`, and each choice, `"Selected option ..."` feedback, and a **`Stop`** button that cancels queued speech immediately. | [`4d5f238`](https://github.com/car-ui/echostem/commit/4d5f238) |
| Spoken equations dropped `+`/`−` signs or read `x²` as `"superscript two"` instead of `"squared"`. | Added `normalizeMathForSpeech()` in `speechEngine.ts` to pronounce `x²` as `x squared`, `x³` as `x cubed`, `x^n` as `x to the power of n`, and `+`/`−`/`=`/`±`/`Ω` cleanly in English & Hindi without breaking hyphenated words. | [`b7e330b`](https://github.com/car-ui/echostem/commit/b7e330b) |
| Same equation-reading gap persisted when using **Windows Narrator** (`Screen reader only` mode), which reads raw DOM/`aria-live` text. | Routed the global `aria-live="polite"` status region and quiz `<legend>` / radio `aria-label`s through `normalizeMathForSpeech()`. | [`da8c879`](https://github.com/car-ui/echostem/commit/da8c879) |
| Diagram navigation announcements combined label, position, full description, and every edge on every arrow step (too verbose with a screen reader). | Switched to progressive disclosure: arrow stepping announces concise `label + value + position` (plus caution only if flagged); pressing **`R`** / clicking **Full details (R)** reads the full description and connections. | [`a07be2a`](https://github.com/car-ui/echostem/commit/a07be2a) |

## Live Compilation Spot-Checks (26 December 2026)
- Verified all 3 official 2026–27 NCERT test images in Compiler Studio against the live Gemini backend:
  - `unseen_neg_prism_prose.png` (prose-only `Activity 10.1`) — **correctly abstained** without fabricating a prism diagram.
  - `unseen_fig_10_1_human_eye.png` and `hi_fig_11_7_parallel_resistors.png` — compiled cleanly end to end.
- Confirmed **lazy-loaded `speech-rule-engine`** Nemeth Braille + ClearSpeak on the Quadratic Formula in Chromium with `0` console errors and local `/sre-mathmaps/{en,nemeth}.json` `200 OK` responses.

## Overall Qualitative Feedback & Next Steps
- **Qualitative takeaway:** Participant reported the experience worked well overall after the speech pacing, math pronunciation, and conciseness fixes.
- **Still needed for impact claims:** Multi-learner consented trials using matched Set A/B tasks, NVDA + MathCAT verification log, Android TalkBack verification log, and teacher name/date sign-off on bundled NCERT packs.
