# Start EchoSTEM Backend (port 8000) & Frontend (port 5173)
Write-Host "Starting EchoSTEM Backend & Frontend..." -ForegroundColor Cyan

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location D:\EchoSTEM\backend; & D:\EchoSTEM\backend\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location D:\EchoSTEM\frontend; npm run dev"

Write-Host "Backend API:  http://127.0.0.1:8000/docs" -ForegroundColor Green
Write-Host "Frontend App: http://localhost:5173" -ForegroundColor Green
