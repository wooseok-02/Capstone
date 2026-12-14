cd ~/Capstone-Mac

git pull --ff-only

cd frontend/KOKO-Electron

nvm use 22
npm ci
npm run dist:mac