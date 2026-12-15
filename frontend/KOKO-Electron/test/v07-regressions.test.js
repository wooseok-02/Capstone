'use strict';
// Regression contract tests for v0.7. Real Windows/R2/AI integration is separate.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {DocumentService,scanFolder,fileListFromTree,safeFilePath}=require('../lib/document-service');
const {AutoSyncManager,capture}=require('../lib/auto-sync');
const ID='a1a1a1a1-1111-4111-8111-a1a1a1a1a1a1';
const folderId='b2b2b2b2-2222-4222-8222-b2b2b2b2b2b2';
const reply=(obj,status=200)=>new Response(status===204?null:JSON.stringify(obj),{status,headers:status===204?{}:{'content-type':'application/json'}});
const tmp=prefix=>fs.mkdtempSync(path.join(os.tmpdir(),prefix));
const createService=(base,fetchImpl,userData)=>new DocumentService({baseUrl:base,accessToken:'test-token',fetchImpl,userData});
test('NFD Korean disk name is uploaded using NFC server path, while opening the original disk name',()=>{
 const root=tmp('koko-nfd-');try{
  const disk='한글 보고서.docx'.normalize('NFD');fs.writeFileSync(path.join(root,disk),'x');
  const scan=scanFolder(root),relative=fileListFromTree(scan.tree,[])[0];
  assert.equal(relative,'한글 보고서.docx');assert.equal(path.basename(safeFilePath(root,relative).abs),disk);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('upload_url=null and status uploaded calls upload-complete exactly once',async()=>{
 const root=tmp('koko-null-'),store=tmp('koko-store-'),requests=[];fs.writeFileSync(path.join(root,'a.txt'),'AAA');
 try{
  const service=createService('http://127.0.0.1:9876',async(url,opts)=>{requests.push(new URL(url).pathname);
   if(url.endsWith('/api/v1/documents'))return reply({document_id:ID,version:2,upload_url:null,status:'uploaded'});
   if(url.endsWith('/upload-complete'))return reply({status:'processing'});
   throw Error('unexpected URL '+url);
  },store);
  const r=await service.uploadOne({root,relative:'a.txt',folderId,deviceId:ID});
  assert.equal(r.status,'processing');assert.equal(r.skipped,true);
  assert.deepEqual(requests,['/api/v1/documents',`/api/v1/documents/${ID}/upload-complete`]);
 }finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(store,{recursive:true,force:true})}
});
test('upload_url=null and ready do not reupload or call complete',async()=>{
 const root=tmp('koko-ready-'),store=tmp('koko-store-');fs.writeFileSync(path.join(root,'a.txt'),'AAA');let calls=0;
 try{
  const s=createService('http://127.0.0.1:9876',async()=>{calls++;return reply({document_id:ID,version:2,upload_url:null,status:'ready'})},store);
  assert.equal((await s.uploadOne({root,relative:'a.txt',folderId,deviceId:ID})).status,'ready');assert.equal(calls,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(store,{recursive:true,force:true})}
});
test('HTTP 200 with upload_failed is never accepted as success; retries registration only once',async()=>{
 const root=tmp('koko-fail-'),store=tmp('koko-store-');fs.writeFileSync(path.join(root,'a.txt'),'abc');let registered=0;
 try{
  const s=createService('http://127.0.0.1:9876',async(url,opts)=>{
   if(url.endsWith('/api/v1/documents')){registered++;return reply({document_id:ID,version:registered,upload_url:null,status:'uploaded'});}
   if(url.endsWith('/upload-complete'))return reply({status:'upload_failed',error_code:'BAD_UPLOAD'});
   throw Error('unexpected');
  },store);
  await assert.rejects(()=>s.uploadOne({root,relative:'a.txt',folderId,deviceId:ID}),e=>e.statusValue==='upload_failed'&&e.stage==='put');
  assert.equal(registered,2);
 }finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(store,{recursive:true,force:true})}
});
test('existing folder 409: no exclusion overwrite unless server previous exclusions were confirmed',async()=>{
 const root=tmp('koko-exclude-'),store=tmp('koko-store-');fs.writeFileSync(path.join(root,'a.txt'),'a');const ops=[];
 try{
  const s=createService('https://api.example',async(url,opts)=>{
   const u=new URL(url),method=opts.method;ops.push(method+' '+u.pathname);
   if(u.pathname==='/api/v1/devices')return reply({device_id:ID});
   if(u.pathname==='/api/v1/folders'&&method==='POST')return reply({detail:{folder_id:folderId}},409);
   if(u.pathname===`/api/v1/folders/${folderId}`)return reply({excluded_paths:['private']});
   throw Error('should not reach put');
  },store);
  const scan=scanFolder(root);
  await assert.rejects(()=>s.run({root,tree:scan.tree,exclusions:[],deviceName:'test'}),/기존 폴더의 제외 설정/);
  assert(!ops.some(x=>x.startsWith('PUT')));
 }finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(store,{recursive:true,force:true})}
});
test('listDocuments retrieves >3000 documents with 500-item pagination',async()=>{
 const store=tmp('koko-store-');const calls=[];
 try{
  const s=createService('https://api.example',async(url)=>{
   const u=new URL(url),offset=Number(u.searchParams.get('offset'));calls.push(offset);
   return reply({documents:Array.from({length:Math.max(0,Math.min(500,3101-offset))},(_,i)=>({relative_path:String(i+offset)}))});
  },store);
  assert.equal((await s.listDocuments(folderId)).length,3101);assert.deepEqual(calls,[0,500,1000,1500,2000,2500,3000]);
 }finally{fs.rmSync(store,{recursive:true,force:true})}
});
test('R2 PUT uses Blob stream with known Content-Length and no Bearer token',async()=>{
 const root=tmp('koko-r2-'),store=tmp('koko-store-');fs.writeFileSync(path.join(root,'a.txt'),'abc');let r2=0;
 try{
  const s=createService('http://127.0.0.1:9876',async(url,opts)=>{
   if(url.endsWith('/api/v1/documents'))return reply({document_id:ID,version:1,upload_url:'http://127.0.0.1:9876/r2/object',upload_headers:{'Content-Type':'application/octet-stream'}});
   if(url.includes('/r2/object')){r2++;assert.equal(opts.headers['Content-Length'],'3');assert.equal(opts.body.size,3);assert(!('Authorization' in opts.headers));return new Response(null,{status:200});}
   if(url.endsWith('/upload-complete'))return reply({status:'processing'});
   throw Error('unexpected '+url);
  },store);
  assert.equal((await s.uploadOne({root,relative:'a.txt',folderId,deviceId:ID})).status,'processing');assert.equal(r2,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(store,{recursive:true,force:true})}
});
test('retry-failed calls one POST with no body and validates classification arrays',async()=>{
 const store=tmp('koko-retry-');let requests=0;
 try{
  const s=createService('https://api.example',async(url,opts)=>{requests++;assert(url.endsWith(`/folders/${folderId}/retry-failed`));assert.equal(opts.method,'POST');assert.equal(opts.body,undefined);return reply({reprocessing:[{document_id:ID}],reupload_required:[]},202)},store);
  assert.equal((await s.retryFailed(folderId)).reprocessing.length,1);assert.equal(requests,1);
 }finally{fs.rmSync(store,{recursive:true,force:true})}
});
test('auto-sync only deletes after explicit fresh consent and two independent healthy scans',async()=>{
 const store=tmp('koko-del-'),root=path.join(store,'folder');fs.mkdirSync(root);fs.writeFileSync(path.join(root,'file.txt'),'X');const stat=fs.statSync(path.join(root,'file.txt'));let now=0;const removed=[];
 const manager=new AutoSyncManager({userData:store,accountKey:'a',apiOrigin:'https://api.example',pollMs:0,watchImpl:()=>({on(){},close(){}}),now:()=>now,serviceFactory:()=>({uploadOne:async()=>({status:'processing',document_id:ID}),deleteDocument:async(id)=>{removed.push(id)}})});
 try{
  await manager.load();await manager.enable({root,folderId,deviceId:ID,deleteConsent:true,successful:[{relative_path:'file.txt',signature:`${stat.size}|${stat.mtimeMs}`,document_id:ID}]});
  fs.unlinkSync(path.join(root,'file.txt'));await manager.rescan(folderId);assert.deepEqual(removed,[]);
  now=21000;await manager.rescan(folderId);assert.deepEqual(removed,[ID]);assert.equal(manager.status()[0].synced,0);
 }finally{manager.stop();fs.rmSync(store,{recursive:true,force:true})}
});
test('old auto-sync consent does not silently enable cloud DELETE',async()=>{
 const store=tmp('koko-del-legacy-'),root=path.join(store,'folder');fs.mkdirSync(root);fs.writeFileSync(path.join(root,'file.txt'),'X');let now=0,removed=0;
 const manager=new AutoSyncManager({userData:store,accountKey:'old',apiOrigin:'https://api.example',pollMs:0,watchImpl:()=>({on(){},close(){}}),now:()=>now,serviceFactory:()=>({deleteDocument:async()=>removed++})});
 try{
  await manager.load();await manager.enable({root,folderId,deviceId:ID,deleteConsent:false,successful:[{relative_path:'file.txt',document_id:ID}]});
  fs.unlinkSync(path.join(root,'file.txt'));await manager.rescan(folderId);now=60000;await manager.rescan(folderId);
  assert.equal(removed,0);assert.equal(manager.status()[0].synced,1);
 }finally{manager.stop();fs.rmSync(store,{recursive:true,force:true})}
});
test('inaccessible child folder is skipped without blocking healthy file or marking missing inside it',()=>{
 const root=tmp('koko-blocked-');fs.writeFileSync(path.join(root,'ok.txt'),'fine');
 try{
  const fake=()=>({root,tree:{name:path.basename(root),kind:'folder',children:[{kind:'file',name:'ok.txt'},{name:'private',kind:'folder',children:[],error:'EACCES'}]}});
  const rows=capture(root,[],fake);assert(rows.has('ok.txt'));assert(rows.blocked.has('private'));
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('NFC collision is rejected before upload',()=>{
 const root=tmp('koko-collision-');try{
  const tree={name:path.basename(root),kind:'folder',children:[{name:'가.txt',kind:'file'},{name:'가.txt'.normalize('NFD'),kind:'file'}]};
  assert.throws(()=>fileListFromTree(tree,[]),/정규화 충돌/);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
