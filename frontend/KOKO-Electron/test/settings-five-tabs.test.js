'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('settings show exactly five user-approved categories, not removed categories',()=>{
  const src=read('src/workspace/SettingsPage.tsx');
  assert.deepEqual([...src.matchAll(/\{key:'(account|theme|notifications|launch|about)',icon:/g)].map(m=>m[1]),['account','theme','notifications','launch','about']);
  assert.doesNotMatch(src,/name:'파일 자동 동기화'|name:'연결된 폴더 관리'|name:'개인정보 및 데이터 관리'/);
  assert.match(src,/ks-menu-item/);
  assert.match(src,/ks-detail/);
});
test('workspace uses new settings component and removes obsolete quiet sidebar card',()=>{
  const src=read('src/Workspace.tsx');
  assert.match(src,/from '\.\/workspace\/SettingsPage'/);
  assert.match(src,/\.\/assets\/koko-app-symbol\.webp/);
  assert.doesNotMatch(src,/className="quiet"/);
  assert.match(src,/settings:<SettingsPage\/>/);
});
test('settings actions use actual account status, persistent themes, preferences, no invented email',()=>{
  const src=read('src/workspace/SettingsPage.tsx');
  assert.match(src,/w\.api\.getState\(\)/);
  assert.match(src,/w\.api\.logout\(\)/);
  assert.match(src,/w\.api\.setAppSettings\(patch\)/);
  assert.match(src,/w\.toggleTheme\(\)/);
  assert.match(src,/w\.demo/);
  assert.match(src,/로그인 제공 정보에 없음/);
  assert.ok(src.includes("await w.api.checkUpdate()"));
  assert.ok(src.includes("disabled={checking}"));
  assert.doesNotMatch(src,/최신 버전입니다/);
});
test('Electron bridge validates window sender and persists local settings',()=>{
  const main=read('main.ts'),bridge=read('preload.ts');
  assert.match(main,/koko:app-settings-get/);
  assert.match(main,/koko:app-settings-set/);
  assert.match(main,/checkWorkspaceSender\(event\)/);
  assert.match(main,/koko-ui-settings\.json/);
  assert.match(main,/suppressPetPopups/);
  assert.match(bridge,/getAppSettings:/);
  assert.match(bridge,/setAppSettings:/);
  assert.match(bridge,/onAppSettingsChanged:/);
});
test('settings use existing palette and are responsive to narrow windows',()=>{
  const css=read('renderer/settings-ui.css');
  assert.match(css,/--ks-surface:var\(--white\)/);
  assert.match(css,/data-theme="dark"/);
  assert.match(css,/@media\(max-width:940px\)/);
  assert.match(read('renderer/workspace-react.html'),/settings-ui\.css/);
});
