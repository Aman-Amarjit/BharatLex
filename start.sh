#!/bin/bash

# Terminate all child processes on exit (Ctrl+C)
trap 'kill 0' EXIT

echo "========================================="
echo "           Starting BharatLex            "
echo "========================================="

# Start backend
echo "Starting Backend Uvicorn Server..."
cd backend
source venv/bin/activate
python3 -m uvicorn main:app --host 127.0.0.1 --port 8000 &

# Start frontend
echo "Starting Frontend Vite Server..."
cd ../frontend
npm run dev &

echo "========================================="
echo "BharatLex is loading!"
echo "Backend: http://127.0.0.1:8000"
echo "Frontend: http://localhost:5173"
echo "Press Ctrl+C to terminate both servers."
echo "========================================="

# Keep script alive
wait
