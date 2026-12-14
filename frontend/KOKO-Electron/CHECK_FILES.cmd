@echo off
chcp 65001 >nul
cd /d "%~dp0"
for %%F in ("package.json" "main.js" "preload.js" "vite.config.ts" "tsconfig.json" "src\Workspace.tsx" "src\Auth.tsx" "src\Pet.tsx" "renderer\workspace-react.html" "renderer\auth-react.html" "renderer\pet-react.html" "assets\koko-pet.png") do (
  if not exist %%F goto error
)
echo [OK] KOKO React + TypeScript source files found.
echo Run npm install, npm run check, then npm run demo.
pause
exit /b 0
:error
echo [ERROR] A required file is missing. Unzip the full project.
pause
exit /b 1
