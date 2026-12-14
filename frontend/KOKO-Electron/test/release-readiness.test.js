'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

test('delivery includes necessary TS source modules and no legacy pet renderer',()=>{
  for(const file of ['lib/notification-pagination.ts','lib/document-service.ts','src/workspace/SettingsPage.tsx','.gitignore','main.ts','preload.ts']){
    assert.ok(fs.statSync(path.join(root,file)).size>0,`${file} must be preserved`);
  }
  for(const file of ['renderer/pet.js','renderer/pet.html']) assert.equal(fs.existsSync(path.join(root,file)),false,`${file} must not be delivered`);
});

test('demos rebuild latest TypeScript and React output, and Windows verifier propagates failures',()=>{
  const scripts=JSON.parse(read('package.json')).scripts;
  for(const key of ['demo','demo:notifications']) assert.match(scripts[key],/^npm run build && electron \. /);
  const script=read('VERIFY_KOKO_WINDOWS.cmd');
  assert.match(script,/npm run check/);
  assert.match(script,/npm run build/);
  assert.match(script,/npm run demo:notifications/);
  assert.match(script,/endlocal & exit \/b 1/);
  assert.match(script,/renderer\\react-dist\\workspace-react\.html/);
});

test('no detail notification field erroneously mandates the list-only count',()=>{
  const model=read('src/workspace/model.ts');
  assert.match(model,/interface NoticeDetail extends Omit<Notice,'related_document_count'>/);
});
