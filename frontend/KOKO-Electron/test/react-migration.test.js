'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('Electron retains protected per-window IPC with React renderer in all three windows',()=>{
  const main=read('main.ts');
  for(const name of ['workspace','pet','auth']) {
    assert.ok(main.includes(`'react-dist', '${name}-react.html'`));
    assert.ok(fs.existsSync(path.join(root,'renderer',`${name}-react.html`)));
    assert.ok(fs.existsSync(path.join(root,'src',`entry-${name}.tsx`)));
  }
  assert.equal((main.match(/contextIsolation: true, sandbox: true/g)||[]).length,3);
  assert.match(main,/nativeTheme, safeStorage, shell/);
  assert.match(main,/transparent: true, backgroundColor: '#00000000'/);
  assert.match(main,/new Tray\(/);
});

test('nine React workspace pages render by state, not legacy imperative controller',()=>{
  const workspace=read('src/Workspace.tsx');
  const pages=read('src/workspace/Pages.tsx');
  for(const name of ['HomePage','FolderPage','ProgressPage','ResultPage','NotificationHistoryPage','NotificationDetailPage','SearchPage','RelatedRecordsPage','SettingsPage']) {
    assert.match(workspace,new RegExp(`<${name}\\s*\\/>`));
    assert.match(read(name==='SettingsPage'?'src/workspace/SettingsPage.tsx':'src/workspace/Pages.tsx'),new RegExp(`export function ${name}\\(`));
  }
  assert.match(workspace,/useWorkspaceModel\(/);
  assert.match(workspace,/WorkspaceContext\.Provider/);
  assert.match(pages,/role="tree"/);
  assert.match(pages,/aria-live="polite"/);
  assert.ok(!fs.existsSync(path.join(root,'src/workspace/controller.ts')));
  assert.ok(!fs.existsSync(path.join(root,'renderer/workspace.js')));
  for(const source of [workspace,pages,read('src/workspace/SettingsPage.tsx'),read('src/workspace/useWorkspaceModel.ts')]){
    assert.doesNotMatch(source,/document\.(querySelector|getElementById|createElement)|innerHTML|\.replaceChildren\(/);
    assert.doesNotMatch(source,/@ts-nocheck/);
  }
});

test('Pet, login and global theme use React state and typed Electron bridge',()=>{
  assert.match(read('src/Pet.tsx'),/useState<Notice \| null>/);
  assert.match(read('src/Pet.tsx'),/onPetNotification/);
  assert.match(read('src/Pet.tsx'),/petNotificationOpen/);
  assert.match(read('src/Auth.tsx'),/useState<AuthSnapshot \| null>/);
  assert.match(read('src/Auth.tsx'),/onAuthState/);
  assert.match(read('src/useKokoTheme.ts'),/onThemeChanged/);
  assert.match(read('src/types.ts'),/interface KokoBridge/);
  assert.match(read('src/workspace/useWorkspaceModel.ts'),/onDocumentProgress/);
  assert.match(read('src/workspace/useWorkspaceModel.ts'),/onSyncState/);
});

test('multi-window Vite build is local, React TypeScript and has CSS for all screens',()=>{
  const cfg=read('vite.config.ts'),pkg=JSON.parse(read('package.json'));
  assert.match(cfg,/root:\s*resolve\(__dirname, 'renderer'\)/);
  assert.match(cfg,/base:\s*'\.\/'/);
  for(const name of ['react','react-dom'])assert.ok(pkg.dependencies[name]);
  for(const name of ['vite','typescript','@types/react'])assert.ok(pkg.devDependencies[name]);
  for(const name of ['workspace','auth','pet']){
    const html=read(`renderer/${name}-react.html`);
    assert.ok(html.includes(`../src/entry-${name}.tsx`));
    assert.ok(!html.includes('https://unpkg.com'));
    assert.ok(html.includes('dark-theme.css'));
  }
  assert.match(read('renderer/workspace-react.html'),/react-workspace\.css/);
});
