'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const {NOTICE_PAGE_SIZE,NOTICE_PAGE_GROUP_SIZE,noticeTotalPages,noticePageNumbers,noticePageOffset}=require('../lib/notification-pagination');
test('notification page size 8 and maximum 5 page buttons; 83 rows create 11 pages',()=>{
  assert.equal(NOTICE_PAGE_SIZE,8);assert.equal(NOTICE_PAGE_GROUP_SIZE,5);
  assert.equal(noticeTotalPages(83,19,'all'),11);assert.equal(noticeTotalPages(83,19,'unread'),3);
  assert.deepEqual(noticePageNumbers(1,11),[1,2,3,4,5]);
  assert.deepEqual(noticePageNumbers(6,11),[6,7,8,9,10]);
  assert.deepEqual(noticePageNumbers(11,11),[11]);
  assert.deepEqual(noticePageNumbers(1,0),[]);
  assert.equal(noticePageOffset(6),40);
});
test('list and detail use server paging; details have independent accordions and no message subtitle',()=>{
  const pages=read('src/workspace/Pages.tsx'),model=read('src/workspace/useWorkspaceModel.ts');
  assert.match(pages,/const \[expanded,setExpanded\]=useState\(false\)/);
  assert.match(pages,/key=\{detail\.notification_id\}/);
  assert.match(pages,/w\.noticeDetail\?\.source_document\.file_name/);
  assert.doesNotMatch(pages,/detail\.message|n\.message/);
  assert.match(pages,/related_documents\.map/);
  assert.match(pages,/canOpenRelatedDocument/);
  assert.match(model,/limit:NOTICE_PAGE_SIZE/);
  assert.match(model,/notificationRead\(id\)/);
  assert.match(model,/notificationSourceLocation/);
});
test('backend bubble message only, every five seconds after auth; never on upload start',()=>{
 const main=read('main.ts'),pet=read('src/Pet.tsx');
 assert.match(main,/const POLL_INTERVAL_MS=5_000/);
 assert.match(main,/state\.phase === 'authenticated'[^\n]+watchUploadNotices\(\)/);
 assert.match(main,/stopNoticeWatch\(\)/);
 assert.match(main,/n\.source_device_id!==deviceId/);
 assert.match(main,/typeof n\.bubble_message!=='string'/);
 assert.match(main,/activePetNotice/);
 assert.doesNotMatch(main,/notificationWatchUntil/);
 assert.match(pet,/petNotificationDismiss\(notice\.id\)/);
 assert.match(pet,/unsubscribeClear/);
});
test('source document has no path/download shortcuts, related doc has both, and preload only exposes safe IPC',()=>{
 const pages=read('src/workspace/Pages.tsx'),preload=read('preload.ts');
 assert.match(pages,/className="koko-source-card"/);
 assert.match(pages,/koko-related-actions/);
 assert.match(pages,/원본 다운로드/);
 assert.match(preload,/koko:workspace-notification-source-location/);
 assert.match(preload,/koko:workspace-can-open-related-document/);
 assert.match(preload,/koko:notifications-changed/);
 assert.match(preload,/koko:pet-notice-dismiss/);
});

test('live notification API preserves bubble_message, nullable title, source/related excerpts without inventing message',async()=>{
  const {DocumentService}=require('../lib/document-service');
  const calls=[];
  const detail={notification_id:'44444444-4444-4444-8444-444444444444',title:null,bubble_message:null,source_device_id:null,is_read:false,created_at:'2026-12-04T10:30:00+09:00',source_document:{document_id:'11111111-1111-4111-8111-111111111111',file_name:'요구사항 정의서.md',version:2},related_documents:[{document_id:'22222222-2222-4222-8222-222222222222',file_name:'회의록.md',version:1,connection_reason:'동일한 요구사항',source_excerpt:null,related_excerpt:'조용한 알림'}]};
  const service=new DocumentService({baseUrl:'https://api.example.com',accessToken:'example-test-token',userData:require('node:os').tmpdir(),fetchImpl:async(url,options)=>{
    calls.push({url,options});
    const json=url.includes('?')?{notifications:[{notification_id:detail.notification_id,title:null,bubble_message:null,source_device_id:null,is_read:false,created_at:detail.created_at,related_document_count:1}],total_count:83,unread_count:19}:detail;
    return new Response(JSON.stringify(json),{status:200,headers:{'content-type':'application/json'}});
  }});
  const page=await service.listNotifications({limit:8,offset:8,unreadOnly:false});
  assert.equal(page.notifications[0].bubble_message,null);
  assert.equal(page.notifications[0].title,null);
  assert.equal(page.total_count,83);
  assert.match(calls[0].url,/limit=8&offset=8&unread_only=false/);
  const result=await service.getNotification(detail.notification_id);
  assert.equal(result.related_documents[0].source_excerpt,null);
  assert.equal(result.related_documents[0].related_excerpt,'조용한 알림');
  assert.equal(result.message,undefined);
});
test('IPC bridge delivers notification-refresh and clear events, and safely dismisses one ID',()=>{
 const vm=require('node:vm');const listeners=new Map(),sent=[];let bridge;
 const ipcRenderer={on:(name,handler)=>{const arr=listeners.get(name)||[];arr.push(handler);listeners.set(name,arr);},removeListener:(name,handler)=>listeners.set(name,(listeners.get(name)||[]).filter(fn=>fn!==handler)),send:(name,...args)=>sent.push([name,...args]),invoke:async()=>null};
 vm.runInNewContext(read('preload.js'),{require:(name)=>{assert.equal(name,'electron');return {ipcRenderer,contextBridge:{exposeInMainWorld:(_,value)=>bridge=value},webUtils:{getPathForFile:()=>''}}},exports:{},Set,Array,Object,Promise});
 let updates=0,clears=0;
 const stopUpdates=bridge.onNotificationsChanged(()=>updates++),stopClear=bridge.onPetNotificationClear(()=>clears++);
 for(const fn of listeners.get('koko:notifications-changed'))fn({},null);
 for(const fn of listeners.get('koko:pet-notification-clear'))fn({},null);
 assert.equal(updates,1);assert.equal(clears,1);
 bridge.petNotificationDismiss('44444444-4444-4444-8444-444444444444');
 assert.deepEqual(sent,[['koko:pet-notice-dismiss','44444444-4444-4444-8444-444444444444']]);
 stopUpdates();stopClear();
 assert.equal(listeners.get('koko:notifications-changed').length,0);
 assert.equal(listeners.get('koko:pet-notification-clear').length,0);
});


test('approved notification history shows only all/unread filters while keeping related records navigation',()=>{
  const pages=read('src/workspace/Pages.tsx');
  const workspace=read('src/Workspace.tsx');
  const filter=pages.match(/function NoticeListFilter\(\)\{([\s\S]*?)\n\}/);
  assert.ok(filter,'NoticeListFilter must exist');
  assert.match(filter[1],/setNoticeView\('all'\)/);
  assert.match(filter[1],/setNoticeView\('unread'\)/);
  assert.doesNotMatch(filter[1],/관련 기록|setNoticeView\('related'\)/);
  assert.match(pages,/koko-notifications koko-notification-history/);
  assert.match(pages,/className="koko-notice-time"/);
  assert.match(pages,/function RelatedRecordsPage\(/);
  assert.match(workspace,/related/);
});

// The backend detail payload omits the list-only related_document_count field.
test('detail notification contract does not require list-only related_document_count',()=>{
 const model=read('src/workspace/model.ts');
 assert.match(model,/interface NoticeDetail extends Omit<Notice,'related_document_count'>/);
 assert.match(model,/source_document:NoticeDocument;related_documents:NoticeDocument\[\]/);
});
