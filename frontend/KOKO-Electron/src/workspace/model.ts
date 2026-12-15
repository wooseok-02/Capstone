/** All renderer state contracts are typed. The Electron Main process remains authoritative
 * for authentication, upload sessions, filesystem operations, and cloud mutations. */
export type Page = 'home'|'manage'|'folders'|'progress'|'result'|'history'|'detail'|'search'|'related'|'settings';
export type FileStatus = 'ready'|'processing'|'uploaded'|'upload_failed'|'processing_failed'|'pending'|'excluded'|'hashing'|'uploading'|'demo_only'|string;
export interface TreeNode {name:string;kind:'folder'|'file';children?:TreeNode[];error?:string}
export interface ScanResponse {warning?:string;token:string;single:boolean;registered:boolean;root:string;path:string;tree:TreeNode;truncated:boolean;count:number;excludedPaths?:string[];exclusionsWarning?:string|null}
export interface ProgressEvent {stage?:string;relative_path?:string;path?:string;selected?:number;sent?:number;failed?:number;completed?:number;total?:number;current?:number;status?:string;[key:string]:unknown}
export interface DocumentRow {folder_id?:string;document_id?:string;id?:string;relative_path:string;file_name?:string;status?:FileStatus;latest_version?:number|{version?:number;status?:FileStatus};version?:number;error?:string;error_code?:string;retryable?:boolean;stage?:string;[key:string]:unknown}
export interface UploadResult {excluded?:DocumentRow[];folderId?:string;selected?:number;sent?:number;successful?:DocumentRow[];uploadErrors?:DocumentRow[];skipped?:DocumentRow[];autoSyncEnabled?:boolean;autoSyncWarning?:string;[key:string]:unknown}
export interface UploadSession {running:boolean;progress:ProgressEvent|null;result:UploadResult|null;error:string|null;uploadErrors?:DocumentRow[];failedFolderId?:string|null;startedAt?:number|null;finishedAt?:number|null}
export interface FolderSummary {id:string;name:string;status?:string;created_at?:string|null}
export interface Overview {demoMode?:boolean;connected?:boolean;folders?:FolderSummary[];folderId?:string|null;documents?:DocumentRow[];documentError?:string|null;hasActualData?:boolean}
export interface Notice {relationship_type?:string;notification_id:string;is_read:boolean;title:string|null;bubble_message?:string|null;source_device_id?:string|null;created_at:string;related_document_count:number}
export interface NoticePage {notifications:Notice[];total_count:number;unread_count:number}
export interface NoticeDocument {relationship_type?:'conflict'|'similar'|'duplicate'|null;document_id:string;file_name:string;version:number;connection_reason?:string;source_excerpt?:string|null;related_excerpt?:string|null}
export interface NoticeDetail extends Omit<Notice,'related_document_count'> {source_document:NoticeDocument;related_documents:NoticeDocument[]}
export interface SearchHit {document_id:string;folder_id?:string;file_name:string;relative_path:string;version:number;chunk_id?:string;snippet?:string;score?:number}
export interface SearchResponse {results:SearchHit[]}
export interface SyncFolder {folderId:string;name:string;connected:boolean;watching?:boolean;synced?:number;autoUploads?:number;lastScan?:number|string;lastError?:string;failed?:{relative:string}[];missing?:string[];deleteEnabled?:boolean}
export interface SyncResponse {folders:SyncFolder[];demoMode?:boolean}
export interface LocalAvailability {available:boolean;reason?:string|null}
export interface LocalAction {opened?:boolean;reason?:string|null}
export interface DownloadResult {saved?:boolean;fileName?:string;locationUpdated?:boolean;cancelled?:boolean}
export interface RetryResult {cancelled?:boolean;mode?:string;result?:DocumentRow;completed?:DocumentRow[];failed?:DocumentRow[];reprocessing?:unknown[];reupload_required?:unknown[]}
export function nodePaths(tree:TreeNode): {relative:string;node:TreeNode;depth:number}[] {
  const rows:{relative:string;node:TreeNode;depth:number}[]=[];
  function walk(node:TreeNode,parents:string[],depth:number) {
    const relative=parents.join('/').normalize('NFC');
    rows.push({relative,node,depth});
    for(const child of node.children||[])walk(child,[...parents,child.name],depth+1);
  }
  walk(tree,[],0);return rows;
}
export function isExcluded(relative:string,exclusions:ReadonlySet<string>):boolean {
  for(const excluded of exclusions)if(relative===excluded||relative.startsWith(excluded+'/'))return true;
  return false;
}
export function statStatus(row:DocumentRow):string {
  if(row.status)return row.status;
  const version=row.latest_version;
  return version&&typeof version==='object' ? version.status||'pending':'pending';
}
export function rowVersion(row:DocumentRow):number|undefined {
  const candidate=typeof row.latest_version==='number'?row.latest_version:row.latest_version&&typeof row.latest_version==='object'?row.latest_version.version:row.version;
  return typeof candidate==='number'&&Number.isInteger(candidate)&&candidate>0?candidate:undefined;
}
export function counts(rows:DocumentRow[]) {
  let ready=0,processing=0,failed=0,uploaded=0,excluded=0;
  for(const row of rows){const s=statStatus(row);if(s==='ready')ready++;else if(['upload_pending','uploaded','processing'].includes(s))processing++;else if(['upload_failed','processing_failed'].includes(s))failed++;else if(s==='excluded')excluded++;
    if(['ready','uploaded','processing','processing_failed'].includes(s))uploaded++;
  }
  return {total:rows.length,ready,processing,failed,uploaded,excluded};
}
export function labelStatus(status:string){return ({ready:'AI 분석 완료',uploaded:'원본 업로드 완료 · AI 분석 대기',processing:'AI 분석 중',upload_failed:'파일 업로드 실패',processing_failed:'AI 분석 실패',excluded:'제외',upload_pending:'업로드 대기',pending:'대기',hashing:'해시 계산 중',uploading:'파일 업로드 중',demo_only:'시연 예시'} as Record<string,string>)[status]||status||'대기';}
export function stringifyError(err:unknown):string {return err instanceof Error ? err.message : String(err);}
/** Examples ONLY: never returned by a live API. 83 rows exercise 11 pagination pages. */
const demoTitles = [
  '회의록과 요구사항 정의서가 연결되었어요','사용자 설문 결과에 핵심 인사이트가 있어요',
  '요구사항에서 중복 항목이 감지되었어요','DB 설계와 관련된 기록을 발견했어요',
  '로그인 설계 관련 기록을 찾았어요','관련 기록 연결이 업데이트되었어요',
  '프로젝트 기획과 관련된 기록이 있어요','기존 회의록과 연결된 내용이 있어요'
];
export const DEMO_NOTICES:Notice[]=Array.from({length:83},(_,i)=>({
  relationship_type:["similar","conflict","duplicate"][i%3],
  notification_id:`demo-n${i+1}`,title:demoTitles[i%demoTitles.length],
  bubble_message:'비슷한 기록을 발견했어요! (시연용)',is_read:!(i<3||(i>=5&&i<=80&&i%5===0)),
  created_at:new Date(Date.UTC(2026,11,4,1,30)-i*60*60_000).toISOString(),
  related_document_count:i%3===0?2:1
}));
export const DEMO_DOCUMENTS:DocumentRow[]=[{relative_path:'기획/MVP 기획안.md',file_name:'MVP 기획안.md',status:'demo_only'}, {relative_path:'회의록/3차 회의록.md',file_name:'3차 회의록.md',status:'demo_only'},{relative_path:'리서치/사용자 설문.txt',file_name:'사용자 설문.txt',status:'demo_only'}];

export function mergeResults(documents:DocumentRow[],session:UploadSession){
 const map=new Map<string,DocumentRow>()
 const put=(row:DocumentRow)=>{
 const key=JSON.stringify([row.folder_id||session.result?.folderId,row.relative_path.normalize('NFC')])
 const prev=map.get(key)
 if(prev&&row.document_id&&prev.document_id===row.document_id&&(rowVersion(prev)||0)>(rowVersion(row)||0))return
 map.set(key,row)
 }
 for(const row of session.result?.excluded||[])put(row)
 for(const row of session.uploadErrors||[])put(row)
 for(const row of session.result?.uploadErrors||[])put(row)
 for(const row of session.result?.successful||[])put(row)
 for(const row of documents)put(row)
 return [...map.values()]
}
export function recommendations(hits:SearchHit[]){
 const best=new Map<string,SearchHit>()
 for(const h of hits){
 const k=h.document_id+'|'+h.version
 if(!best.has(k)||(best.get(k)?.score??-Infinity)<(h.score??-Infinity))best.set(k,h)
 }
 return [...best.values()].sort((a,b)=>(b.score??0)-(a.score??0)).slice(0,10)
}
export function overlaps(a:ScanResponse,b:ScanResponse){
 const norm=(p:string)=>p.normalize('NFC').replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()
 const x=norm(a.path),y=norm(b.path)
 return x===y||x.startsWith(y+'/')||y.startsWith(x+'/')||!(a.single&&b.single)&&norm(a.root)!==norm(b.root)&&(norm(a.root).startsWith(norm(b.root)+'/')||norm(b.root).startsWith(norm(a.root)+'/'))
}
