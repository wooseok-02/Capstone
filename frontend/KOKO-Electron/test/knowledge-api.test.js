'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const {DocumentService,safeDownloadUrl} = require('../lib/document-service');
const API='https://capstone.nsu-coco.online';
const DOC='11111111-1111-4111-8111-111111111111';
const FOLDER='22222222-2222-4222-8222-222222222222';
const DEVICE='33333333-3333-4333-8333-333333333333';
const NOTICE='44444444-4444-4444-8444-444444444444';
function service(handler){
 const calls=[];
 const app=new DocumentService({baseUrl:API,accessToken:'unit-test-token',userData:os.tmpdir(),fetchImpl:async (url,opt)=>{
   calls.push({url,opt});const result=await handler(url,opt);
   return new Response(JSON.stringify(result),{status:200,headers:{'Content-Type':'application/json'}});
 }});
 return {app,calls};
}
test('2026-11-29 contract includes routes for semantic search, notifications and location handling',()=>{
 const spec=JSON.parse(fs.readFileSync(path.join(__dirname,'../docs/API_2026_11_29_openapi.json'),'utf8'));
 assert.equal(spec.openapi,'3.1.0');
 for(const [method,route] of [['post','/api/v1/search'],['get','/api/v1/notifications'],['get','/api/v1/notifications/{notification_id}'],['patch','/api/v1/notifications/{notification_id}/read'],['post','/api/v1/documents/{document_id}/download-url'],['get','/api/v1/documents/{document_id}/locations/{device_id}'],['put','/api/v1/documents/{document_id}/locations/{device_id}'],['post','/api/v1/folders/{folder_id}/rescan']]){
  assert(spec.paths[route]?.[method],`${method.toUpperCase()} ${route} missing`);
 }
});
test('notification list sends authenticated GET query, keeps total/unread counts from server',async()=>{
 const {app,calls}=service(()=>({notifications:[{notification_id:NOTICE,is_read:false,title:'연결 알림'}],total_count:41,unread_count:5}));
 const d=await app.listNotifications({limit:20,offset:20,unreadOnly:true});
 assert.equal(d.total_count,41);assert.equal(d.unread_count,5);assert.equal(d.notifications.length,1);
 assert.equal(calls[0].url,API+'/api/v1/notifications?limit=20&offset=20&unread_only=true');
 assert.equal(calls[0].opt.method,'GET');assert.equal(calls[0].opt.headers.Authorization,'Bearer unit-test-token');
 assert.equal(calls[0].opt.body,undefined);
});
test('notification pagination rejects invalid parameters before network requests',async()=>{
 const {app,calls}=service(()=>({}));
 for(const bad of [{limit:101},{limit:0},{offset:-1},{offset:1.5},{unreadOnly:'true'}])await assert.rejects(()=>app.listNotifications(bad),/알림 조회 조건/);
 assert.equal(calls.length,0);
});
test('notification summary requires notifications, total_count and unread_count',async()=>{
 const {app}=service(()=>({notifications:[],total_count:0}));
 await assert.rejects(()=>app.listNotifications(),/알림 API 응답 형식/);
});
test('notification detail GET returns source and per-document connection reasons',async()=>{
 const expected={notification_id:NOTICE,is_read:false,source_document:{document_id:DOC,file_name:'요구사항.md',version:2},related_documents:[{document_id:DOC,file_name:'회의록.md',version:1,connection_reason:'논의가 반영되었습니다.'}]};
 const {app,calls}=service(()=>expected);assert.deepEqual(await app.getNotification(NOTICE),expected);
 assert.equal(calls[0].url,API+'/api/v1/notifications/'+NOTICE);assert.equal(calls[0].opt.method,'GET');
});
test('notification GET does not implicitly mark read; explicit PATCH has no body',async()=>{
 const {app,calls}=service((url,opt)=>url.endsWith('/read')?{notification_id:NOTICE,is_read:true}:{notification_id:NOTICE,is_read:false,source_document:{},related_documents:[]});
 await app.getNotification(NOTICE);await app.markNotificationRead(NOTICE);
 assert.equal(calls.length,2);assert.equal(calls[0].opt.method,'GET');assert.equal(calls[1].opt.method,'PATCH');assert.equal(calls[1].opt.body,undefined);
 assert.equal(calls[1].url,API+'/api/v1/notifications/'+NOTICE+'/read');
});
test('notification read rejects false or mismatched server confirmation',async()=>{
 const {app}=service(()=>({notification_id:NOTICE,is_read:false}));
 await assert.rejects(()=>app.markNotificationRead(NOTICE),/읽음 처리/);
});
test('notification endpoints reject untrusted ID and never send requests',async()=>{
 const {app,calls}=service(()=>({}));
 await assert.rejects(()=>app.getNotification('../private'),/알림 ID/);
 await assert.rejects(()=>app.markNotificationRead('not-a-uuid'),/알림 ID/);
 assert.equal(calls.length,0);
});
test('semantic search sends authenticated POST with exact request body',async()=>{
 const {app,calls}=service(()=>({results:[{document_id:DOC,folder_id:FOLDER,file_name:'기획.md',relative_path:'기획.md',version:1,chunk_id:NOTICE,snippet:'관련 내용',score:0.87}]}));
 const result=await app.searchDocuments('  프로젝트 요구사항  ',10);
 assert.equal(result.results[0].score,0.87);assert.equal(calls[0].opt.method,'POST');
 assert.equal(calls[0].url,API+'/api/v1/search');assert.deepEqual(JSON.parse(calls[0].opt.body),{query:'프로젝트 요구사항',top_k:10});
 assert.equal(calls[0].opt.headers.Authorization,'Bearer unit-test-token');
});
test('semantic search refuses empty, oversized queries and invalid top_k',async()=>{
 const {app,calls}=service(()=>({results:[]}));
 await assert.rejects(()=>app.searchDocuments(''),/검색 조건/);
 await assert.rejects(()=>app.searchDocuments('a'.repeat(2001)),/검색 조건/);
 await assert.rejects(()=>app.searchDocuments('hello',51),/검색 조건/);
 assert.equal(calls.length,0);
});
test('download URL uses JSON body {} by default and explicit notification version',async()=>{
 const {app,calls}=service(()=>({download_url:'https://storage.example.com/file?signature=abc',version:2,file_name:'문서.md'}));
 const first=await app.getDownloadUrl(DOC);const second=await app.getDownloadUrl(DOC,2);
 assert.equal(first.version,2);assert.equal(safeDownloadUrl(second,API),'https://storage.example.com/file?signature=abc');
 assert.deepEqual(JSON.parse(calls[0].opt.body),{});assert.deepEqual(JSON.parse(calls[1].opt.body),{version:2});
 assert.equal(calls[1].opt.headers.Authorization,'Bearer unit-test-token');
});
test('invalid download version is rejected',async()=>{
 const {app,calls}=service(()=>({}));
 await assert.rejects(()=>app.getDownloadUrl(DOC,0),/문서 버전/);
 await assert.rejects(()=>app.getDownloadUrl(DOC,'1'),/문서 버전/);
 assert.equal(calls.length,0);
});
test('location GET and PUT use current device and local_path, version & SHA-256',async()=>{
 const {app,calls}=service(()=>({status:'updated'}));
 await app.getLocation(DOC,DEVICE);
 await app.putLocation(DOC,DEVICE,{localPath:path.resolve('/tmp/notes.md'),version:2,sha256:'f'.repeat(64)});
 assert.equal(calls[0].url,`${API}/api/v1/documents/${DOC}/locations/${DEVICE}`);
 assert.equal(calls[0].opt.method,'GET');assert.equal(calls[1].opt.method,'PUT');
 assert.deepEqual(JSON.parse(calls[1].opt.body),{local_path:path.resolve('/tmp/notes.md'),version:2,sha256:'f'.repeat(64)});
});
test('rescan POST issues device_id without uploading local data',async()=>{
 const {app,calls}=service(()=>({folder_id:FOLDER,scan_id:NOTICE,status:'awaiting_client_scan'}));
 const d=await app.requestRescan(FOLDER,DEVICE);assert.equal(d.status,'awaiting_client_scan');
 assert.equal(calls[0].url,`${API}/api/v1/folders/${FOLDER}/rescan`);
 assert.deepEqual(JSON.parse(calls[0].opt.body),{device_id:DEVICE});
});
