'use strict';
// Prevent ERR_FILE_NOT_FOUND when a Windows installation folder contains a literal percent sign.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const source = fs.readFileSync(path.join(__dirname, '..', 'main.ts'), 'utf8');

test('Electron windows load local HTML as properly escaped file URLs', () => {
  assert.match(source, /import \{ pathToFileURL \} from 'node:url'/);
  for (const name of ['pet', 'auth', 'workspace']) {
    assert.match(source, new RegExp(`loadURL\\(pathToFileURL\\([^;]*${name === 'pet' ? 'reactPetHtml' : name + "-react\\.html"}[^;]*\\)\\.href\\)`));
  }
});

test('pathToFileURL escapes a literal percent sign in a directory', () => {
  const filename = path.join('KOKO%TEST', 'renderer', 'react-dist', 'pet-react.html');
  const url = pathToFileURL(path.resolve(filename)).href;
  assert.ok(url.includes('KOKO%25TEST'), `Unexpected file URL: ${url}`);
});
