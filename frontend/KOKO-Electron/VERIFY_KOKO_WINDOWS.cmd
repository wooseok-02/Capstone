@echo off
setlocal EnableExtensions
chcp 65001 >nul
set "ROOT=%~dp0"
if not exist "%ROOT%package.json" if exist "%ROOT%KOKO_WORK\package.json" set "ROOT=%ROOT%KOKO_WORK\"
if not exist "%ROOT%package.json" (
  echo [FAILED] Cannot find KOKO_WORK\package.json.
  exit /b 2
)
pushd "%ROOT%" || exit /b 2
if not exist "verification-logs" mkdir "verification-logs"
echo KOKO v0.7.3 - verification from current TypeScript source
echo Working directory: %CD%
echo.
call :run "01-install" "npm install --no-audit --no-fund" || goto :fail
call :run "02-sources" "npm run check:sources" || goto :fail
call :run "03-check" "npm run check" || goto :fail
call :run "04-build" "npm run build" || goto :fail
if not exist "main.js" goto :missing
if not exist "preload.js" goto :missing
if not exist "renderer\react-dist\pet-react.html" goto :missing
if not exist "renderer\react-dist\auth-react.html" goto :missing
if not exist "renderer\react-dist\workspace-react.html" goto :missing
echo.
echo [PASSED] Build/check artifacts generated from current sources.
echo [UNVERIFIED] Actual UI and backend require manual inspection.
choice /C YN /M "Open normal Electron UI demo now"
if errorlevel 2 goto :notice
call npm run demo
if errorlevel 1 goto :fail
:notice
choice /C YN /M "Open notifications Electron UI demo now"
if errorlevel 2 goto :done
call npm run demo:notifications
if errorlevel 1 goto :fail
:done
echo [INFO] Closing an Electron window alone is NOT proof of correct UI behavior.
echo [INFO] Manually verify login/upload/search/sync/settings and notification UI.
echo [INFO] Do not treat mock data as a backend integration result.
popd
endlocal & exit /b 0
:missing
echo [FAILED] Build command returned success but an expected artifact is missing.
goto :fail
:fail
echo [FAILED] Validation or launch failed. Inspect verification-logs\*.log.
popd
endlocal & exit /b 1
:run
echo [%~1] %~2
cmd /d /c "%~2" > "verification-logs\%~1.log" 2>&1
if errorlevel 1 (
  echo [FAILED] %~1 - see verification-logs\%~1.log
  exit /b 1
)
echo [PASSED] %~1
exit /b 0
