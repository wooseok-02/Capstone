@echo off
setlocal
cd /d "%~dp0"
echo [KOKO] Installing dependencies...
call npm install || goto :failed
echo [KOKO] Running checks...
call npm run check || goto :failed
echo [KOKO] Building Electron and React...
call npm run build || goto :failed
echo [KOKO] Packaging Windows installer...
call npm run dist:win || goto :failed
echo SUCCESS: Check dist directory.
exit /b 0
:failed
echo FAILED: See the command output above.
exit /b 1
