@echo off
setlocal EnableExtensions
chcp 65001 >nul
set "ROOT=%~dp0"
if not exist "%ROOT%package.json" if exist "%ROOT%KOKO_WORK\package.json" set "ROOT=%ROOT%KOKO_WORK\"
if not exist "%ROOT%package.json" (
  echo [ERROR] package.json was not found.
  echo Place this file in the KOKO_WORK folder or its parent folder.
  pause
  exit /b 2
)
pushd "%ROOT%"
if not exist "verification-logs" mkdir "verification-logs"
echo.
echo ===============================
echo  KOKO v0.7.3 verification
 echo ===============================
echo Project: %CD%
echo.
echo [1/5] Installing dependencies...
call npm install > "verification-logs\01-install.log" 2>&1
if errorlevel 1 (
  echo [FAILED] npm install. Check verification-logs\01-install.log
  goto failure
)
echo [PASSED] Dependencies installed.
echo [2/6] Strictly checking typed core modules...
call npm run typecheck:core > "verification-logs\02-core-strict.log" 2>&1
if errorlevel 1 (
  echo [FAILED] Strict core module check. Check verification-logs\02-core-strict.log
  goto failure
)
echo [PASSED] Core modules strict TypeScript check.
echo [3/6] Running official TypeScript checks...
call npm run typecheck > "verification-logs\03-typecheck.log" 2>&1
if errorlevel 1 (
  echo [FAILED] npm run typecheck. Check verification-logs\03-typecheck.log
  goto failure
)
echo [PASSED] TypeScript checks.
echo [4/6] Running all automated tests...
call npm test > "verification-logs\04-tests.log" 2>&1
if errorlevel 1 (
  echo [FAILED] npm test. Check verification-logs\04-tests.log
  goto failure
)
echo [PASSED] Automated tests.
echo [5/6] Building Electron + React/Vite...
call npm run build > "verification-logs\05-build.log" 2>&1
if errorlevel 1 (
  echo [FAILED] npm run build. Check verification-logs\05-build.log
  goto failure
)
echo [PASSED] Production build.
echo [6/6] Auditing strict TypeScript for the entire Electron codebase...
call npx --no-install tsc -p tsconfig.electron.json --noEmit --strict --noImplicitAny > "verification-logs\06-electron-strict-audit.log" 2>&1
if errorlevel 1 (
  echo [NOT YET PASSING] Full Electron strict audit requires additional typed refactoring.
  echo Read verification-logs\06-electron-strict-audit.log
) else (
  echo [PASSED] Strict Electron TypeScript audit.
)
echo.
echo Build successful. Would you like to launch the UI demo now?
choice /C YN /M "Launch KOKO demo"
if errorlevel 2 goto done
call npm run demo
if errorlevel 1 (
  echo [FAILED] Electron demo launch. Copy the visible errors to the team.
  goto failure
)
goto done
:failure
echo.
echo A step failed. Keep the verification-logs folder for troubleshooting.
:done
echo.
echo Verification finished. Do not share .env files, tokens or private documents.
popd
pause
endlocal
