'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const root=path.join(__dirname,'..');
// Node 22+ can execute the source's erasable TS types directly without npm packages.
// This checks executable state helpers, rather than text-matching source code.
function evaluate(expression){
  const code=`import('./src/workspace/model.ts').then(m=>console.log(JSON.stringify(${expression})))`;
  const r=spawnSync(process.execPath,['--experimental-strip-types','-e',code],{cwd:root,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  return JSON.parse(r.stdout.trim());
}
test('React status counters count ONLY AI-ready as final success',()=>{
  const totals=evaluate("m.counts(['ready','uploaded','processing','upload_failed','processing_failed','excluded'].map((status,i)=>({relative_path:String(i),status})))");
  assert.equal(totals.ready,1);assert.equal(totals.processing,2);assert.equal(totals.failed,2);
  assert.equal(totals.uploaded,4);assert.equal(totals.excluded,1);
});
test('Tree exclusion applies to descendants, never unrelated prefix matches',()=>{
  const result=evaluate("['docs','docs/a.txt','docs2/a.txt','docs/child/b.txt'].map(path=>m.isExcluded(path,new Set(['docs'])))");
  assert.deepEqual(result,[true,true,false,true]);
});
test('Tree flattening uses slash paths and preserves the root as an empty relative path',()=>{
  const list=evaluate("m.nodePaths({name:'root',kind:'folder',children:[{name:'기획',kind:'folder',children:[{name:'기획서.docx',kind:'file'}]}]}).map(x=>[x.relative,x.depth])");
  assert.deepEqual(list,[['',0],['기획',1],['기획/기획서.docx',2]]);
});
