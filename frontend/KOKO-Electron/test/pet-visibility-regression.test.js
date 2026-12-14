'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root,file),'utf8');

test('React mount has a full-sized root so the absolutely positioned pet is visible', () => {
  const html = read('renderer/pet-react.html');
  const css = read('renderer/pet.css');
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(css, /#root\s*\{[^}]*\bheight\s*:\s*100%\s*;/s,
    'React #root needs explicit height:100% to keep #pet inside the window');
  assert.match(css, /#pet-surface\s*\{[^}]*\bheight\s*:\s*100%\s*;/s);
});

test('Pet artwork is bundled and has a working asset fallback if generated asset fails', () => {
  const code = read('src/Pet.tsx');
  const image = path.join(root, 'assets/koko-pet.png');
  assert.ok(fs.statSync(image).size > 1000);
  assert.match(code, /import petImage from '\.\.\/assets\/koko-pet\.png'/);
  assert.match(code, /\.\.\/\.\.\/assets\/koko-pet\.png/);
  assert.match(code, /onError=/);
});

test('Electron uses React-only pet and fails visibly rather than loading legacy JavaScript renderer', () => {
  const code = read('main.ts');
  assert.match(code, /react-dist', 'pet-react\.html'/);
  assert.match(code, /existsSync\(reactPetHtml\)/);
  assert.match(code, /React 펫 빌드가 없습니다/);
  assert.match(code, /React 펫 렌더링에 실패/);
  assert.doesNotMatch(code, /legacyPetHtml|renderer', 'pet\.html'/);
  assert.ok(!fs.existsSync(path.join(root, 'renderer/pet.js')));
  assert.ok(!fs.existsSync(path.join(root, 'renderer/pet.html')));
});

test('pet renderer reports visible image and Electron restores a usable fallback on React failure', () => {
  const pet = read('src/Pet.tsx');
  const bridge = read('preload.ts');
  const types = read('src/types.ts');
  const main = read('main.ts');
  assert.match(pet, /petRenderReady/);
  assert.match(pet, /naturalWidth\s*>\s*0/);
  assert.match(bridge, /koko:pet-render-ready/);
  assert.match(types, /petRenderReady\(\): void/);
  assert.match(main, /petReactWatchdog = setTimeout/);
  assert.match(main, /event\.sender === petWindow\.webContents/);
});
