'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
function evaluate(expression){
  const code=`import('./src/workspace/connected-folders.ts').then(m=>console.log(JSON.stringify(${expression})))`;
  const r=spawnSync(process.execPath,['--experimental-strip-types','-e',code],{cwd:root,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr||r.stdout);
  return JSON.parse(r.stdout.trim());
}
const folders=[
  {id:'1',name:'생성형 AI',created_at:'2026-12-01T10:00:00+09:00'},
  {id:'2',name:'업무 기록',created_at:'2026-12-02T10:00:00+09:00'},
  {id:'3',name:'1학기',created_at:'2026-11-29T10:00:00+09:00'},
  {id:'4',name:'2학기',created_at:'2026-11-30T10:00:00+09:00'},
  {id:'5',name:'미등록 날짜'},
  {id:'6',name:'개발',created_at:'2026-12-02T11:00:00+09:00'}
];
function run(f=`m.filterAndSortFolders(${JSON.stringify(folders)},'', 'latest')`){return evaluate(f);}
test('newest first from real created_at; unknown dates appear last',()=>{
  assert.deepEqual(run().map(x=>x.id),['6','2','1','4','3','5']);
});
test('oldest first from server registered date; unknown dates appear last',()=>{
  assert.deepEqual(run(`m.filterAndSortFolders(${JSON.stringify(folders)},'', 'oldest')`).map(x=>x.id),['3','4','1','2','6','5']);
});
test('Korean and numeric name sorting via Intl.Collator',()=>{
  assert.deepEqual(run(`m.filterAndSortFolders(${JSON.stringify(folders)},'', 'name')`).map(x=>x.id),['3','4','6','5','1','2']);
});
test('folder search matches case-insensitive Korean/English name and trims whitespace',()=>{
  const names=run(`m.filterAndSortFolders(${JSON.stringify(folders)},'  ai  ','name')`).map(x=>x.name);
  assert.deepEqual(names,['생성형 AI']);
});
test('sort and search never mutate the original backend folder list',()=>{
  assert.equal(evaluate(`(()=>{const rows=${JSON.stringify(folders)};m.filterAndSortFolders(rows,'','name');return rows[0].id})()`),'1');
});
test('pagination presents 5 folders per page and last page has remainder',()=>{
  assert.deepEqual(evaluate(`[m.paginateFolders(${JSON.stringify(folders)},1),m.paginateFolders(${JSON.stringify(folders)},2)].map(x=>({page:x.page,totalPages:x.totalPages,total:x.total,ids:x.rows.map(f=>f.id)}))`),[
    {page:1,totalPages:2,total:6,ids:['1','2','3','4','5']},{page:2,totalPages:2,total:6,ids:['6']}
  ]);
});
test('page is clamped when filtered set shrinks; empty list remains page 1',()=>{
  assert.deepEqual(evaluate(`[m.paginateFolders(${JSON.stringify(folders)},100).page,m.paginateFolders([],9).page,m.paginateFolders([],9).totalPages]`),[2,1,1]);
});
test('page numbers stay in compact visible window, with prev/next allowing all pages',()=>{
  assert.deepEqual(evaluate(`[m.folderPageNumbers(1,17),m.folderPageNumbers(9,17),m.folderPageNumbers(17,17)]`),[[1,2,3],[8,9,10],[15,16,17]]);
});
test('registration date is rendered in Seoul calendar date, unknown date not invented',()=>{
  assert.deepEqual(evaluate(`[m.formatFolderAddedDate('2026-12-01T16:30:00Z'),m.formatFolderAddedDate(null),m.formatFolderAddedDate('not-date')]`),['2026.12.02','날짜 정보 없음','날짜 정보 없음']);
});
test('Electron overview preserves server-created_at instead of assigning fetch time',()=>{
  const main=fs.readFileSync(path.join(root,'main.ts'),'utf8');
  assert.match(main,/created_at:\s*typeof x\.created_at\s*===\s*'string'\s*\?\s*x\.created_at\s*:\s*null/);
  assert.doesNotMatch(main,/created_at:\s*new Date\(/);
});
test('sidebar contains live search, order selector, page navigation, and registered date',()=>{
  const source=fs.readFileSync(path.join(root,'src/workspace/ConnectedFolders.tsx'),'utf8');
  for(const text of ['연결한 폴더','이름순','최신순','과거순','폴더 이름 검색','폴더 등록일','이전 페이지','다음 페이지']) assert.ok(source.includes(text),text);
  assert.match(source,/useState<FolderSort>/);
  assert.match(source,/\.map\(\(folder/);
  assert.doesNotMatch(source,/innerHTML|document\.getElementById|@ts-nocheck/);
});
test('new connected-folder component replaces the sidebar hardcoded four-item limit',()=>{
  const source=fs.readFileSync(path.join(root,'src/Workspace.tsx'),'utf8');
  assert.match(source,/<ConnectedFolders folders=\{w\.overview\?\.folders\?\?\[\]\}/);
  assert.doesNotMatch(source,/folders\?\.slice\(1,4\)/);
});
