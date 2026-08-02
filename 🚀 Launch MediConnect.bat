@echo off
title MediConnect Launcher
color 0A

echo.
echo  ============================================
echo    MediConnect v2.0 - Healthcare Platform
echo  ============================================
echo.

:: Check Node.js is installed
node --version >nul 2>&1
if errorlevel 1 (
    color 0C
    echo  [ERROR] Node.js is NOT installed!
    echo  Download from: https://nodejs.org
    echo.
    pause
    exit /b
)

for /f "tokens=*" %%v in ('node --version') do set NODEVER=%%v
echo  Node.js %NODEVER% detected. OK.
echo.

:: Install backend packages if needed
set BACKEND=c:\Users\sanjj\OneDrive\Desktop\mediconnect-v2 (2)\mediconnect-v2\mediconnect\backend
set FRONTEND=c:\Users\sanjj\OneDrive\Desktop\mediconnect-v2 (2)\mediconnect-v2\mediconnect\frontend
set HELPERDIR=c:\Users\sanjj\OneDrive\Desktop\mediconnect-v2 (2)\mediconnect-v2\mediconnect

pushd "%BACKEND%"
if not exist "node_modules\" (
    echo  Installing backend packages ^(first time only^)...
    call npm install
    echo  Backend packages ready!
)
popd

pushd "%FRONTEND%"
if not exist "node_modules\" (
    echo  Installing frontend packages ^(first time only, takes a few mins^)...
    call npm install
    echo  Frontend packages ready!
)
popd

echo.
echo  Starting Backend on port 5000...
start "MediConnect Backend" cmd /k "c:\Users\sanjj\OneDrive\Desktop\mediconnect-v2 (2)\mediconnect-v2\mediconnect\_start_backend.bat"

timeout /t 3 /nobreak >nul

echo  Starting Frontend on port 3000...
start "MediConnect Frontend" cmd /k "c:\Users\sanjj\OneDrive\Desktop\mediconnect-v2 (2)\mediconnect-v2\mediconnect\_start_frontend.bat"

echo.
echo  ============================================
echo   Both servers are starting up...
echo   The browser will open in 15 seconds.
echo  ============================================
echo.
echo   DEMO CREDENTIALS:
echo   Admin    : admin@mediconnect.com  / admin123
echo   Pharmacy : apollo@pharmacy.com   / pharmacy123
echo   Patient  : Register a new account
echo   Doctor   : Register a new account
echo.

timeout /t 15 /nobreak

start "" "http://localhost:3000"

echo.
echo  MediConnect is now RUNNING!
echo  Close the Backend and Frontend windows to stop.
echo.
pause
