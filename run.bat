@echo off
echo Starting Stock Analyzer...

:: Start Backend in a new CMD window
start "Stock Analyzer Backend" cmd /k "cd backend && ..\venv\Scripts\python.exe -m uvicorn main:app --reload --host 0.0.0.0 --port 8000"

:: Start Frontend in a new CMD window
start "Stock Analyzer Frontend" cmd /k "cd frontend && call npm install && npm run dev"

echo Both backend and frontend are starting in separate windows!
echo Backend API will be at: http://localhost:8000
echo Frontend UI will be at:  http://localhost:3000
