'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('Electron nativeTheme themeSource receives a typed light/dark mode', () => {
  const main = fs.readFileSync(path.join(root, 'main.ts'), 'utf8');
  const preferences = fs.readFileSync(path.join(root, 'lib/theme-preferences.ts'), 'utf8');
  assert.match(preferences, /export type ThemeMode\s*=\s*'light'\s*\|\s*'dark'/);
  assert.match(preferences, /function normalizeTheme\(value:\s*unknown\):\s*ThemeMode/);
  assert.match(preferences, /function loadTheme\(userData:\s*string\):\s*ThemeMode/);
  assert.match(main, /import type\s*\{\s*ThemeMode\s*\}\s*from\s*['"]\.\/lib\/theme-preferences['"]/);
  assert.match(main, /let selectedTheme:\s*ThemeMode\s*=\s*'light';/);
  assert.equal((main.match(/nativeTheme\.themeSource\s*=\s*selectedTheme;/g) ?? []).length, 2);
});
