'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sources = ['main','preload',...fs.readdirSync(path.join(root, 'lib')).filter(f=>f.endsWith('.ts')).map(f=>'lib/'+f.slice(0,-3))];

test('all Electron application and library source modules have TypeScript originals',()=>{
  assert.ok(sources.length>=12,'Electron/Preload + TypeScript services preserved');
  for(const file of sources){
    const source=read(file+'.ts');
    assert.ok(source.length>50,file);
    assert.doesNotMatch(source,/@ts-nocheck|@ts-ignore/);
    assert.ok(fs.statSync(path.join(root,file+'.js')).size>0,'tsc-generated runtime: '+file);
  }
});

test('Electron runtime compilation uses real tsc, not copy/rename or noCheck',()=>{
  const pkg=JSON.parse(read('package.json'));
  const cfg=JSON.parse(read('tsconfig.electron.json'));
  assert.match(pkg.scripts['build:electron'],/tsc -p tsconfig\.electron\.json/);
  assert.match(pkg.scripts['build:electron'],/install-electron-runtime\.cjs/);
  assert.equal(cfg.compilerOptions.noCheck,undefined);
  assert.equal(cfg.compilerOptions.noEmitOnError,true);
  assert.equal(cfg.compilerOptions.allowJs,undefined);
  assert.ok(cfg.include.includes('main.ts')&&cfg.include.includes('preload.ts'));
  assert.match(read('scripts/install-electron-runtime.cjs'),/copyFileSync/);
});

test('built Electron entrypoint remains compatible with package.json and all windows use the React renderer',()=>{
  const pkg=JSON.parse(read('package.json'));
  const main=read('main.ts');
  assert.equal(pkg.main,'main.js','tsc output, NOT the TypeScript source, is the Electron entry');
  for(const name of ['pet','auth','workspace'])assert.ok(main.includes(`'react-dist', '${name}-react.html'`));
  assert.doesNotMatch(main,/legacyPetHtml|renderer', 'pet\.html'/);
  assert.match(main,/contextIsolation: true, sandbox: true/);
  assert.match(main,/nativeTheme/);
  assert.ok(!fs.existsSync(path.join(root,'renderer','pet.js')));
  assert.ok(!fs.existsSync(path.join(root,'renderer','theme.js')));
});

test('typed preload bridge explicitly implements shared React KokoBridge contract',()=>{
  const preload=read('preload.ts');
  assert.match(preload,/import type \{ KokoBridge \} from '\.\/src\/types'/);
  assert.match(preload,/const bridge: KokoBridge = Object\.freeze/);
  assert.match(preload,/contextBridge\.exposeInMainWorld\('koko', bridge\)/);
  assert.match(read('src/types.ts'),/interface KokoBridge/);
  assert.match(read('src/workspace/useWorkspaceModel.ts'),/useState/);
});

test('start, demo, check and installers build TS Electron before launching',()=>{
  const scripts=JSON.parse(read('package.json')).scripts;
  assert.match(scripts.build,/build:electron.*build:ui/);
  for(const key of ['start','demo'])assert.match(scripts[key],/npm run build && electron/);
  assert.match(scripts['dist:win'],/npm run build && electron-builder/);
  assert.match(scripts['dist:mac'],/npm run build && electron-builder/);
  assert.match(scripts.pretest,/build:electron/);
  assert.match(scripts.typecheck,/tsconfig\.renderer\.json.*tsconfig\.electron\.json/);
});

test('compiled JS is generated-only and excluded from Git, but included when building EXE',()=>{
  const ignore=read('.gitignore');
  for(const pattern of ['/main.js','/preload.js','/lib/*.js','.electron-build/'])assert.ok(ignore.includes(pattern));
  const files=JSON.parse(read('package.json')).build.files;
  for(const pattern of ['main.js','preload.js','lib/**/*.js','renderer/react-dist/**/*'])assert.ok(files.includes(pattern));
});

test('backend module exports remain executable and security-sensitive routines remain in Electron',()=>{
  for(const [file,keys] of [
    ['document-service',['DocumentService','scanFolder','safeFilePath','sha256File']],
    ['auto-sync',['AutoSyncManager','capture']],
    ['oauth-utils',['validateBaseUrl','challengeOf']],
    ['theme-preferences',['loadTheme','saveTheme']]
  ]){
    const mod=require('../lib/'+file);
    for(const key of keys)assert.equal(typeof mod[key],'function',file+': '+key);
  }
  const source=read('main.ts');
  assert.match(source,/shell\.showItemInFolder/);
  assert.match(source,/safeFilePath/);
  assert.match(source,/sha256File/);
});

test('TypeScript migration keeps the explicitly consented delete protection and ready-only completion',()=>{
  const sync=read('lib/auto-sync.ts');
  const docs=read('lib/document-service.ts');
  assert.match(sync,/deleteConsent/);
  assert.match(sync,/20000/);
  assert.match(sync,/deleteDocument/);
  assert.match(docs,/responseStatusOK/);
  assert.match(docs,/upload_failed/);
  assert.match(read('src/workspace/model.ts'),/if\(s==='ready'\)ready\+\+/);
});
