'use strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';

// A UI preference shared by the workspace, login window and pet. Never store credentials here.
const THEME_FILENAME = 'koko-ui-theme.json';
export type ThemeMode = 'light' | 'dark';
function normalizeTheme(value: unknown): ThemeMode { return value === 'dark' ? 'dark' : 'light'; }
function loadTheme(userData: string): ThemeMode {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(userData, THEME_FILENAME), 'utf8'));
    return normalizeTheme(value?.theme);
  } catch { return 'light'; }
}
function saveTheme(userData: string, theme: ThemeMode): void {
  if (!['light', 'dark'].includes(theme)) throw new Error('지원하지 않는 테마입니다.');
  const file = path.join(userData, THEME_FILENAME);
  const temporary = file + '.tmp-' + crypto.randomBytes(4).toString('hex');
  try {
    fs.writeFileSync(temporary, JSON.stringify({ version: 1, theme }), { mode: 0o600 });
    fs.renameSync(temporary, file);
  } finally {
    try { fs.rmSync(temporary, { force: true }); } catch { /* preserve main error */ }
  }
}
export { THEME_FILENAME, normalizeTheme, loadTheme, saveTheme };
