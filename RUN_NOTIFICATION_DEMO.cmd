@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "package.json" (
  echo [KOKO] package.json file not found. Place this CMD inside KOKO_WORK.
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo [KOKO] Node.js 22.16 or higher is required. npm was not found.
  pause
  exit /b 1
)
if not exist "node_modules\vite\package.json" (
  echo [KOKO] Installing required dependencies...
  call npm install
  if errorlevel 1 (echo Installation failed. & pause & exit /b 1)
)
echo [KOKO] Opening redesigned notifications demo (sample data, no server)...
call npm run demo:notifications
if errorlevel 1 (echo Demo failed. & pause & exit /b 1)
