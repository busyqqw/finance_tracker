@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo [1/4] Checking Python environment...
where python >nul 2>nul
if errorlevel 1 (
    echo ERROR: Python 3.11+ not found in PATH.
    pause
    exit /b 1
)

if not exist "venv\Scripts\python.exe" (
    echo Creating Python virtual environment...
    python -m venv venv
    if errorlevel 1 (
        echo ERROR: Failed to create venv.
        pause
        exit /b 1
    )
    echo Installing Python dependencies...
    venv\Scripts\python.exe -m pip install --upgrade pip
    venv\Scripts\python.exe -m pip install -r backend\requirements.txt
    if errorlevel 1 (
        echo ERROR: Failed to install backend requirements.
        pause
        exit /b 1
    )
)

echo [2/4] Checking Frontend build...
if not exist "frontend\dist\index.html" (
    where npm >nul 2>nul
    if errorlevel 1 (
        echo ERROR: Node.js / npm not found in PATH to build frontend.
        pause
        exit /b 1
    )
    pushd frontend
    if not exist "node_modules" (
        echo Installing npm dependencies...
        call npm install
        if errorlevel 1 (
            popd
            echo ERROR: npm install failed.
            pause
            exit /b 1
        )
    )
    echo Building React frontend...
    call npm run build
    if errorlevel 1 (
        popd
        echo ERROR: npm run build failed.
        pause
        exit /b 1
    )
    popd
)

echo [3/4] Starting FastAPI server on http://127.0.0.1:8000 ...
start "Finance Tracker Backend" /min cmd /c "venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000"

echo Waiting for server readiness...
powershell -NoProfile -Command ^
  "$ok = $false; for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if (-not $ok) { exit 1 }"

if errorlevel 1 (
    echo ERROR: Backend server failed to respond on http://127.0.0.1:8000
    pause
    exit /b 1
)

echo [4/4] Opening Finance Tracker in desktop app mode...
set "BROWSER_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if defined BROWSER_EXE (
    start "" "%BROWSER_EXE%" --app=http://127.0.0.1:8000
) else (
    start "" http://127.0.0.1:8000
)

echo Finance Tracker is running at http://127.0.0.1:8000
endlocal
