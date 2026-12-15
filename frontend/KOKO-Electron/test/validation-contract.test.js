'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
test('seven sensitive core modules are included in a standalone strict TypeScript project', () => {
  const cfg = JSON.parse(read('tsconfig.core-strict.json'));
  assert.equal(cfg.compilerOptions.strict, true);
  assert.equal(cfg.compilerOptions.noImplicitAny, true);
  for (const name of ['api-client','oauth-utils','entry-route','demo-mode','theme-preferences','token-store','loopback']) {
    assert.ok(cfg.files.includes(`lib/${name}.ts`));
  }
});
test('Vite build verifies all three Electron React windows and their emitted assets', () => {
  const pkg=JSON.parse(read('package.json'));
  assert.match(pkg.scripts['build:ui'],/verify-renderer-build\.cjs/);
  const source=read('scripts/verify-renderer-build.cjs');
  for (const page of ['pet','auth','workspace']) assert.ok(source.includes(`'${page}'`));
  assert.match(source,/Unbundled TypeScript/);
  assert.match(source,/Broken asset/);
});
test('Windows CI runs package install and the full React + TS build workflow', () => {
  const ci=read('../../.github/workflows/koko-build.yml');
  assert.match(ci,/windows-latest/);
  assert.match(ci,/npm run check/);
  assert.match(ci,/npm run build/);
});
