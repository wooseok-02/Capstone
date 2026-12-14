'use strict';
// KOKO document APIs — desktop/main-process only. Never expose tokens or signed URLs to renderer.
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { validateBaseUrl } from './oauth-utils';
const MAX_SIZE = 100 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function requireUuid(value, name='ID') { if(typeof value!=='string'||!UUID_RE.test(value)) throw Error(name+'가 올바르지 않습니다.'); return value; }
function requireVersion(version) {if(!Number.isInteger(version)||version<1)throw Error('문서 버전이 올바르지 않습니다.'); return version;}

const SKIP_DIRS = new Set(['node_modules','.git','.next','dist','.venv','venv']);

function cleanRelative(input) {
  if (typeof input !== 'string' || !input || input.startsWith('/') || input.includes('\\') || input.includes('\0')) throw Error('잘못된 제외 경로입니다.');
  const parts = input.split('/');
  if (parts.some(p=>!p || p === '.' || p === '..' || /[<>:"|?*]/.test(p) || /[. ]$/.test(p))) throw Error('잘못된 제외 경로입니다.');
  return parts.join('/').normalize('NFC');
}
function isExcluded(relative, exclusions) { return exclusions.some(e => relative === e || relative.startsWith(e+'/')); }
function scanFolder(root, { limit = 5000, maxDepth = 12 } = {}) {
  const absolute = path.resolve(root); let count=0, truncated=false;
  function scan(dir, depth) {
    const node: {name:string;kind:string;children:any[];error?:string} = { name:path.basename(dir), kind:'folder', children:[] };
    if (depth >= maxDepth) { truncated=true; return node; }
    let entries; try { entries=fs.readdirSync(dir,{withFileTypes:true}); }
    catch { node.error='읽기 권한이 없습니다'; return node; }
    entries.sort((a,b)=>Number(b.isDirectory())-Number(a.isDirectory())||a.name.localeCompare(b.name,'ko'));
    for(const entry of entries) {
      if(count>=limit) {truncated=true;break;}
      if(entry.isSymbolicLink() || entry.name.startsWith('.') || (entry.isDirectory() && SKIP_DIRS.has(entry.name)))continue;
      if(!entry.isDirectory() && !entry.isFile())continue;
      // Ignore office and editor temporary files, not Korean filenames.
      if(entry.isFile() && (/^~\$/.test(entry.name.slice(0,2)) || /\.(?:tmp|swp|part)$/i.test(entry.name)))continue;
      count++;
      if(entry.isDirectory())node.children.push(scan(path.join(dir,entry.name),depth+1));
      else node.children.push({name:entry.name,kind:'file'});
    }
    return node;
  }
  const rootStat=fs.lstatSync(absolute);
  if(!rootStat.isDirectory()||rootStat.isSymbolicLink())throw Error('실제 폴더만 선택할 수 있습니다.');
  const tree=scan(absolute,0);return {root:absolute,tree,count,truncated};
}
function fileListFromTree(tree, exclusions) {
  const out=[], seen=new Set();
  const walk=(node,parents=[])=>{
    const names=[...parents,node.name]; const relative=names.slice(1).join('/').normalize('NFC');
    if(relative && isExcluded(relative, exclusions))return;
    if(node.kind==='file'){
      if(seen.has(relative))throw Error('한글 경로 NFC 정규화 충돌: '+relative);
      seen.add(relative);out.push(relative);
    }
    for(const child of node.children||[])walk(child,names);
  };walk(tree);return out;
}
function safeFilePath(root,relative) {
  const cleaned=cleanRelative(relative),rootPath=path.resolve(root);
  // The remote path is NFC; disk entries may use NFD. Resolve disk names without changing them.
  let current=rootPath;
  for(const segment of cleaned.split('/')){
    const names=fs.readdirSync(current);
    const matches=names.filter(name=>name.normalize('NFC')===segment);
    if(matches.length>1)throw Error('서로 다른 파일이 동일한 한글 경로로 정규화됩니다: '+cleaned);
    if(matches.length===0){const error=new Error('로컬 원본이 없습니다: '+cleaned);error.code='ENOENT';throw error;}
    current=path.join(current,matches[0]);
    const stat=fs.lstatSync(current);
    if(stat.isSymbolicLink())throw Error('심볼릭 링크 경로는 업로드할 수 없습니다.');
  }
  if(!current.startsWith(rootPath+path.sep))throw Error('폴더 범위를 벗어난 파일입니다.');
  const stat=fs.lstatSync(current);if(!stat.isFile())throw Error('원본 파일이 아닙니다.');
  return {abs:current,stat,relative:cleaned};
}
function signature(stat){return `${stat.size}|${stat.mtimeMs}`;}
function changedFileError(){const e=Error('업로드 중 파일이 변경되었습니다.');e.code='FILE_CHANGED';return e;}
function responseStatusOK(status){return ['uploaded','processing','ready'].includes(status);}
async function sha256File(file){const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);return hash.digest('hex');}
function statusFrom(item){return item.status || item.latest_version?.status || item.latest?.status || item.current_version?.status || ''}
function getFolderRows(data){if(Array.isArray(data))return data;for(const key of ['folders','items','results'])if(Array.isArray(data?.[key]))return data[key];throw Error('서버의 폴더 목록 응답 구조를 확인해야 합니다.');}
function safeDownloadUrl(data,baseUrl){const raw=typeof data==='string'?data:(data?.download_url||data?.url);if(typeof raw!=='string')throw Error('서버가 원본 다운로드 URL을 반환하지 않았습니다.');const url=new URL(raw);const api=new URL(validateBaseUrl(baseUrl));const local=['127.0.0.1','localhost'].includes(url.hostname)&&api.hostname===url.hostname&&api.protocol==='http:';if(url.protocol!=='https:'&&!(local&&url.protocol==='http:'))throw Error('HTTPS 다운로드 URL만 허용합니다.');if(url.username||url.password)throw Error('올바르지 않은 다운로드 URL입니다.');return url.toString();}
function getRows(data){if(Array.isArray(data))return data;for(const key of ['documents','items','results'])if(Array.isArray(data?.[key]))return data[key];throw Error('서버의 문서 목록 응답 구조를 확인해야 합니다.');}

class DocumentService {
  baseUrl: string;
  accessToken: string;
  getAccessToken: (()=>Promise<string>) | null;
  fetch: typeof fetch;
  userData: string;
  onProgress: (event:any)=>void;
  refreshAccessToken: (()=>Promise<unknown>) | null;
  devicePath: string;
  constructor({baseUrl,accessToken,getAccessToken=null,fetchImpl=globalThis.fetch,userData,accountKey='default',onProgress=(_state?: any)=>{},refreshAccessToken=null}) {
    this.baseUrl=validateBaseUrl(baseUrl);this.accessToken=accessToken;this.getAccessToken=getAccessToken;
    this.fetch=fetchImpl;this.userData=userData;this.onProgress=onProgress;this.refreshAccessToken=refreshAccessToken;
    this.devicePath=path.join(userData,'koko-device-'+crypto.createHash('sha256').update(String(accountKey)).digest('hex').slice(0,18)+'.json');
  }
  async json(method: string,suffix: string,data?: any){
    const url=this.baseUrl+suffix;
    for(let attempt=0;attempt<2;attempt++){
      const bearer=this.getAccessToken?await this.getAccessToken():this.accessToken;
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
      try{
        const response=await this.fetch(url,{method,headers:{'Accept':'application/json','Authorization':'Bearer '+bearer,...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data!==undefined?JSON.stringify(data):undefined,signal:controller.signal,redirect:'error'});
        const content=response.status===204?null:await response.json().catch(()=>null);
        if(response.status===401&&attempt===0&&this.refreshAccessToken){await this.refreshAccessToken();continue;}
        if(!response.ok){const detail=content?.detail;const message=typeof detail==='string'?detail:typeof detail?.message==='string'?detail.message:`서버 오류 HTTP ${response.status}`;const error=new Error(message);error.status=response.status;error.detail=detail;throw error;}
        return content;
      }finally{clearTimeout(timeout);}
    }
    throw Error('재로그인이 필요합니다.');
  }
  async storedDeviceId() {
    try {const data=JSON.parse(await fsp.readFile(this.devicePath,'utf8'));return typeof data.device_id==='string'&&UUID_RE.test(data.device_id)?data.device_id:null;} catch {return null;}
  }
  async ensureDevice(deviceName='내 Windows PC') {
    try {const obj=JSON.parse(await fsp.readFile(this.devicePath,'utf8'));if(typeof obj.device_id==='string'&&obj.device_id)return obj.device_id;} catch{}
    const data=await this.json('POST','/api/v1/devices',{device_name:deviceName});
    if(typeof data?.device_id!=='string')throw Error('기기 ID 응답이 없습니다.');
    // atomic-ish: write a temporary file then rename, avoid losing ID in normal restarts
    const temp=this.devicePath+'.tmp';await fsp.writeFile(temp,JSON.stringify({device_id:data.device_id}),{mode:0o600});await fsp.rename(temp,this.devicePath);return data.device_id;
  }
  async registerFolder(root,deviceId){
    try {return await this.json('POST','/api/v1/folders',{device_id:deviceId,folder_name:path.basename(root),local_path:root});}
    catch(e){if(e.status===409&&typeof e.detail?.folder_id==='string')return{folder_id:e.detail.folder_id,duplicate:true};throw e;}
  }
  async setExclusions(folderId,excludedPaths){return this.json('PUT',`/api/v1/folders/${encodeURIComponent(folderId)}/exclusions`,{excluded_paths:excludedPaths});}
  async uploadOne({root,relative,folderId,deviceId}){
    const clean=cleanRelative(relative);
    if(/\.(?:hwp|hwpx|mp4)$/i.test(clean)){const e=Error('현재 지원하지 않는 문서 형식입니다 (HWP/HWPX/MP4). DOCX 파일은 업로드할 수 있습니다.');e.status=422;e.stage='validation';throw e;}
    let attempts=0;
    while(attempts<3){
      attempts++;
      const {abs,stat}=safeFilePath(root,clean);
      if(stat.size>MAX_SIZE){const error=Error('100MB 초과 파일은 업로드할 수 없습니다.');error.status=413;error.stage='validation';throw error;}
      const initial=signature(stat);
      let stage='hash',reg=null;
      const ensureUnchanged=()=>{if(signature(fs.statSync(abs))!==initial)throw changedFileError();};
      try{
        const hash=await sha256File(abs);
        ensureUnchanged();
        stage='register';
        reg=await this.json('POST','/api/v1/documents',{folder_id:folderId,device_id:deviceId,relative_path:clean,file_name:path.basename(abs),file_size:stat.size,sha256:hash,modified_at:stat.mtime.toISOString()});
        if(!reg?.document_id || !reg?.version)throw Error('문서 등록 응답에 ID 또는 version이 없습니다.');
        ensureUnchanged();
        const finish=async()=>{
          stage='complete';ensureUnchanged();
          // A transient failure after the R2 PUT only retries the completion request.
          let complete;
          try{complete=await this.json('POST',`/api/v1/documents/${encodeURIComponent(reg.document_id)}/upload-complete`,{version:reg.version});}
          catch(e){if(e.status===401||e.status===408||e.status===429||e.status>=500||!e.status){complete=await this.json('POST',`/api/v1/documents/${encodeURIComponent(reg.document_id)}/upload-complete`,{version:reg.version});}else throw e;}
          const status=complete?.status;
          if(!responseStatusOK(status)){const e=Error('업로드 완료 통지에서 실패 상태가 반환되었습니다: '+(status||'없음'));e.statusValue=status;e.error_code=complete?.error_code;e.stage=status==='processing_failed'?'analysis':status==='upload_failed'?'put':'complete';throw e;}
          return {document_id:reg.document_id,version:reg.version,status,skipped:false,signature:initial,relative_path:clean};
        };
        if(reg.upload_url===null){
          if(reg.status==='uploaded')return {...await finish(),skipped:true};
          if(['ready','processing'].includes(reg.status))return {document_id:reg.document_id,version:reg.version,status:reg.status,skipped:true,signature:initial,relative_path:clean};
          const e=Error('업로드 URL 없이 실패 또는 알 수 없는 상태를 받았습니다: '+(reg.status||'없음'));e.statusValue=reg.status;e.stage=reg.status==='processing_failed'?'analysis':'register';throw e;
        }
        if(typeof reg.upload_url!=='string')throw Error('업로드 URL이 없습니다.');
        const url=new URL(reg.upload_url),base=new URL(this.baseUrl);
        const allowDev=base.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)&&url.hostname===base.hostname;
        if(url.protocol!=='https:'&&!allowDev)throw Error('보안 연결(HTTPS) 업로드 URL만 허용합니다.');
        if(url.username||url.password)throw Error('올바르지 않은 업로드 URL입니다.');
        const headers={...(reg.upload_headers||{})};
        if(Object.keys(headers).some(k=>k.toLowerCase()==='authorization'))throw Error('스토리지 업로드에 인증 토큰을 보낼 수 없습니다.');
        // openAsBlob streams from disk, and provides a known Content-Length (no chunked transfer).
        if(!Object.keys(headers).some(k=>k.toLowerCase()==='content-length'))headers['Content-Length']=String(stat.size);
        stage='put';ensureUnchanged();
        const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),120000);
        try{
          const blob=await fs.openAsBlob(abs);
          const upload=await this.fetch(url.toString(),{method:'PUT',headers,body:blob,signal:controller.signal,redirect:'error'});
          if(!upload.ok){const e=Error('스토리지 업로드 실패 (HTTP '+upload.status+')');e.status=upload.status;throw e;}
        }finally{clearTimeout(timeout);}
        return await finish();
      }catch(error){
        error.stage=error.stage||stage;
        if(reg){error.document_id=reg.document_id;error.version=reg.version;}
        if(error.statusValue==='upload_failed'&&attempts<2)continue;
        if(error.code==='FILE_CHANGED'&&attempts<3)continue;
        if(error.code==='FILE_CHANGED'&&attempts===3)throw error;
        if(stage!=='put'||attempts>=2)throw error;
        const retryable=!error.status||[408,429,500,502,503,504].includes(error.status);
        if(!retryable)throw error;
        // A failed R2 transfer needs a fresh POST /documents and signed URL.
      }
    }
    throw changedFileError();
  }
  async getDocument(documentId){
    if(!/^[0-9a-f-]{36}$/i.test(String(documentId)))throw Error('문서 ID 오류');
    return this.json('GET',`/api/v1/documents/${encodeURIComponent(documentId)}`);
  }
  async retryProcessing(documentId,version){
    if(!/^[0-9a-f-]{36}$/i.test(String(documentId)) || !Number.isInteger(Number(version)) || Number(version)<1)throw Error('문서 버전 또는 ID 오류');
    return this.json('POST',`/api/v1/documents/${encodeURIComponent(documentId)}/upload-complete`,{version:Number(version)});
  }
  async retryFailed(folderId){requireUuid(folderId,'폴더 ID');const reply=await this.json('POST',`/api/v1/folders/${folderId}/retry-failed`);if(!Array.isArray(reply?.reprocessing)||!Array.isArray(reply?.reupload_required))throw Error('전체 재시도 API 응답 배열이 예상과 다릅니다. 최신 backend/docs/API.md를 확인하세요.');return reply;}
  async deleteDocument(documentId){requireUuid(documentId,'문서 ID');return this.json('DELETE',`/api/v1/documents/${documentId}`);}
  async listFolders(){return this.json('GET','/api/v1/folders');}
  async getFolder(folderId){if(!/^[0-9a-f-]{36}$/i.test(String(folderId)))throw Error('folder_id 오류');return this.json('GET',`/api/v1/folders/${encodeURIComponent(folderId)}`);}
  async getDownloadUrl(documentId,version=null){
    requireUuid(documentId,'문서 ID');
    if(version!==null)requireVersion(version);
    // VersionRequest is a JSON request body in the 2026-11-29 OpenAPI contract.
    return this.json('POST',`/api/v1/documents/${documentId}/download-url`,version===null?{}:{version});
  }
  async getLocation(documentId,deviceId){requireUuid(documentId,'문서 ID');requireUuid(deviceId,'기기 ID');return this.json('GET',`/api/v1/documents/${documentId}/locations/${deviceId}`);}
  async putLocation(documentId,deviceId,{localPath,version=null,sha256=null}){
    requireUuid(documentId,'문서 ID');requireUuid(deviceId,'기기 ID');if(typeof localPath!=='string'||!path.isAbsolute(localPath))throw Error('로컬 경로가 올바르지 않습니다.');
    if(version!==null)requireVersion(version);if(sha256!==null&&!/^[a-f0-9]{64}$/i.test(sha256))throw Error('SHA-256이 올바르지 않습니다.');
    return this.json('PUT',`/api/v1/documents/${documentId}/locations/${deviceId}`,{local_path:localPath,version,sha256});
  }
  async requestRescan(folderId,deviceId){requireUuid(folderId,'폴더 ID');requireUuid(deviceId,'기기 ID');return this.json('POST',`/api/v1/folders/${folderId}/rescan`,{device_id:deviceId});}
  async listNotifications({limit=20,offset=0,unreadOnly=false}={}){
    if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(offset)||offset<0||typeof unreadOnly!=='boolean')throw Error('알림 조회 조건이 올바르지 않습니다.');
    const data=await this.json('GET',`/api/v1/notifications?limit=${limit}&offset=${offset}&unread_only=${unreadOnly}`);
    if(!Array.isArray(data?.notifications)||!Number.isInteger(data.total_count)||!Number.isInteger(data.unread_count))throw Error('알림 API 응답 형식이 명세와 다릅니다.');
    return data;
  }
  async getNotification(notificationId){requireUuid(notificationId,'알림 ID');const data=await this.json('GET',`/api/v1/notifications/${notificationId}`);if(!data||!Array.isArray(data.related_documents)||!data.source_document)throw Error('알림 상세 응답 형식이 명세와 다릅니다.');return data;}
  async markNotificationRead(notificationId){requireUuid(notificationId,'알림 ID');const data=await this.json('PATCH',`/api/v1/notifications/${notificationId}/read`);if(data?.notification_id!==notificationId||data.is_read!==true)throw Error('읽음 처리 응답이 올바르지 않습니다.');return data;}
  async searchDocuments(query,topK=10){
    if(typeof query!=='string'||!query.trim()||query.length>2000||!Number.isInteger(topK)||topK<1||topK>50)throw Error('검색 조건이 올바르지 않습니다.');
    const data=await this.json('POST','/api/v1/search',{query:query.trim(),top_k:topK});
    if(!Array.isArray(data?.results))throw Error('AI 검색 응답 형식이 명세와 다릅니다.');
    return data;
  }

  async listDocuments(folderId){
    const all=[];let offset=0;
    for(let page=0;page<1000;page++){
      const result=await this.json('GET',`/api/v1/folders/${encodeURIComponent(folderId)}/documents?limit=500&offset=${offset}`);
      const rows=getRows(result);all.push(...rows);if(rows.length<500)break;offset+=rows.length;
    }
    return all;
  }
  async run({root,tree,exclusions,deviceName,existingId=null,single=false,confirmedServerExclusions=null}){
    const clean=[...new Set(exclusions.map(cleanRelative))];const selected=fileListFromTree(tree,clean);
    const errors=[];const successful=[];let sent=0;let uploaded=0;this.onProgress({stage:'device',sent,selected:selected.length,failed:0});
    const deviceId=await this.ensureDevice(deviceName);
    const folder=existingId?{folder_id:existingId,duplicate:true}:await this.registerFolder(root,deviceId);let folderId=folder.folder_id;
    if(!folderId)throw Error('folder_id가 없습니다.');
    if(folder.duplicate){
      // Never overwrite unknown exclusions after 409. Only a verified prior state can be replaced.
      let previous;
      try{previous=await this.getFolder(folderId)}catch(e){if(e.status===404){const replacement=await this.registerFolder(root,deviceId);if(replacement.duplicate)throw Error('기존 폴더의 제외 설정을 확인할 수 없습니다.');folderId=replacement.folder_id;}else throw e;}
      if(previous&&!Array.isArray(previous.excluded_paths))throw Error('기존 폴더 제외 목록을 확인할 수 없습니다.');
      if(previous){
        if(!Array.isArray(confirmedServerExclusions))throw Error('기존 폴더의 제외 설정을 확인한 뒤 다시 업로드해 주세요.');
        const actual=[...new Set(previous.excluded_paths.map(cleanRelative))].sort();
        const confirmed=[...new Set(confirmedServerExclusions.map(cleanRelative))].sort();
        if(JSON.stringify(actual)!==JSON.stringify(confirmed))throw Error('서버 제외 설정이 변경되었습니다. 폴더를 다시 선택해 확인해 주세요.');
      }
    }
    if(folder.duplicate && confirmedServerExclusions?.some(p=>selected.some(rel=>isExcluded(rel,[p]))))throw Error('서버 제외 경로입니다.');
    if(!folder.duplicate&&!single)await this.setExclusions(folderId,clean);
    for(const relative of selected){
      this.onProgress({stage:'uploading',relative,sent,selected:selected.length,failed:errors.length});
      try{const result=await this.uploadOne({root,relative,folderId,deviceId});if(!result.skipped)uploaded++;successful.push({relative_path:relative,document_id:result.document_id,version:result.version,status:result.status,signature:result.signature});}
      catch(e){errors.push({relative_path:relative,error:String(e.message||e).slice(0,200),stage:e.stage||'register',status:e.statusValue||'upload_failed',error_code:e.error_code||null,document_id:e.document_id||null,version:e.version||null,retryable:e.status!==413&&e.status!==422})}
      sent++;this.onProgress({stage:'uploading',relative,sent,selected:selected.length,failed:errors.length});
    }
    let documents=[];let statusError=null;
    try{documents=await this.listDocuments(folderId)}catch(e){statusError=e.message}
    const ready=documents.filter(x=>statusFrom(x)==='ready').length;
    const failed=documents.filter(x=>['upload_failed','processing_failed'].includes(statusFrom(x))).length;
    const pending=documents.filter(x=>['upload_pending','uploaded','processing'].includes(statusFrom(x))).length;
    return {folderId,deviceId,selected:selected.length,excluded:exclusions.length,sent,uploaded,successful,uploadErrors:errors,documents,ready,failed,pending,statusError};
  }
}
export {DocumentService,scanFolder,fileListFromTree,cleanRelative,isExcluded,safeFilePath,sha256File,requireUuid,requireVersion,statusFrom,getRows,getFolderRows,safeDownloadUrl,signature,responseStatusOK};
