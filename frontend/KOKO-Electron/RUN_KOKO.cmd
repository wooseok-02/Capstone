@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "src\entry-workspace.tsx" (
  echo [ERROR] React + TypeScript entry not found. Extract the whole archive.
  pause
  exit /b 1
)
if not exist "node_modules\vite\package.json" (
  echo [KOKO] Installing React, TypeScript, Vite, and Electron...
  call npm install
  if errorlevel 1 (pause & exit /b 1)
)
echo [KOKO] Compiling React UI and starting the real server mode...
call npm start
if errorlevel 1 pause
