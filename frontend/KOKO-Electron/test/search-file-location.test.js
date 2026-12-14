'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('Search is React-state-driven and file titles are disabled until local validation',()=>{
  const page=read('src/workspace/Pages.tsx');
  assert.match(page,/function SearchHitRow\(/);
  assert.match(page,/const available=checked\?\.available===true/);
  assert.match(page,/className="search-hit-title"[^>]+disabled=\{!available\}/);
  assert.match(page,/onClick=\{\(\)=>void w\.reveal\(hit\.document_id,hit\.version\)\}/);
});

test('Foreign device or missing file disables local buttons but download stays available',()=>{
  const page=read('src/workspace/Pages.tsx');
  const block=page.slice(page.indexOf('function SearchHitRow('),page.indexOf('export function SearchPage('));
  assert.match(block,/disabled=\{!available\}/);
  assert.match(block,/disabled=\{!hit\.document_id\|\|w\.demo\}/);
  assert.match(block,/w\.download\(hit\.document_id,hit\.file_name,hit\.version\)/);
  assert.match(block,/파일 위치 열기/);
  assert.match(block,/로컬에서 열기/);
});

test('Pending per-hit validation is guarded against stale searches and uses typed IPC',()=>{
  const hook=read('src/workspace/useWorkspaceModel.ts');
  assert.match(hook,/searchEpoch\.current/);
  assert.match(hook,/if\(cancelled\|\|seq!==searchEpoch\.current\)return/);
  assert.match(hook,/Promise\.all\(searchResults\.map\(async hit/);
  assert.match(hook,/api\.canOpenNotificationDocument\(\{documentId:hit\.document_id,version:hit\.version\}\)/);
  assert.match(read('src/types.ts'),/canOpenNotificationDocument/);
});

test('Electron validates hash, version and permitted roots before Explorer reveal',()=>{
  const main=read('main.ts'),preload=read('preload.ts');
  assert.match(main,/ipcMain\.handle\('koko:workspace-can-open-notification-document'/);
  assert.match(main,/ipcMain\.handle\('koko:workspace-reveal-notification-document'/);
  assert.match(main,/shell\.showItemInFolder\(check\.file\)/);
  assert.match(main,/sha256File\(file\.abs\)/);
  assert.match(main,/location\.version!==version/);
  assert.match(preload,/canOpenNotificationDocument:/);
  assert.match(preload,/revealNotificationDocument:/);
});
