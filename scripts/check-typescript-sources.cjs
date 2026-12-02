'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root=path.resolve(__dirname,'..');
const sources=['main.ts','preload.ts',...fs.readdirSync(path.join(root,'lib')).map(name=>'lib/'+name).filter(n=>n.endsWith('.ts'))];
for(const source of sources){
  const value=fs.readFileSync(path.join(root,source),'utf8');
  if(/@ts-nocheck/.test(value))throw new Error(`Type checking disabled in ${source}`);
}
if(fs.existsSync(path.join(root,'renderer','pet.js'))||fs.existsSync(path.join(root,'renderer','pet.html')))
  throw new Error('Legacy JavaScript pet renderer is not permitted.');
console.log(`[KOKO] TS source check: ${sources.length} Electron/Main/Preload/lib modules; React in src/`);
