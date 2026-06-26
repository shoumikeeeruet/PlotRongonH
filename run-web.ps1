$ErrorActionPreference = "Stop"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\..\backend'; python -m uvicorn app.main:app --reload --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\..\frontend'; npm run dev"
Write-Host "ControlLab Studio is starting at http://localhost:5173" -ForegroundColor Cyan
