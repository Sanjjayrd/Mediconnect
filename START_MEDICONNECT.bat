@echo off
title MediConnect - Launching...
color 0A

echo.
echo  =====================================================
echo   __  __          _ _ _____                            _   
echo  ^|  \/  ^|        ^| ^(_)  __ \                          ^| ^|  
echo  ^| \  / ^| ___  __^| ^|_^| ^|  ^| ^| ___  _ __  _ __   ___  ^| ^|_ 
echo  ^| ^|\/^| ^|/ _ \/ _` ^| ^| ^|  ^| ^|/ _ \^| '_ \^| '_ \ / _ \ ^| __^|
echo  ^| ^|  ^| ^|  __/ (_^| ^| ^| ^|__^| ^| (_) ^| ^| ^| ^| ^| ^| ^|  __/ ^| ^|_ 
echo  ^|_^|  ^|_^|\___^|\__,_^|_^|_____/ \___/^|_^| ^|_^|_^| ^|_^|\___^|  \__^|
echo.
echo  =====================================================
echo          Healthcare Management Platform v2.0
echo  =====================================================
echo.

:: ── Check Node.js is installed ─────────────────────────────────────
where node >nul 2>&1
if %errorlevel% neq 0 (
    color 0C
    echo  [ERROR] Node.js is NOT installed!
    echo.
    echo  Please download and install Node.js from:
    echo  https://nodejs.org
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo  [OK] Node.js %NODE_VER% detected
echo.

:: ── Set Paths ───────────────────────────────────────────────────────
set "SCRIPT_DIR=%~dp0"
set "BACKEND_DIR=%SCRIPT_DIR%backend"
set "FRONTEND_DIR=%SCRIPT_DIR%frontend"

:: ── Install backend dependencies if needed ──────────────────────────
echo  [1/4] Checking Backend dependencies...
if not exist "%BACKEND_DIR%\node_modules" (
    echo        Installing backend packages (first-time setup)...
    cd /d "%BACKEND_DIR%"
    call npm install --silent
    echo        Backend packages installed!
) else (
    echo        Backend packages already installed. Skipping.
)

:: ── Install frontend dependencies if needed ─────────────────────────
echo  [2/4] Checking Frontend dependencies...
if not exist "%FRONTEND_DIR%\node_modules" (
    echo        Installing frontend packages (first-time setup)...
    cd /d "%FRONTEND_DIR%"
    call npm install --silent
    echo        Frontend packages installed!
) else (
    echo        Frontend packages already installed. Skipping.
)

:: ── Start Backend Server ────────────────────────────────────────────
echo  [3/4] Starting Backend Server (port 5000)...
cd /d "%BACKEND_DIR%"
start "MediConnect Backend" cmd /k "color 0B && echo. && echo  MediConnect BACKEND - http://localhost:5000 && echo  Press Ctrl+C to stop && echo ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ && node server.js"

:: ── Wait for backend to start ───────────────────────────────────────
echo        Waiting for backend to start...
timeout /t 3 /nobreak >nul

:: ── Start Frontend Dev Server ───────────────────────────────────────
echo  [4/4] Starting Frontend (port 3000)...
cd /d "%FRONTEND_DIR%"
start "MediConnect Frontend" cmd /k "color 0D && echo. && echo  MediConnect FRONTEND - http://localhost:3000 && echo  Press Ctrl+C to stop && echo ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ && npm start"

:: ── Wait for frontend to boot then open browser ─────────────────────
echo.
echo  =====================================================
echo   All servers are starting up...
echo   Opening browser in 10 seconds...
echo  =====================================================
echo.
echo   DEMO CREDENTIALS:
echo   ─────────────────────────────────────────────────
echo   Admin   : admin@mediconnect.com  / admin123
echo   Pharmacy: apollo@pharmacy.com    / pharmacy123
echo   Patient : Register a new account
echo   Doctor  : Register a new account
echo   ─────────────────────────────────────────────────
echo.
echo   Backend  →  http://localhost:5000
echo   Frontend →  http://localhost:3000
echo.

timeout /t 10 /nobreak

:: ── Open browser ────────────────────────────────────────────────────
start "" "http://localhost:3000"

echo.
echo  =====================================================
echo   MediConnect is now RUNNING!
echo   Close the Backend and Frontend windows to STOP.
echo  =====================================================
echo.
pause
