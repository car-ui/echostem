# Compiler Evaluation Results

**Status:** Pending live evaluation run on 15–20 real cropped NCERT textbook figures.

No fabricated numbers are listed here. To populate this table with measured results:

1. Place cropped NCERT textbook figures in `eval/figures/` (PNG/JPG/WebP/PDF).
2. Place matching gold JSON files in `eval/gold/`.
3. Configure `GEMINI_API_KEY` or `OPENAI_API_KEY` in `.env` and run:
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe ..\eval\run.py --figures ..\eval\figures --gold ..\eval\gold
   ```
4. Commit the generated `eval/results/*.json` file and update this table with measured **node recall**, **node precision**, **mean bbox IoU**, **edge accuracy**, **flagged share**, **seconds/figure**, and at least **one honest failure example**.
