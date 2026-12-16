@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem One-click launcher for Corridor 2005.
rem Runs node directly: npm.ps1 is blocked by PowerShell execution policy on this machine.
if not defined PORT set "PORT=8787"
set "NODE_BIN="

for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE_BIN set "NODE_BIN=%%i"
if not defined NODE_BIN if exist "%USERPROFILE%\.workbuddy\binaries\node\versions\22.23.4-6\node.exe" set "NODE_BIN=%USERPROFILE%\.workbuddy\binaries\node\versions\22.23.4-6\node.exe"
if not defined NODE_BIN (
  echo [ERROR] Node.js was not found. Install Node.js and retry.
  exit /b 1
)

netstat -ano -p tcp | findstr /c:"LISTENING" | findstr /c:":%PORT% " >nul 2>&1
if %errorlevel%==0 (
  echo [INFO] Service is already running on port %PORT%. Opening browser...
  if not "%CORRIDOR_NO_BROWSER%"=="1" start "" "http://localhost:%PORT%/"
  exit /b 0
)

echo [INFO] Starting Corridor 2005: http://localhost:%PORT%/
start "Corridor 2005" /min "%NODE_BIN%" 07-server/server.js
if "%CORRIDOR_NO_BROWSER%"=="1" (
  echo [INFO] Browser launch skipped ^(CORRIDOR_NO_BROWSER=1^).
  exit /b 0
)
timeout /t 2 /nobreak >nul
start "" "http://localhost:%PORT%/"
echo [INFO] Started. Close the "Corridor 2005" window to stop the server.
endlocal
