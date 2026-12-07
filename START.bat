@echo off
setlocal EnableExtensions EnableDelayedExpansion

title Gym Manager Launcher
cd /d "%~dp0"

set "APP_DIR=%~dp0gym_manager"
if not exist "%APP_DIR%\server.py" (
    echo [ERROR] Could not find "%APP_DIR%\server.py".
    echo Make sure START.bat is in the repository root folder.
    pause
    exit /b 1
)

cd /d "%APP_DIR%"

:: 1. Check Python 3.10+ installation
set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>&1
if %errorlevel%==0 (
    set "PY_CMD=python"
) else (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>&1
    if !errorlevel!==0 (
        set "PY_CMD=py -3"
    )
)

if "%PY_CMD%"=="" (
    echo [ERROR] Python 3.10 or newer is not installed or not on PATH.
    echo.
    echo Please install Python from: https://www.python.org/downloads/
    echo IMPORTANT: Check "Add Python to PATH" during installation.
    echo.
    pause
    exit /b 1
)

:: 2. Create virtual environment if missing
if not exist "venv\Scripts\python.exe" (
    echo [1/4] Creating virtual environment...
    %PY_CMD% -m venv "venv"
    if !errorlevel! neq 0 (
        echo [ERROR] Failed to create virtual environment in "%APP_DIR%\venv".
        pause
        exit /b 1
    )
)

set "VENV_PY=%APP_DIR%\venv\Scripts\python.exe"

:: 3. Install dependencies only when needed
set "NEED_INSTALL=0"
if not exist "venv\.deps_installed" set "NEED_INSTALL=1"
"%VENV_PY%" -c "import dotenv, requests, apscheduler" >nul 2>&1
if %errorlevel% neq 0 set "NEED_INSTALL=1"

if "%NEED_INSTALL%"=="1" (
    echo [2/4] Installing required Python packages...
    "%VENV_PY%" -m pip install --upgrade pip >nul 2>&1
    "%VENV_PY%" -m pip install -r "requirements.txt"
    if !errorlevel! neq 0 (
        echo.
        echo [ERROR] Failed to install dependencies from requirements.txt.
        echo Check your internet connection and try again.
        pause
        exit /b 1
    )
    echo ok> "venv\.deps_installed"
) else (
    echo [2/4] Dependencies already installed.
)

:: 4. Check for .env configuration
if exist ".env" goto env_ok
echo.
echo ====================================================================
echo   CONFIGURATION REQUIRED: .env file is missing
echo ====================================================================
echo.
echo Before starting Gym Manager, please set up your configuration:
echo   1. Open the "gym_manager" folder:
echo      "%APP_DIR%"
echo   2. Copy ".env.example" and rename the copy to ".env"
echo   3. Open ".env" in Notepad and fill in:
echo      - OWNER_PASSWORD and EMPLOYEE_PASSWORD ^(minimum 8 characters^)
echo      - BOT_TOKEN and CHAT_ID ^(optional, for Telegram reminders^)
echo   4. Save ".env" and double-click START.bat again.
echo.
pause
exit /b 1

:env_ok

:: 5. Read API_HOST and API_PORT from .env (default 127.0.0.1:8000)
set "API_HOST=127.0.0.1"
set "API_PORT=8000"
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    set "KEY=%%~A"
    set "VAL=%%~B"
    if /i "!KEY!"=="API_HOST" if not "!VAL!"=="" set "API_HOST=!VAL!"
    if /i "!KEY!"=="API_PORT" if not "!VAL!"=="" set "API_PORT=!VAL!"
)
for /f "tokens=1 delims=# " %%A in ("%API_HOST%") do set "API_HOST=%%A"
for /f "tokens=1 delims=# " %%A in ("%API_PORT%") do set "API_PORT=%%A"
if "%API_HOST%"=="0.0.0.0" set "API_HOST=127.0.0.1"

set "APP_URL=http://%API_HOST%:%API_PORT%"

:: 6. Avoid duplicate server instance / duplicate Chrome tabs if already running
"%VENV_PY%" -c "import socket, sys; s=socket.socket(); s.settimeout(0.5); rc=s.connect_ex(('%API_HOST%', int('%API_PORT%'))); s.close(); sys.exit(0 if rc==0 else 1)" >nul 2>&1
if %errorlevel%==0 (
    echo [INFO] Gym Manager is already running at %APP_URL%
    echo        Use your existing browser tab, or close the running server window first.
    echo.
    pause
    exit /b 0
)

:: 7. Wait for server readiness in background and open Chrome once
echo [3/4] Starting Gym Manager server...
start "" /b powershell -NoProfile -WindowStyle Hidden -Command ^
  "$url = '%APP_URL%';" ^
  "for ($i = 0; $i -lt 60; $i++) {" ^
  "  try {" ^
  "    $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2;" ^
  "    if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500) { break }" ^
  "  } catch {}" ^
  "  Start-Sleep -Milliseconds 500;" ^
  "}" ^
  "$chrome = @(" ^
  "  \"$env:ProgramFiles\Google\Chrome\Application\chrome.exe\"," ^
  "  \"${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe\"," ^
  "  \"$env:LocalAppData\Google\Chrome\Application\chrome.exe\"" ^
  ") | Where-Object { Test-Path $_ } | Select-Object -First 1;" ^
  "if ($chrome) { Start-Process $chrome $url } else { Start-Process $url }"

echo [4/4] Launching server at %APP_URL% (keep this window open while using the app)...
echo       Press Ctrl+C to stop the server.
echo.

"%VENV_PY%" "server.py"
set "EXIT_CODE=%errorlevel%"

if %EXIT_CODE% neq 0 (
    echo.
    echo [ERROR] Gym Manager exited with error code %EXIT_CODE%.
    pause
    exit /b %EXIT_CODE%
)

echo.
echo Gym Manager stopped.
pause
exit /b 0
