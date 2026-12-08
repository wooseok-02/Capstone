'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('React notification helpers explicitly resolve TypeScript source, never Electron CommonJS output', () => {
  for (const file of ['src/workspace/useWorkspaceModel.ts', 'src/workspace/Pages.tsx']) {
    const value = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(value, /from ['"]\.\.\/\.\.\/lib\/notification-pagination\.ts['"]/);
    assert.doesNotMatch(value, /from ['"]\.\.\/\.\.\/lib\/notification-pagination['"]/);
  }
  const tsconfig = JSON.parse(fs.readFileSync(path.join(root, 'tsconfig.renderer.json'), 'utf8'));
  assert.equal(tsconfig.compilerOptions.noEmit, true);
  assert.equal(tsconfig.compilerOptions.allowImportingTsExtensions, true);
  const sharedSource = fs.readFileSync(path.join(root, 'lib/notification-pagination.ts'), 'utf8');
  for (const symbol of ['NOTICE_PAGE_SIZE', 'noticeTotalPages', 'noticePageNumbers', 'noticePageOffset', 'formatNoticeDate']) {
    assert.match(sharedSource, new RegExp('export (?:const|function) '+symbol+'\\b'));
  }
});
