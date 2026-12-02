'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// A UI preference shared by the workspace, login window and pet. Never store credentials here.
const THEME_FILENAME = 'koko-ui-theme.json';
function normalizeTheme(value) { return value === 'dark' ? 'dark' : 'light'; }
function loadTheme(userData) {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(userData, THEME_FILENAME), 'utf8'));
    return normalizeTheme(value?.theme);
  } catch { return 'light'; }
}
function saveTheme(userData, theme) {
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
module.exports = { THEME_FILENAME, normalizeTheme, loadTheme, saveTheme };
