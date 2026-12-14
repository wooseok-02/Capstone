'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function preloadHarness(){
  const listeners=new Map();let api=null;
  const ipcRenderer={
    on(name,fn){const events=listeners.get(name)||[];events.push(fn);listeners.set(name,events);},
    invoke(){return Promise.resolve(null);},send(){} ,removeListener(name,fn){listeners.set(name,(listeners.get(name)||[]).filter(x=>x!==fn));}
  };
  const contextBridge={exposeInMainWorld(name,bridge){assert.equal(name,'koko');api=bridge;}};
  vm.runInNewContext(read('preload.js'),{require:name=>{assert.equal(name,'electron');return {ipcRenderer,contextBridge,webUtils:{getPathForFile:()=>''}}},Set,Array,Object,Promise,exports:{}});
  return {api,send(name,value){for(const cb of listeners.get(name)||[])cb({},value);}};
}
test('React mount gap does not lose selected notification ID from desktop pet',()=>{
  const h=preloadHarness();const seen=[];
  h.send('koko:open-notification','notice-before-mount');
  const stop=h.api.onOpenNotification(id=>seen.push(id));
  assert.deepEqual(seen,['notice-before-mount']);
  h.send('koko:open-notification','second');assert.deepEqual(seen,['notice-before-mount','second']);
  stop();h.send('koko:open-notification','third');
  const newSeen=[];h.api.onOpenNotification(id=>newSeen.push(id));
  assert.deepEqual(newSeen,['third']);
});
test('Only opaque notification identifiers are buffered in preload',()=>{
  const code=read('preload.js');
  assert.match(code,/pendingNotificationIds/);
  assert.match(code,/pendingNotificationIds\.length < 10/);
  assert.doesNotMatch(code,/window\.localStorage/);
  assert.doesNotMatch(code,/Bearer\s+\$\{/);
});
test('React state hooks manage tree, exclusions, upload, search and notice pagination',()=>{
  const code=read('src/workspace/useWorkspaceModel.ts');
  for(const name of ['scan','exclusions','expanded','session','documents','notices','noticeOffset','searchResults','localFiles','syncFolders','theme']){
    assert.match(code,new RegExp(`\\b${name}\\b`));
  }
  for(const op of ['setExclusions','setSession','setDocuments','setNotices','setSearchResults','setLocalFiles','setSyncFolders','setPage']){
    assert.match(code,new RegExp(`\\b${op}\\b`));
  }
  assert.match(code,/React/i);
  assert.doesNotMatch(code,/@ts-nocheck/);
  assert.doesNotMatch(code,/document\.querySelector|document\.getElementById|createElement\(/);
});
test('Electron Main is authoritative for upload and safe cloud deletion, not React',()=>{
  const hook=read('src/workspace/useWorkspaceModel.ts');
  const main=read('main.ts'),sync=read('lib/auto-sync.ts');
  assert.match(hook,/api\.workspaceUpload/);
  assert.match(hook,/api\.uploadSession/);
  assert.doesNotMatch(hook,/require\('node:fs'\)|\.unlink\(|fs\.rm/);
  assert.match(main,/ipcMain\.handle\('koko:workspace-upload'/);
  assert.match(main,/autoSyncOptIn/);
  assert.match(sync,/deleteConsent/);
});
test('React search uses cancellation generation checks and forbids unvalidated local links',()=>{
  const hook=read('src/workspace/useWorkspaceModel.ts'),pages=read('src/workspace/Pages.tsx');
  assert.match(hook,/searchEpoch\.current/);
  assert.match(hook,/cancelled\|\|seq!==searchEpoch\.current/);
  assert.match(pages,/disabled=\{!available\}/);
  assert.match(pages,/현재 PC/);
  assert.match(pages,/원본 다운로드/);
});
test('React windows keep local CSP with sandboxed preload bridge',()=>{
  const main=read('main.ts');
  for(const page of ['pet','auth','workspace']){
    const html=read(`renderer/${page}-react.html`);
    assert.match(html,/Content-Security-Policy/);
    assert.match(html,/default-src 'self'/);
    assert.match(html,/script-src 'self'/);
  }
  assert.match(main,/nodeIntegration: false, contextIsolation: true, sandbox: true/);
});
