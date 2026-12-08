'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { THEME_FILENAME, loadTheme, normalizeTheme, saveTheme } = require('../lib/theme-preferences');

test('KOKO theme defaults to light even with missing/malformed preferences', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'koko-theme-'));
  try {
    assert.equal(loadTheme(dir), 'light');
    fs.writeFileSync(path.join(dir, THEME_FILENAME), '{corrupt');
    assert.equal(loadTheme(dir), 'light');
    assert.equal(normalizeTheme('anything-else'), 'light');
    assert.equal(normalizeTheme('dark'), 'dark');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('theme choice survives repeated application restarts (disk reload)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'koko-theme-'));
  try {
    saveTheme(dir, 'dark');
    assert.equal(loadTheme(dir), 'dark');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, THEME_FILENAME), 'utf8')),
      { version: 1, theme: 'dark' });
    assert.equal(fs.readdirSync(dir).length, 1, 'must not leave temporary files');
    saveTheme(dir, 'light');
    assert.equal(loadTheme(dir), 'light');
    assert.throws(() => saveTheme(dir, '__proto__'), /지원하지 않는 테마/);
    assert.equal(loadTheme(dir), 'light');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('React workspace uses shared theme state and all renderer windows share Electron native theme', () => {
  const root = path.resolve(__dirname, '..');
  for (const page of ['workspace', 'auth', 'pet']) {
    const html=fs.readFileSync(path.join(root, 'renderer', `${page}-react.html`),'utf8');
    assert.match(html,/dark-theme\.css/);
  }
  const workspace=fs.readFileSync(path.join(root,'src/Workspace.tsx'),'utf8');
  const pages=fs.readFileSync(path.join(root,'src/workspace/Pages.tsx'),'utf8');
  assert.match(workspace,/w\.theme==='dark'/);
  assert.match(workspace,/w\.toggleTheme\(\)/);
  const settings=fs.readFileSync(path.join(root,'src/workspace/SettingsPage.tsx'),'utf8');
  assert.match(settings,/role="switch"/);
  const auth=fs.readFileSync(path.join(root,'src/Auth.tsx'),'utf8');
  assert.match(auth,/toggleTheme/);
  const main=fs.readFileSync(path.join(root,'main.ts'),'utf8');
  assert.match(main,/nativeTheme\.themeSource = selectedTheme/);
  assert.match(main,/ipcMain\.handle\('koko:theme-get'/);
  assert.match(main,/ipcMain\.handle\('koko:theme-set'/);
  assert.match(fs.readFileSync(path.join(root,'renderer/dark-theme.css'),'utf8'),/body:has\(#pet-surface\)\{background:transparent!important\}/);
});

// Regression: a missing Electron nativeTheme import crashes app.whenReady() at startup.
test('Electron main imports nativeTheme before setting themeSource (startup regression)', () => {
  const main = fs.readFileSync(path.resolve(__dirname, '..', 'main.ts'), 'utf8');
  const statement = main.match(/import\s*\{([^}]+)\}\s*from\s*['"]electron['"]/);
  assert.ok(statement, 'Electron imports must be explicitly declared');
  const imported = statement[1].split(',').map(name => name.trim());
  assert.ok(imported.includes('nativeTheme'), 'nativeTheme must be imported from electron before use');
  assert.match(main, /nativeTheme\.themeSource\s*=\s*selectedTheme/);
});
