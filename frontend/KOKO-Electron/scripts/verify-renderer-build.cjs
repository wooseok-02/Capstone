'use strict';
// Validate the actual Vite artifacts that Electron loads from file://.
// This does not replace a GUI test, but catches missing HTML / script / CSS assets.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'renderer', 'react-dist');
const entries = ['pet', 'auth', 'workspace'];
let filesChecked = 0;
for (const entry of entries) {
  const htmlFile = path.join(out, `${entry}-react.html`);
  if (!fs.existsSync(htmlFile)) throw new Error(`[KOKO] Missing compiled ${entry} window: ${htmlFile}`);
  const html = fs.readFileSync(htmlFile, 'utf8');
  if (!/<div\s+id=["']root["']/.test(html)) throw new Error(`[KOKO] No React #root in ${htmlFile}`);
  if (/\bsrc=["'][^"']*\.(?:ts|tsx)["']/.test(html)) throw new Error(`[KOKO] Unbundled TypeScript in ${htmlFile}`);
  const assets = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/g)]
    .map(m => m[1]).filter(s => !/^(data:|https?:|#)/.test(s));
  const js = assets.filter(s => /\.js(?:[?#]|$)/.test(s));
  if (!js.length) throw new Error(`[KOKO] No bundled React JavaScript referenced by ${htmlFile}`);
  for (const asset of assets) {
    const fullPath = path.resolve(path.dirname(htmlFile), decodeURIComponent(asset.split(/[?#]/)[0]));
    if (!fullPath.startsWith(out + path.sep) || !fs.existsSync(fullPath)) {
      throw new Error(`[KOKO] Broken asset in ${entry} window: ${asset}`);
    }
    filesChecked++;
  }
}
console.log(`[KOKO] Vite artifact check passed: ${entries.length} React windows, ${filesChecked} referenced assets.`);
