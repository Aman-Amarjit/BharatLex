@echo off
title BharatLex Launcher

echo =========================================
echo            Starting BharatLex            
echo =========================================

echo Starting Backend Uvicorn Server...
start cmd /k "cd backend && venv\Scripts\activate && python -m uvicorn main:app --host 127.0.0.1 --port 8000"

echo Starting Frontend Vite Server...
start cmd /k "cd frontend && npm run dev"

echo =========================================
echo BharatLex is launching!
echo Backend running on http://127.0.0.1:8000
echo Frontend running on http://localhost:5173
echo =========================================
pause
