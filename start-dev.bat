@echo off
REM Start both parking backend and frontend
REM This is a Windows batch script for easy development startup

echo.
echo ========================================
echo ParkPal - Smart Parking System
echo ========================================
echo.

echo Starting Parking Backend (Node.js)...
echo.

REM Start backend in a new window
start "Parking Backend" cmd /k "cd /d "%~dp0" && npm run parking-backend"

REM Wait for backend to start
timeout /t 3 /nobreak

echo.
echo ========================================
echo Backend should be running on http://localhost:3001
echo.
echo Starting Frontend (Expo)...
echo ========================================
echo.

REM Start frontend in current window
cd /d "%~dp0"
npm run dev

REM Keep window open on error
pause
