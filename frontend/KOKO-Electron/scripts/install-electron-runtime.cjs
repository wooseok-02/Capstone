'use strict';
// Compile TS under .electron-build/, then copy only JS runtime outputs to the
// historical Electron paths. No src/*.js is maintained or committed.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, '.electron-build');
const files = ['main.js', 'preload.js', ...fs.readdirSync(path.join(root, 'lib')).filter(name => name.endsWith('.ts')).map(name => 'lib/' + name.replace(/\.ts$/, '.js'))];
for (const rel of files) {
  const src = path.join(out, rel);
  if (!fs.existsSync(src)) throw new Error(`TypeScript output missing: ${rel}`);
  const dest = path.join(root, rel);
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.copyFileSync(src, dest);
}
console.log(`[KOKO] TypeScript Electron runtime compiled: ${files.length} JavaScript outputs (generated; untracked).`);
