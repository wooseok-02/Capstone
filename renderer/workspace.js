'use strict';
// UI preview and guarded Electron integration. Demo values are never advertised as real server output.
const $=id=>document.getElementById(id);
const bridge=window.koko||null;
const sampleTree={name:'캡스톤 프로젝트',kind:'folder',children:[
{name:'기획',kind:'folder',children:['MVP 기획안.md','요구사항 정의서.md','기획 초안(구버전).md','기획 범위 정리.txt','프로젝트 일정.txt','기능 명세.md','요구사항 목록.csv','작업 우선순위.md'].map(name=>({name,kind:'file'}))},
{name:'회의록',kind:'folder',children:['3차 기획 회의록.md','전체 회의록(임시).md','디자인 회의록.md','1차 킥오프.md','2차 회의록.md','회의록 요약.txt','이슈 정리.md','회의 내용.txt'].map(name=>({name,kind:'file'}))},
{name:'리서치',kind:'folder',children:['사용자 설문 결과.txt','시장 리서치 자료.pdf','경쟁 서비스 분석(초안).pdf','레퍼런스 모음.md','페르소나 모음.md','경쟁사 비교.md','설문 문항.csv','인사이트 정리.txt'].map(name=>({name,kind:'file'}))},
{name:'임시자료',kind:'folder',children:['개발 참고자료.zip','테스트 데이터(일회성).csv','API_SPEC.csv','기능 검증.txt','컴포넌트 목록.md','릴리즈 체크.txt','개발 가이드.md','README.md'].map(name=>({name,kind:'file'}))}
]};
const seedNotices=[
{id:'n1',category:'related',title:'회의록과 요구사항 정의서가 연결되었어요',desc:'회의에서 논의한 내용이 요구사항 정의서에 반영된 것으로 보여요.',time:'오늘 14:58',file:'요구사항 정의서.md',folder:'캡스톤 프로젝트 / 기획',reasons:['3차 기획 회의록의 논의 결과와 핵심 기능 요구사항이 일치해요.','회의에서 확정한 기능 범위와 우선순위가 요구사항에 구체화되어 있어요.'],evidence:[['3차 기획 회의록.md','핵심 기능은 ① 기록 연결 추천, ② 알림 요약, ③ 중복 억제로 확정한다.'],['요구사항 정의서.md','[핵심 기능] 기록 연결 추천, 알림 요약, 중복 억제 기능을 필수로 제공한다.']]},
{id:'n2',category:'related',title:'사용자 설문 결과에 핵심 인사이트가 있어요',desc:'직접 확인하고 싶은 사용자 경험과 관련된 근거예요.',time:'오늘 13:21',file:'사용자 설문 결과.txt',folder:'캡스톤 프로젝트 / 리서치',reasons:['사용자가 알림을 직접 확인하고 싶다는 응답을 발견했어요.'],evidence:[['사용자 설문 결과.txt','작업을 방해하지 않고 직접 확인하게 하려는 설계의 근거예요.']]},
{id:'n3',category:'related',title:'요구사항에서 중복 항목이 감지되었어요',desc:'중복 억제와 관련된 요구사항을 확인해 주세요.',time:'오늘 11:07',file:'요구사항 정의서.md',folder:'캡스톤 프로젝트 / 기획',reasons:['알림의 중복 방지 관련 문구가 두 군데에서 반복돼요.'],evidence:[['요구사항 정의서.md','알림 중복 방지를 위한 조건을 확인한다.']]},
{id:'n4',category:'system',title:'기록이 나중에 보관함에 저장됐어요',desc:'사용자 설문 결과.txt가 나중에 보관함에 저장됐어요.',time:'어제 17:26',file:'사용자 설문 결과.txt',folder:'캡스톤 프로젝트 / 리서치'},
{id:'n5',category:'system',title:'파일이 새로 감지되었어요',desc:'연결된 폴더에서 새로운 파일을 발견했어요.',time:'어제 11:03',file:'3차 기획 회의록.md',folder:'캡스톤 프로젝트 / 회의록'},
{id:'n6',category:'related',title:'관련 기록 연결이 업데이트되었어요',desc:'3차 기획 회의록과 관련된 기록이 추가됐어요.',time:'11월 24일 15:20',file:'3차 기획 회의록.md',folder:'캡스톤 프로젝트 / 회의록'},
{id:'n7',category:'system',title:'알림 설정이 변경되었어요',desc:'새로운 기록 발견 알림을 켰어요.',time:'11월 24일 09:17',file:'',folder:'설정'},
{id:'n8',category:'system',title:'기록 요약이 완료되었어요',desc:'MVP 기획안.md의 핵심 내용을 정리했어요.',time:'11월 23일 18:05',file:'MVP 기획안.md',folder:'캡스톤 프로젝트 / 기획'}
];
let page='home',root={name:'',kind:'folder',children:[]},folderPath='',sampleMode=true,truncated=false;
let folderExclusionError='';let uploadStillRunning=false;let uploadRestored=false;
let desktopDemoMode=false;
let backendDataLoaded=false;
let backendDocs=[];
let backendFolderNames=[];
let overviewBusy=false;
let lastSeenFolderId=null;
let syncStates=[];
let syncRefreshing=false;
async function isDevDemo(){if(!bridge?.getAppMode)return false;try{return !!(await bridge.getAppMode()).demoMode}catch{return false}}
async function initAppMode(){desktopDemoMode=await isDevDemo();if(!desktopDemoMode&&bridge?.workspaceOverview){$('top-mode').textContent='실제 서버 모드 · 연결 확인 중';$('home-folders').textContent='—';$('home-label').textContent='서버 조회 전';$('home-ready').textContent='—';$('home-pending').textContent='—';$('home-failed').textContent='—';$('home-analysis').textContent='실제 API 응답을 확인 중입니다.';$('home-pct').textContent='—';$('recent-list').textContent='서버 문서 확인 중';$('sidebar-mode').textContent='실제 모드 · 서버 상태 확인 중';document.querySelector('#page-home .progress-circle').style.setProperty('--pct','0%');document.querySelector('.discovered .connection-card').textContent='실제 AI 추천 API 연동 대기 중입니다.';document.querySelector('#page-related .related-big').textContent='서버 추천 데이터 연동 대기 중입니다.';document.querySelector('.metric>p').textContent='서버 폴더 조회 대기 중';notices=[];$('notice-page-status').textContent='팀 알림 API 연결 중…';$('search-footnote').textContent='실제 API: 의미 검색 · 분석 완료된 문서의 청크·유사도 표시';renderNotices();}if(desktopDemoMode){$('dev-demo-banner').hidden=false;$('top-mode').textContent='개발용 시연 · 백엔드 연결 안 됨';$('sidebar-mode').textContent='개발용 UI 시연 · 실제 업로드 없음';$('progress-subtitle').textContent='실제 업로드나 AI 분석을 수행하지 않는 시뮬레이션입니다.';$('notice-refresh').hidden=true;$('semantic-search-submit').hidden=true;$('search-live-hint').textContent='DEMO: 예시 파일명을 검색합니다.';$('auth-open').textContent='실제 로그인은 npm start로 실행';$('auth-open').disabled=true;$('refresh-status').textContent='시연 결과 새로고침 불가';$('refresh-status').disabled=true;$('home-folders').textContent='2개 (예시)';$('home-label').textContent='샘플 분석 상태';$('home-analysis').textContent='샘플 수치 · 실제 AI 분석 없음';document.querySelector('.hero h2').textContent='기록 검색과 연결 추천 화면을 시연해 보세요.';document.querySelector('.metric>p').textContent='샘플 폴더 · 실제 감지 없음';document.querySelector('.progress-metrics>div:nth-child(2)>small').textContent='시연 처리';document.querySelector('.progress-metrics>div:nth-child(3)>small').textContent='애니메이션 진행';renderNotices();renderSearch();}}
let excluded=new Set();
let expanded=new Set(['']);
let notices=seedNotices.map((n,i)=>({...n,read:i>=3}));let noticeFilter='all',chosenNotice='n1',resultFilter='all',resultOpen=true;
let progressTimer=null,liveProgress=null,latestReal=null,realRows=[],demoDone=false,focus=false,toastTimer,lastTreePaint=0;
let statusTimer=null,statusCalls=0,statusRequestRunning=false,statusPollingStarted=0;
let noticePage=0;const NOTICE_PAGE_SIZE=10;
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusName=s=>({ready:'AI 분석 완료',uploaded:'업로드 완료 · 분석 대기',upload_pending:'업로드 대기',processing:'AI 분석 중',upload_failed:'업로드 실패',processing_failed:'분석 실패',demo_only:'시연 목록 · 업로드/분석 안 됨',excluded:'제외됨'}[s]||'상태 확인 중');
const isFailed=s=>['upload_failed','processing_failed'].includes(s);
const isPending=s=>['uploaded','upload_pending','processing'].includes(s);
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3500)}
function saveDemo(){try{localStorage.setItem('koko-v3-ui',JSON.stringify({read:notices.filter(n=>n.read).map(n=>n.id),focus}));}catch{}}
function loadDemo(){try{const saved=JSON.parse(localStorage.getItem('koko-v3-ui'));if(Array.isArray(saved?.read))notices.forEach(n=>n.read=saved.read.includes(n.id));focus=!!saved?.focus;}catch{}}
function go(name){if(!$("page-"+name))return;page=name;document.querySelectorAll('.page').forEach(el=>el.classList.toggle('active',el.id==='page-'+name));document.querySelectorAll('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.page===name));const label={home:'작업실',folders:'파일 감지',progress:'문서 업로드',result:'저장 결과',history:'알림 내역',detail:'알림 상세',related:'관련 기록',search:'기록 검색',settings:'설정'}; $('breadcrumb').textContent='나의 기록 공간   ›   '+label[name]; $('main').scrollTop=0;
 if(name==='folders')renderTree();if(name==='progress'){if(liveProgress)renderProgress(liveProgress);renderProgressTree();}if(name==='result')renderResults();if(name==='history'||name==='detail')renderNotices();if(name==='history'&&liveMode()&&!liveNotificationBusy)void refreshLiveNotifications({silent:true});if(name==='related'&&liveMode())renderLiveRelated();if(name==='search')renderSearch();if(name==='settings'){refreshConnection();void refreshSyncStatus();}}
function entries(){if(!root?.name)return [];const all=[];function rec(node,rel='',depth=0){all.push({node,rel,depth});for(const child of node.children||[])rec(child,(rel?rel+'/'+child.name:child.name).normalize('NFC'),depth+1)}rec(root);return all}
function isOff(rel){return Array.from(excluded).some(p=>rel===p||rel.startsWith(p+'/'))}
function totals(){const files=entries().filter(e=>e.node.kind==='file');return{included:files.filter(e=>!isOff(e.rel)).length,excluded:files.filter(e=>isOff(e.rel)).length,total:files.length}}
function setFolderCounts(){const c=totals();$('included-count').textContent=c.included;$('excluded-count').textContent=c.excluded;$('summary-total').textContent=c.included+'개 파일';$('summary-excluded').textContent=c.excluded+'개 파일';}
function toggleExclusion(rel){if(!rel)return;if(isOff(rel)){
  for(const e of [...excluded])if(e===rel||rel.startsWith(e+'/')||e.startsWith(rel+'/'))excluded.delete(e);
}else{for(const e of [...excluded])if(e.startsWith(rel+'/'))excluded.delete(e);excluded.add(rel);}renderTree();}
function renderTree(){
  const hasFolder=!!folderPath;
  $('folder-empty').hidden=hasFolder;$('folder-hero').hidden=!hasFolder;$('folder-grid').hidden=!hasFolder;
  if(!hasFolder){$('sidebar-folders').textContent='선택된 폴더 없음';return;}
  const only=$('only-excluded').checked;const el=$('file-tree');el.replaceChildren();for(const {node,rel,depth} of entries()){
  if(depth&&(!expanded.has(rel.split('/').slice(0,-1).join('/'))))continue;
  const off=isOff(rel);if(only&&!off)continue;
  const row=document.createElement('div');row.className='tree-row'+(off?' excluded':'');row.style.setProperty('--indent',depth);row.title=rel||node.name;
  const ex=document.createElement('button');ex.className='expand-btn';ex.textContent=node.kind==='folder'?(expanded.has(rel)?'⌄':'›'):' ';ex.disabled=node.kind!=='folder';ex.setAttribute('aria-label','폴더 펼치기/접기');ex.onclick=()=>{expanded.has(rel)?expanded.delete(rel):expanded.add(rel);renderTree()};
  const icon=document.createElement('span');icon.className='file-dot';icon.textContent=node.kind==='folder'?'▱':'▤';
  const name=document.createElement('span');name.className='row-name';name.textContent=node.name;
  row.append(ex,icon,name);if(node.kind==='file'&&/\.(?:hwp|hwpx|mp4)$/i.test(node.name)){const warn=document.createElement('small');warn.textContent='현재 미지원 형식';warn.className='unsupported-format';row.append(warn);}if(depth){const btn=document.createElement('button');btn.className='tree-action'+(off?'':' remove');btn.textContent=off?'↶ 복구':'× 제외';btn.onclick=()=>toggleExclusion(rel);row.append(btn);}el.append(row);
}setFolderCounts();}
function sampleResults(){const files=entries().filter(e=>e.node.kind==='file');let idx=0;return files.map(e=>({relative_path:e.rel,status:isOff(e.rel)?'excluded':(!sampleMode&&desktopDemoMode?'demo_only':(idx++<18?'ready':idx<=26?'processing':'processing_failed'))}))}
function currentResults(){return latestReal?realRows:backendDataLoaded?backendDocs:sampleResults()}
function summarizeRows(rows){return{uploaded:rows.filter(r=>['uploaded','processing','ready','processing_failed'].includes(r.status)).length,ready:rows.filter(r=>r.status==='ready').length,pending:rows.filter(r=>isPending(r.status)).length,failed:rows.filter(r=>isFailed(r.status)).length,excluded:rows.filter(r=>r.status==='excluded').length,total:rows.length}}
function fromServerRows(rows){return rows.map(r=>({document_id:r.document_id||r.id||null,relative_path:r.relative_path||r.file_name||r.name||'(파일명 없음)',status:r.status||r.current_version?.status||'',version:typeof r.latest_version==='number'?r.latest_version:null,error:r.error_code||r.current_version?.error_code||'',modified_at:r.modified_at||r.updated_at||r.created_at||''}))}
function dedupeRows(rows){const map=new Map();for(const r of rows)map.set(r.relative_path,r);return [...map.values()];}
function renderResults(){const rows=currentResults();const c=summarizeRows(rows);$('result-uploaded').textContent=c.uploaded+'개';const failedAction=$('retry-all');failedAction.hidden=desktopDemoMode||!bridge?.retryAllFailed||c.failed===0;$('result-ready').textContent=c.ready+'개';$('result-processing').textContent=c.pending+'개';$('result-failed').textContent=c.failed+'개';$('result-title').textContent=(latestReal||backendDataLoaded)?(c.pending?'AI 분석이 진행 중이에요':c.failed?'일부 문서 처리에 실패했어요':'AI 분석 최종 결과를 확인하세요'):desktopDemoMode&&!sampleMode?'폴더 내 파일 목록 확인 완료 (전송 없음)':'저장 처리 결과를 확인하세요 (시연)';$('result-subtitle').textContent=(latestReal||backendDataLoaded)?'업로드 완료 후에도 서버 AI 분석은 계속 진행될 수 있습니다.':desktopDemoMode&&!sampleMode?'실제 파일 이름만 확인했습니다. 서버 전송과 AI 분석은 일어나지 않았습니다.':'예시 데이터입니다. 실제 업로드나 AI 분석을 수행하지 않았습니다.';
  document.querySelectorAll('[data-result-filter]').forEach(b=>b.classList.toggle('active',b.dataset.resultFilter===resultFilter));const list=$('result-list');list.replaceChildren();const view=rows.filter(r=>resultFilter==='all'||resultFilter==='ready'&&r.status==='ready'||resultFilter==='pending'&&isPending(r.status)||resultFilter==='failed'&&isFailed(r.status)||resultFilter==='excluded'&&r.status==='excluded').sort((a,b)=>Number(isFailed(b.status))-Number(isFailed(a.status))||a.relative_path.localeCompare(b.relative_path,'ko'));if(!view.length){list.innerHTML='<p class="result-empty-text">해당 조건의 문서가 없어요.</p>';return;}
let lastGroup=null;
for(const r of view){
 const dir=r.relative_path.includes('/')?r.relative_path.split('/').slice(0,-1).join('/'):'폴더 루트';
 if(dir!==lastGroup){lastGroup=dir;const group=document.createElement('div');group.className='result-folder-label';group.textContent='▱  '+dir;list.append(group);}
 const row=document.createElement('div');row.className='result-row';const icon=document.createElement('span');icon.textContent=r.status==='ready'?'✓':isFailed(r.status)?'!':r.status==='excluded'?'×':r.status==='demo_only'?'○':'◷';icon.className='result-item-icon'+(isFailed(r.status)?' result-item-icon-failed':'');const name=document.createElement('span');name.textContent=r.relative_path;const label=document.createElement('small');label.textContent=statusName(r.status)+(r.error?' · '+r.error:'');if(isFailed(r.status))label.classList.add('bad');row.append(icon,name,label);
 if((latestReal||backendDataLoaded)&&r.document_id&&r.status==='ready'&&bridge?.downloadDocument){
   const actions=document.createElement('span');actions.className='doc-actions';
   if(!sampleMode&&folderPath&&bridge?.openLocalDocument){const open=document.createElement('button');open.textContent='내 PC에서 열기';open.onclick=async()=>{try{const result=await bridge.openLocalDocument(r.relative_path);if(result?.error)toast('파일 열기 실패: '+result.error)}catch(e){toast('파일 열기 실패: '+(e.message||e))}};actions.append(open)}
   const download=document.createElement('button');download.textContent='원본 내려받기';download.onclick=async()=>{try{const result=await bridge.downloadDocument({documentId:r.document_id,fileName:r.relative_path.split('/').pop(),version:r.version||null});if(result?.saved)toast('다운로드 완료: '+result.fileName)}catch(e){toast('다운로드 실패: '+(e.message||e))}};actions.append(download);row.append(actions);
 }
 if((latestReal||backendDataLoaded)&&bridge?.retryLocalFailed){
   let actions=row.querySelector('.doc-actions');if(!actions){actions=document.createElement('span');actions.className='doc-actions';row.append(actions)}
   if(r.document_id&&bridge?.documentDetail){const inspect=document.createElement('button');inspect.textContent='상세 상태';inspect.onclick=()=>showDocumentDetail(r);actions.append(inspect);}
   if(isFailed(r.status)&&(bridge?.retryDocument||bridge?.retryLocalFailed)){ const retry=document.createElement('button');retry.textContent='다시 시도';retry.disabled=r.retryable===false;retry.title=r.retryable===false?'원인이 해결되기 전까지 재시도할 수 없습니다.':'';retry.onclick=()=>retryServerDocument(r);actions.append(retry)}
 }
 list.append(row);}}
async function showDocumentDetail(row){
 const box=$('document-detail-body'),dialog=$('document-details');box.textContent='서버에서 상태를 확인하고 있습니다…';dialog.showModal();
 try{
   const info=await bridge.documentDetail(row.document_id);
   const detail=info?.versions?.[0]||{};
   const state=detail.status||info.status||row.status;
   const version=info.latest_version||detail.version||row.version||'—';
   box.textContent=`파일: ${row.relative_path}\n문서 ID: ${row.document_id}\n상태: ${statusName(state)} (${state||'정보 없음'})\n버전: ${version}\n오류 코드: ${detail.error_code||info.error_code||row.error||'없음'}\n\nAI 분석 완료는 서버가 ready 상태를 반환한 경우에만 표시됩니다.`;
 }catch(e){box.textContent='상세 상태 조회 실패: '+(e.message||e)}
}
async function retryServerDocument(row){
 const folderId=latestReal?.folderId||lastSeenFolderId;
 if(!folderId){toast('먼저 폴더를 다시 선택한 후 상태를 새로고침해 주세요.');return;}
 try{const result=row.document_id?await bridge.retryDocument({folderId,documentId:row.document_id}):await bridge.retryLocalFailed({folderId,relativePath:row.relative_path});
  if(result?.cancelled)return;
  toast(result?.mode==='reprocess'?'AI 재분석 요청을 보냈습니다.':'파일 재업로드 요청이 완료됐습니다.');
  await restoreUploadSession();await refreshStatus();
 }catch(e){toast('재시도 실패: '+(e.message||e));}
}
function renderSyncStatus(){
 const panel=$('auto-sync-status');if(!panel)return;panel.replaceChildren();
 if(desktopDemoMode){panel.textContent='개발용 시연: 자동 감지와 실제 서버 업로드를 실행하지 않습니다.';return;}
 if(!syncStates.length){panel.textContent='자동 동기화 중인 폴더가 없습니다. 파일 감지 → 저장 시작 → "업로드 + 이 폴더 자동 동기화"를 선택하면 활성화됩니다.';return;}
 for(const item of syncStates){
  const card=document.createElement('div');card.className='sync-folder';
  const heading=document.createElement('strong');heading.textContent='▱ '+item.name+' · '+(!item.connected?'연결 안 됨 · 재확인 대기':item.watching?'실시간 감시 + 주기 확인':'주기 확인');card.append(heading);
  const meta=document.createElement('small');meta.textContent=`동기화 기록 ${item.synced}개 · 자동 업로드 ${item.autoUploads}개 · 마지막 검사 ${item.lastScan?new Date(item.lastScan).toLocaleString('ko-KR'):'시작 전'}`;card.append(meta);
  if(item.lastError){const e=document.createElement('small');e.className='sync-warning';e.textContent='검사 실패: '+item.lastError;card.append(e)}
  if(item.failed?.length){const e=document.createElement('small');e.className='sync-warning';e.textContent='실패 '+item.failed.length+'개: '+item.failed.slice(0,2).map(x=>x.relative).join(', ')+' · 다시 검사 버튼으로 재시도 가능';card.append(e)}
  if(item.missing?.length){const m=document.createElement('small');m.className='sync-missing';m.textContent=`로컬에서 찾지 못한 파일 ${item.missing.length}개 · ${item.deleteEnabled?'실제 삭제 재확인 후 클라우드 삭제 요청':'기존 동의 폴더: 클라우드 원본 유지'} · 예: ${item.missing.slice(0,2).join(', ')}`;card.append(m)}
  const actions=document.createElement('div');actions.className='sync-actions';
  const rescan=document.createElement('button');rescan.textContent='변경 사항 다시 검사';rescan.onclick=async()=>{rescan.disabled=true;try{await bridge.syncRescan(item.folderId);toast('변경 파일 확인 요청을 처리했습니다.');await refreshSyncStatus()}catch(e){toast('재탐색 실패: '+(e.message||e))}finally{rescan.disabled=false}};
  const stop=document.createElement('button');stop.textContent='자동 동기화 중지';stop.onclick=async()=>{try{const result=await bridge.syncStop(item.folderId);if(result?.stopped){toast('자동 동기화를 중지했습니다. 서버 원본은 유지됩니다.');await refreshSyncStatus()}}catch(e){toast('동기화 중지 실패: '+(e.message||e))}};
  actions.append(rescan,stop);card.append(actions);panel.append(card);
 }
}
async function refreshSyncStatus(){
 if(!bridge?.syncStatus||syncRefreshing)return;
 syncRefreshing=true;try{const response=await bridge.syncStatus();syncStates=response.folders||[];renderSyncStatus();}
 catch(e){$('auto-sync-status').textContent='자동 동기화 상태 조회 실패: '+(e.message||e)}finally{syncRefreshing=false;}
}
// v0.6.0 — backend-authenticated notifications and semantic search.
// The original seed notices and sample search are retained exclusively for DEMO mode.
let liveNotices=[], liveNoticeTotal=0,liveUnreadCount=0,liveNotificationBusy=false,liveNoticeError='';
let liveNoticeHasMore=false,liveNotificationDetail=null,liveDetailLoading=false,liveDetailRequest=0,liveNoticeRequest=0;
let liveSearchItems=[],liveSearchTerm='',liveSearchBusy=false,liveSearchError='',liveSearchStarted=false,liveSearchRequest=0;
const liveMode=()=>!desktopDemoMode&&!!bridge?.notifications;
const localDate=s=>{const d=new Date(s);return Number.isNaN(d.getTime())?'시간 정보 없음':d.toLocaleString('ko-KR');};
function makeLiveButton(label,handler){const b=document.createElement('button');b.className='outline';b.type='button';b.textContent=label;b.onclick=event=>{event.stopPropagation();void handler()};return b;}
async function downloadRealDocument(documentId,fileName,version){
 try{const result=await bridge.downloadDocument({documentId,fileName,version});if(result?.saved)toast('원본 다운로드 완료: '+result.fileName+(result.locationUpdated?'':' · 서버 위치 정보는 나중에 갱신'));}
 catch(e){toast('다운로드 실패: '+(e.message||e))}
}
async function revealRealDocument(documentId,version){
 try{const r=await bridge.revealNotificationDocument({documentId,version});if(!r?.opened)toast(r?.reason||'현재 기기에 원본 위치가 없습니다.');}
 catch(e){toast('경로 바로가기 실패: '+(e.message||e))}
}
async function openRealDocument(documentId,version){
 try{const r=await bridge.openNotificationDocument({documentId,version});if(!r?.opened)toast(r?.reason||'현재 PC에서 일치하는 원본을 찾지 못했습니다. 다운로드를 이용해 주세요.');}
 catch(e){toast('문서 열기 실패: '+(e.message||e))}
}
function renderLiveHomeNotifications(){
 const strip=$('home-notices');strip.replaceChildren();
 for(const n of liveNotices.slice(0,2)){const item=document.createElement('li');const b=document.createElement('button');b.type='button';b.className='quiet-link';b.textContent=n.title;b.onclick=()=>openNotice(n.id);item.append(b);strip.append(item)}
 if(!strip.children.length){const li=document.createElement('li');li.textContent=liveNoticeError?'알림을 불러오지 못했습니다.':'현재 등록된 알림이 없습니다.';strip.append(li)}
 const found=document.querySelector('.discovered .connection-card');found.replaceChildren();
 const recent=liveNotices[0];
 if(recent){const title=document.createElement('strong');title.textContent=recent.title;const description=document.createElement('p');description.textContent=recent.desc;const action=makeLiveButton('연결된 문서 확인 →',()=>openRealNotice(recent.id));found.append(title,description,action)}
 else found.textContent=liveNoticeError?'추천 알림 조회에 실패했습니다. 알림 내역에서 새로고침하세요.':'아직 발견된 관련 기록 알림이 없습니다.';
 const relatedBtn=document.querySelector('.discovered .section-head button');if(relatedBtn)relatedBtn.textContent='알림으로 보기 ›';
 renderLiveRelated();
}
function renderLiveRelated(){
 const el=document.querySelector('#page-related .related-big');if(!el||!liveMode())return;el.replaceChildren();
 if(!liveNotices.length){el.textContent=liveNoticeError?'알림 조회 실패: '+liveNoticeError:'관련 문서 알림이 없습니다.';return;}
 for(const n of liveNotices){const row=document.createElement('div');row.className='live-related-item';const body=document.createElement('div');body.className='live-related-copy';const title=document.createElement('strong');title.textContent=n.title;const desc=document.createElement('p');desc.textContent=n.desc;const small=document.createElement('small');small.textContent=localDate(n.createdAt)+' · 관련 문서 '+n.relatedCount+'개';body.append(title,desc,small);row.append(body,makeLiveButton('연결 이유 보기 →',()=>openRealNotice(n.id)));el.append(row)}
}
function renderLiveDetail(){
 $('detail-demo-label').textContent='실제 서버 데이터';
 $('later-save').hidden=true;
 const info=$('notification-detail-info');info.textContent='연결 이유는 서버 알림 상세 API에서 가져옵니다. 원문 인용과 공통 주제는 현재 API에서 제공하지 않습니다.';
 $('detail-count').textContent=liveNoticeTotal;
 $('detail-reasons').replaceChildren();$('detail-evidence').replaceChildren();
 $('original-open').disabled=true;$('document-download').disabled=true;
 if(liveDetailLoading){$('detail-heading').textContent='알림 상세 조회 중…';$('detail-desc').textContent='백엔드에서 알림 정보를 불러오고 있습니다.';return;}
 const d=liveNotificationDetail;
 if(!d||d.notification_id!==chosenNotice){$('detail-heading').textContent='알림을 선택해 주세요';$('detail-desc').textContent=liveNoticeError||'목록에서 상세를 확인할 알림을 선택해 주세요.';$('detail-baseline').textContent='—';$('detail-path').textContent='—';return;}
 $('detail-heading').textContent=d.title;$('detail-desc').textContent=d.message;$('detail-date').textContent=localDate(d.created_at);
 $('detail-baseline').textContent=d.source_document?.file_name||'정보 없음';$('detail-path').textContent='문서 위치는 현재 PC의 기기별 경로 API로 확인합니다.';
 const source=d.source_document;
 if(source?.document_id&&Number.isInteger(source.version)){
  $('document-download').disabled=false;
  $('original-open').disabled=true;
  $('original-open').title='현재 PC에 원본 파일이 있는지 확인 중';
  bridge.canOpenNotificationDocument?.({documentId:source.document_id,version:source.version}).then(info=>{
    if(liveNotificationDetail!==d)return;
    $('original-open').disabled=!info.available;
    $('original-open').title=info.available?'현재 PC 원본 열기':info.reason||'다른 기기의 문서는 로컬 바로가기 불가';
  }).catch(()=>{});
  $('original-open').textContent='파일 위치 열기 ↗';$('original-open').onclick=()=>revealRealDocument(source.document_id,source.version);
  $('document-download').onclick=()=>downloadRealDocument(source.document_id,source.file_name,source.version);
 }
 const list=$('detail-reasons');
 if(!d.related_documents.length)list.textContent='현재 연결된 관련 문서가 없습니다.';
 for(const item of d.related_documents){
  const row=document.createElement('div');row.className='live-related-item';
  const body=document.createElement('div');body.className='live-related-copy';const title=document.createElement('strong');title.textContent=item.file_name+' · v'+item.version;
  const reason=document.createElement('p');reason.textContent=item.connection_reason||'연결 이유 정보가 없습니다.';body.append(title,reason);
  const actions=document.createElement('div');actions.className='live-related-actions';actions.append(makeLiveButton('바로 열기',()=>openRealDocument(item.document_id,item.version)),makeLiveButton('다운로드',()=>downloadRealDocument(item.document_id,item.file_name,item.version)));
  const open=actions.querySelector('button');if(open&&bridge.canOpenNotificationDocument){open.disabled=true;open.title='현재 PC 원본 확인 중';bridge.canOpenNotificationDocument({documentId:item.document_id,version:item.version}).then(info=>{if(liveNotificationDetail!==d)return;open.disabled=!info.available;open.title=info.available?'현재 PC에서 열기':info.reason||'다른 PC의 파일';}).catch(()=>{open.disabled=true;});}
  row.append(body,actions);list.append(row);
 }
 $('detail-evidence').textContent='현재 알림 API는 원문 인용 구절을 반환하지 않습니다. 위의 연결 이유는 서버에서 제공된 내용입니다.';
}
function renderLiveNotices(){
 if(!liveMode())return;
 const unread=liveUnreadCount;
 $('notice-unread').textContent=unread+'개';$('home-unread').textContent=unread;
 document.querySelectorAll('.unread-badge').forEach(n=>{n.textContent=unread;n.hidden=unread===0});
 const relatedPill=document.querySelector('[data-page="related"] .count-pill');if(relatedPill){relatedPill.textContent=liveNoticeTotal;relatedPill.hidden=liveNoticeTotal===0}
 $('all-count').textContent=liveNoticeTotal;
 $('mark-read').hidden=true;$('filter-system').hidden=true;
 document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('selected',b.dataset.filter===noticeFilter));
 const list=$('notice-list');list.replaceChildren();
 if(liveNoticeError){const el=document.createElement('p');el.className='live-results-status';el.textContent='알림 조회 실패: '+liveNoticeError;list.append(el)}
 if(!liveNotices.length){const el=document.createElement('p');el.className='live-results-status';el.textContent=liveNotificationBusy?'서버 알림을 조회하고 있습니다…':liveNoticeError?'새로고침 버튼으로 다시 시도할 수 있어요.':noticeFilter==='unread'?'읽지 않은 알림이 없습니다.':'아직 등록된 알림이 없습니다.';list.append(el)}
 for(const n of liveNotices){const row=document.createElement('div');row.className='notice-row';const ico=document.createElement('div');ico.className='notice-icon';const bell=document.createElement('img');bell.src='../assets/koko-notification-bell.png';bell.className='koko-bell bell-list';bell.alt='';ico.append(bell);
 const body=document.createElement('div');body.className='notice-text';const title=document.createElement('strong');title.textContent=n.title;body.append(title);
 const time=document.createElement('span');time.className='notice-time';time.textContent=localDate(n.createdAt);row.append(ico,body,time);
 if(!n.read){const dot=document.createElement('span');dot.className='notice-new';row.append(dot)}row.append(makeLiveButton('상세 보기 →',()=>openRealNotice(n.id)));row.onclick=()=>openRealNotice(n.id);list.append(row)}
 const mini=$('detail-list');mini.replaceChildren();for(const n of liveNotices){const b=document.createElement('button');b.className='mini-notice'+(n.id===chosenNotice?' selected':'');const title=document.createElement('b');title.textContent=n.title;b.append(title);b.onclick=()=>openRealNotice(n.id);mini.append(b)}
 $('notice-more').hidden=!liveNoticeHasMore;$('notice-prev').hidden=noticePage===0;$('notice-more').disabled=liveNotificationBusy;$('notice-prev').disabled=liveNotificationBusy;
 $('notice-page-status').textContent=liveNotificationBusy?'조회 중…':`전체 ${liveNoticeTotal}개 · 미확인 ${liveUnreadCount}개 · ${noticePage+1}페이지 (${liveNotices.length}개 표시)`;
 renderLiveDetail();renderLiveHomeNotifications();
}
async function refreshLiveNotifications({append=false,silent=false}={}){
 if(!liveMode()||liveNotificationBusy)return;
 const request=++liveNoticeRequest;const filter=noticeFilter;
 liveNotificationBusy=true;liveNoticeError='';renderLiveNotices();
 try{
  const data=await bridge.notifications({limit:NOTICE_PAGE_SIZE,offset:noticePage*NOTICE_PAGE_SIZE,unreadOnly:filter==='unread'});
  if(request!==liveNoticeRequest)return;
  const mapped=data.notifications.map(x=>({id:x.notification_id,category:'related',title:x.title,desc:x.message,time:localDate(x.created_at),createdAt:x.created_at,read:x.is_read,relatedCount:x.related_document_count}));
  liveNotices=mapped;
  liveNoticeTotal=data.total_count;liveUnreadCount=data.unread_count;
  const inFilter=filter==='unread'?data.unread_count:data.total_count;
  liveNoticeHasMore=data.notifications.length===NOTICE_PAGE_SIZE&&(noticePage+1)*NOTICE_PAGE_SIZE<inFilter;
 }catch(e){if(request!==liveNoticeRequest)return;liveNoticeError=String(e.message||e);if(!append){liveNotices=[];liveNoticeHasMore=false}if(!silent)toast('알림 조회 실패: '+liveNoticeError)}
 finally{if(request===liveNoticeRequest){liveNotificationBusy=false;renderLiveNotices()}}
}
async function openRealNotice(id){
 if(!liveMode())return;
 chosenNotice=id;liveNotificationDetail=null;liveDetailLoading=true;const request=++liveDetailRequest;
 go('detail');renderLiveNotices();
 try{
  const detail=await bridge.notificationDetail(id);
  if(request!==liveDetailRequest)return;
  liveNotificationDetail=detail;liveDetailLoading=false;renderLiveNotices();
  // GET does not change is_read. Mark explicitly; refresh counts only after PATCH succeeds.
  if(!detail.is_read){
    try{await bridge.notificationRead(id);if(request!==liveDetailRequest)return;const item=liveNotices.find(n=>n.id===id);if(item)item.read=true;liveNotificationDetail.is_read=true;await refreshLiveNotifications({silent:true});}
    catch(e){toast('알림은 조회했으나 읽음 처리에 실패했습니다: '+(e.message||e));}
  }
 }catch(e){if(request!==liveDetailRequest)return;liveDetailLoading=false;$('detail-heading').textContent='알림 상세 조회 실패';$('detail-desc').textContent=String(e.message||e);$('detail-reasons').textContent='알림 목록으로 돌아가 다시 시도해 주세요.';toast('알림 상세 조회 실패: '+(e.message||e))}
}
function renderLiveSearch(){
 if(!liveMode())return;
 const panel=$('search-results');panel.replaceChildren();
 const hint=$('search-live-hint');
 if(liveSearchBusy){hint.textContent='AI 의미 검색 중…';panel.textContent='서버에서 연관 문서를 검색하고 있습니다.';return;}
 if(liveSearchError){hint.textContent='검색 실패 · 재시도 가능';panel.textContent='서버 AI 검색 요청 실패: '+liveSearchError;return;}
 if(!liveSearchStarted){hint.textContent='검색어를 입력한 뒤 Enter 또는 AI 검색 버튼을 누르세요. (분석 완료된 문서만 검색)';panel.textContent='AI 의미 검색 결과가 여기에 나타납니다.';return;}
 hint.textContent=`“${liveSearchTerm}” 검색 결과 · ${liveSearchItems.length}개 청크`;
 if(!liveSearchItems.length){panel.textContent='검색 결과가 없습니다. 아직 AI 분석이 완료되지 않았거나 관련 내용이 없을 수 있습니다.';return;}
 for(const item of liveSearchItems){
  const row=document.createElement('div');row.className='live-related-item';const body=document.createElement('div');body.className='live-related-copy';
  const title=document.createElement('strong');title.textContent=item.file_name+' · v'+item.version;
  const desc=document.createElement('p');desc.textContent=item.snippet;
  const meta=document.createElement('small');meta.textContent=item.relative_path+' · 유사도 점수 '+(Number.isFinite(item.score)?item.score.toFixed(3):'정보 없음');body.append(title,desc,meta);
  const actions=document.createElement('div');actions.className='live-related-actions';actions.append(makeLiveButton('로컬에서 열기',()=>openRealDocument(item.document_id,item.version)),makeLiveButton('원본 다운로드',()=>downloadRealDocument(item.document_id,item.file_name,item.version)));
  row.append(body,actions);panel.append(row);
 }
}
async function runSemanticSearch(){
 if(!liveMode()){renderSearch();return;}
 const query=$('search-input').value.trim();if(!query){liveSearchStarted=false;renderLiveSearch();return;}
 if(query.length>2000){toast('검색어는 최대 2000자까지 가능합니다.');return;}
 const request=++liveSearchRequest;liveSearchBusy=true;liveSearchStarted=true;liveSearchTerm=query;liveSearchError='';renderLiveSearch();
 try{const result=await bridge.semanticSearch({query,topK:10});if(request!==liveSearchRequest)return;liveSearchItems=result.results||[]}
 catch(e){if(request!==liveSearchRequest)return;liveSearchItems=[];liveSearchError=String(e.message||e)}
 finally{if(request===liveSearchRequest){liveSearchBusy=false;renderLiveSearch()}}
}

function openNotice(id){if(liveMode()){void openRealNotice(id);return;}chosenNotice=id;const n=notices.find(n=>n.id===id);if(n){n.read=true;saveDemo()}renderNotices();go('detail')}
function renderNotices(){if(liveMode()){renderLiveNotices();return;}const unread=notices.filter(n=>!n.read).length;$('notice-unread').textContent=unread+'개';$('home-unread').textContent=unread;document.querySelectorAll('.unread-badge').forEach(n=>{n.textContent=unread;n.hidden=!unread});$('all-count').textContent=notices.length;
  document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('selected',b.dataset.filter===noticeFilter));const list=$('notice-list');list.replaceChildren();
  for(const n of notices.filter(n=>noticeFilter==='all'||noticeFilter==='unread'&&!n.read||noticeFilter==='related'&&n.category==='related'||noticeFilter==='system'&&n.category==='system')){
    const row=document.createElement('div');row.className='notice-row';const ico=document.createElement('div');ico.className='notice-icon';const bellImg=document.createElement('img');bellImg.className='koko-bell bell-list';bellImg.src='../assets/koko-notification-bell.png';bellImg.alt='';bellImg.setAttribute('aria-hidden','true');ico.append(bellImg);const body=document.createElement('div');body.className='notice-text';const title=document.createElement('strong');title.textContent=n.title;body.append(title);const tm=document.createElement('span');tm.className='notice-time';tm.textContent=n.time;row.append(ico,body,tm);if(!n.read){const dot=document.createElement('span');dot.className='notice-new';row.append(dot)}const btn=document.createElement('button');btn.className='outline';btn.textContent='상세 보기 →';btn.onclick=()=>openNotice(n.id);row.append(btn);row.onclick=e=>{if(e.target!==btn)openNotice(n.id)};list.append(row);
  }
  const mini=$('detail-list');mini.replaceChildren();for(const n of notices){const b=document.createElement('button');b.className='mini-notice'+(n.id===chosenNotice?' selected':'');b.innerHTML='<b>'+escapeHtml(n.title)+'</b>';b.onclick=()=>openNotice(n.id);mini.append(b)}
  const n=notices.find(n=>n.id===chosenNotice)||notices[0];if(!n){$('detail-heading').textContent='알림 API 연결 대기';$('detail-desc').textContent='팀 백엔드의 최신 알림 명세가 필요합니다.';$('detail-date').textContent='—';$('detail-baseline').textContent='—';$('detail-path').textContent='—';$('detail-count').textContent=0;$('detail-reasons').textContent='실제 알림은 아직 로드하지 않았습니다.';$('detail-evidence').textContent='서버 추천 근거 없음';return;}$('detail-heading').textContent=n.title;$('detail-desc').textContent=n.desc;$('detail-date').textContent=n.time;$('detail-baseline').textContent=n.file||'없음';$('detail-path').textContent=n.folder;$('detail-count').textContent=notices.length;$('detail-reasons').replaceChildren();for(const s of n.reasons||['이 알림은 파일 저장이나 변경 상태를 안내하는 예시예요.']){const p=document.createElement('p');p.textContent='• '+s;$('detail-reasons').append(p)}$('detail-evidence').replaceChildren();for(const [file,quote] of n.evidence||[]){const d=document.createElement('div');const title=document.createElement('b');title.textContent=file;const t=document.createElement('span');t.textContent='“'+quote+'”';d.append(title,t);$('detail-evidence').append(d)}if(!n.evidence)$('detail-evidence').textContent='현재 이 알림에는 인용 구절이 없습니다.';}
function renderSearch(){if(liveMode()){renderLiveSearch();return;}const term=$('search-input').value.trim().toLowerCase();const panel=$('search-results');panel.replaceChildren();const source=backendDataLoaded?backendDocs.map(r=>({node:{name:r.relative_path.split('/').pop()},rel:r.relative_path})):entries().filter(e=>e.node.kind==='file');for(const row of source.filter(e=>!term||e.node.name.toLowerCase().includes(term)).slice(0,30)) {const item=document.createElement('div');item.className='recent-row';item.innerHTML='<span class="file-icon">FILE</span><div class="filename">'+escapeHtml(row.node.name)+'<small>'+escapeHtml(row.rel)+'</small></div>';panel.append(item)}if(!panel.children.length)panel.textContent=backendDataLoaded?'서버에 일치하는 파일명이 없습니다.':'일치하는 샘플 문서가 없어요.';}
function renderRecent(){if(backendDataLoaded){const el=$('recent-list');el.replaceChildren();const rows=[...backendDocs].slice(0,4);if(!rows.length){el.textContent='최근 등록된 서버 문서가 없습니다. 먼저 폴더를 등록해 주세요.';return;}for(const r of rows){const div=document.createElement('div');div.className='recent-row';const icon=document.createElement('span');icon.className='file-icon';icon.textContent='FILE';const name=document.createElement('div');name.className='filename';name.textContent=r.relative_path;const sub=document.createElement('small');sub.textContent=statusName(r.status);name.append(sub);div.append(icon,name);el.append(div)}return;}const names=['MVP 기획안.md','사용자 설문 결과.txt','요구사항 정의서.md'];const times=['오늘 14:58','오늘 13:42','어제 17:26'];$('recent-list').innerHTML=names.map((n,i)=>'<div class="recent-row"><span class="file-icon">'+(n.endsWith('txt')?'TXT':'MD')+'</span><div class="filename">'+escapeHtml(n)+'<small>캡스톤 프로젝트 / '+(i===1?'리서치':'기획')+'</small></div><time>'+times[i]+'</time></div>').join('')}
function renderProgress(info){
 liveProgress=info;
 const n=Math.max(0,Number(info?.selected??totals().included)),done=Math.max(0,Math.min(n,Number(info?.sent||0))),pct=n?Math.round(done/n*100):0;
 $('progress-number').textContent=pct+'%';document.querySelector('#page-progress .progress-circle').style.setProperty('--pct',pct+'%');
 $('progress-total').textContent=n+'개';$('progress-done').textContent=done+'개';$('progress-active').textContent=Math.max(0,n-done)+'개';$('progress-waiting').textContent=Math.max(0,n-done)+'개';
 $('progress-title').textContent=desktopDemoMode?'시연용 진행 화면 (서버 전송 없음)':info?.stage==='device'?'폴더와 기기를 등록하는 중':info?.stage==='analysis'?'원본 업로드 완료 · AI 분석 상태 확인 중':'원본 문서를 전송하는 중';
 if(info?.relative){const list=$('progress-files');const row=document.createElement('div');row.className='process-row';const label=document.createElement('span');label.textContent=info.relative;const tag=document.createElement('em');tag.textContent=done+' / '+n;row.append(label,tag);list.prepend(row);while(list.children.length>5)list.lastChild.remove();}
 if(Date.now()-lastTreePaint>300||info?.stage==='analysis'){lastTreePaint=Date.now();renderProgressTree();}
}
function renderProgressTree(){
 const panel=$('progress-folder-tree');if(!panel)return;panel.replaceChildren();
 const docs=new Map(realRows.map(x=>[x.relative_path,x.status]));
 const files=entries().filter(e=>e.node.kind==='file'&&!isOff(e.rel));if(!files.length){for(const row of realRows){const folder=row.relative_path.includes('/')?row.relative_path.split('/').slice(0,-1).join('/'):'폴더 루트';const label=document.createElement('div');label.className='process-tree-file';label.textContent=folder+' / '+row.relative_path.split('/').at(-1)+' · '+statusName(row.status);panel.append(label);}return;}let previous='';
 for(const item of files.slice(0,120)){
  const segments=item.rel.split('/');const group=segments.length>1?segments.slice(0,-1).join('/'):'선택한 폴더';
  if(group!==previous){previous=group;const head=document.createElement('div');head.className='process-tree-folder';head.textContent='▱ '+group;panel.append(head);}
  const row=document.createElement('div');row.className='process-tree-file';const name=document.createElement('span');name.textContent=segments.at(-1);
  const status=document.createElement('em');status.textContent=docs.has(item.rel)?statusName(docs.get(item.rel)):'전송 대기';row.append(name,status);panel.append(row);
 }
 if(files.length>120){const text=document.createElement('small');text.textContent=`나머지 ${files.length-120}개 파일은 결과 화면에서 확인할 수 있습니다.`;panel.append(text);}
}
async function restoreUploadSession(){
 if(desktopDemoMode||!bridge?.uploadSession)return;
 try{
  const snapshot=await bridge.uploadSession();uploadStillRunning=!!snapshot.running;
  const b=$('resume-upload');b.hidden=!(uploadStillRunning||snapshot.result||snapshot.uploadErrors?.length);
  b.textContent=uploadStillRunning?'↻ 진행 중인 업로드 보기':snapshot.uploadErrors?.length?'! 업로드 실패 기록 보기':'✓ 업로드 결과 다시 보기';
  if(snapshot.progress)renderProgress(snapshot.progress);
  if(snapshot.result){latestReal={...snapshot.result,uploadErrors:snapshot.uploadErrors||[]};lastSeenFolderId=latestReal.folderId||lastSeenFolderId;realRows=fromServerRows(latestReal.documents||[]);
    for(const f of latestReal.uploadErrors)realRows.push({relative_path:f.relative_path,status:f.status||'upload_failed',error:f.error,stage:f.stage,retryable:f.retryable,document_id:f.document_id,version:f.version});realRows=dedupeRows(realRows);}
  else if(snapshot.uploadErrors?.length){lastSeenFolderId=snapshot.failedFolderId||lastSeenFolderId;}
  uploadRestored=true;
  if(page==='result')renderResults();
 }catch{}
}
function stopPolling(){if(statusTimer)clearInterval(statusTimer);statusTimer=null;}
function startPolling(){stopPolling();statusCalls=0;statusPollingStarted=Date.now();
 statusTimer=setInterval(()=>{if(Date.now()-statusPollingStarted>30*60*1000){stopPolling();$('refresh-status').disabled=false;toast('자동 조회가 종료되었습니다. 분석 중인 파일은 새로고침으로 확인할 수 있어요.');return;}
 if(statusRequestRunning)return;
 ++statusCalls;void refreshStatus({silent:true});
 if(statusCalls===60){clearInterval(statusTimer);statusTimer=setInterval(()=>{if(Date.now()-statusPollingStarted>30*60*1000){stopPolling();return;}if(!statusRequestRunning)void refreshStatus({silent:true})},30000);}
 },5000);
}
function demoUpload(){let sent=0;const n=totals().included;if(n<1){toast('포함된 파일이 없습니다. 제외 설정을 변경해 주세요.');return;}$('progress-files').replaceChildren();go('progress');$('progress-mode').textContent='UI 시연 · 서버 업로드 없음';$('progress-title').textContent='파일 목록 처리 애니메이션 (실제 전송 없음)';const files=entries().filter(e=>e.node.kind==='file'&&!isOff(e.rel));renderProgress({stage:'uploading',selected:n,sent:0});if(progressTimer)clearInterval(progressTimer);progressTimer=setInterval(()=>{sent=Math.min(n,sent+Math.max(1,Math.ceil(n/14)));renderProgress({stage:'uploading',selected:n,sent,relative:files[Math.max(0,sent-1)]?.rel||''});if(sent===n){clearInterval(progressTimer);progressTimer=null;demoDone=true;$('progress-title').textContent='UI 시연이 완료되었어요 (업로드 없음)';$('stage-ai').classList.add('selected');$('stage-finish').classList.add('selected');toast('UI 시연이 완료되었습니다. 실제 서버 업로드는 수행하지 않았어요.');if(page==='progress')go('result')}},220)}
async function realUpload(){const c=totals();if(c.included===0){toast('하나 이상의 파일을 포함해 주세요.');return;}if(truncated){toast('전체 파일을 표시할 수 없어 전송을 막았습니다. 작은 폴더를 선택해 주세요.');return;}try{go('progress');$('progress-files').replaceChildren();$('progress-mode').textContent='실제 서버 업로드';$('progress-title').textContent='서버 연결 중';renderProgress({stage:'device',selected:c.included,sent:0});const result=await bridge.workspaceUpload({path:folderPath,exclusions:[...excluded],deviceName:$('device-name').value.trim()});if(result?.cancelled){toast('업로드를 취소했습니다.');go('folders');return;}latestReal=result;lastSeenFolderId=result.folderId||lastSeenFolderId;realRows=fromServerRows(result.documents||[]);startPolling();for(const f of result.uploadErrors||[])realRows.push({relative_path:f.relative_path,status:f.status||'upload_failed',error:f.error,stage:f.stage,retryable:f.retryable,document_id:f.document_id||null,version:f.version||null});for(const f of entries().filter(e=>e.node.kind==='file'&&isOff(e.rel)))realRows.push({relative_path:f.rel,status:'excluded'});realRows=dedupeRows(realRows);$('stage-ai').classList.add('selected');$('stage-finish').classList.add('selected');if(page==='progress')go('result');await restoreUploadSession();if(result.autoSyncWarning)toast(result.autoSyncWarning);else if(result.statusError)toast('문서 상태 조회 실패: '+result.statusError);else toast(result.autoSyncEnabled?'업로드 후 이 폴더 자동 동기화를 시작했어요.':'업로드 요청을 마쳤습니다. AI 분석은 계속될 수 있어요.');void refreshSyncStatus();}catch(e){toast('업로드를 완료하지 못했습니다: '+(e.message||e));go('folders')}}
async function refreshConnection(){if(desktopDemoMode){$('connection-label').textContent='개발용 시연 · 서버 연결 / 소셜 로그인 / 실제 업로드 모두 사용 안 함';$('sidebar-mode').textContent='개발용 UI 시연 · 서버 전송 없음';return;}if(!bridge?.workspaceConnection){$('connection-label').textContent='HTML 시연 모드: 실제 서버 연결 없음';$('sidebar-mode').textContent='시연 데이터 · 백엔드 미연결';return;}try{const c=await bridge.workspaceConnection();$('connection-label').textContent=c.connected?'팀 백엔드 로그인 연결됨 · 문서 업로드 사용 가능':c.serverConfigured?'서버 설정 있음 · 실제 로그인 필요':'백엔드 주소 설정과 로그인이 필요합니다';$('sidebar-mode').textContent=c.connected?'서버 연결 가능 · 선택할 때만 업로드':'시연 데이터 · 로그인 필요'}catch(e){$('connection-label').textContent='서버 상태 확인 실패'}}
async function refreshOverview({quiet=false}={}){
 if(desktopDemoMode||!bridge?.workspaceOverview||overviewBusy)return;
 overviewBusy=true;
 try{
   const res=await bridge.workspaceOverview();
   if(!res?.connected)return;
   backendDataLoaded=true;lastSeenFolderId=res.folderId||lastSeenFolderId;
   backendFolderNames=(res.folders||[]).map(x=>x.name||'이름 없는 폴더');
   backendDocs=fromServerRows(res.documents||[]);
   if(!latestReal)realRows=[];
   $('home-folders').textContent=backendFolderNames.length+'개';
   const folderTags=document.querySelector('.folder-tags');folderTags.replaceChildren();
   for(const name of backendFolderNames.slice(0,3)){const badge=document.createElement('span');badge.textContent='▱ '+name;folderTags.append(badge)}
   if(!backendFolderNames.length)folderTags.textContent='연결된 서버 폴더 없음';
   document.querySelector('.metric>p').textContent='서버에 등록된 폴더 수';
   const count=summarizeRows(backendDocs);
   $('home-ready').textContent=count.ready;
   $('home-pending').textContent=count.pending;
   $('home-failed').textContent=count.failed;
   $('home-pct').textContent=count.ready+count.pending+count.failed?Math.round(count.ready/(count.ready+count.pending+count.failed)*100)+'%':'0%';
   $('home-analysis').textContent=`AI 분석 완료 ${count.ready}개 · 진행 ${count.pending}개 · 실패 ${count.failed}개`;
   $('home-label').textContent=count.pending?'AI 분석 진행 중':'최근 폴더의 AI 처리 상태';
   document.querySelector('#page-home .progress-circle').style.setProperty('--pct',$('home-pct').textContent);
   $('top-mode').textContent='팀 서버 연결 · 실제 폴더/문서 상태';
   $('backend-summary').textContent='연결된 폴더 '+backendFolderNames.length+'개 · 최근 확인 폴더 문서 '+backendDocs.length+'개'+(res.documentError?' · 상태 조회 실패: '+res.documentError:'')+' · 알림/추천은 서버 API에서 별도 조회';
   const sidebar=$('sidebar-folders');sidebar.replaceChildren();
   for(const name of backendFolderNames.slice(0,4)){const div=document.createElement('div');div.textContent='▱ '+name;sidebar.append(div)}
   if(!backendFolderNames.length)sidebar.textContent='등록된 폴더 없음';
   const discovered=document.querySelector('.discovered .connection-card');
   if(!liveNotices.length)discovered.textContent='알림 API에서 관련 기록을 확인 중입니다.';
   renderLiveRelated();
   document.querySelector('#page-history .page-topline p').textContent='계정의 실제 관련 기록 알림을 서버에서 조회합니다.';
   renderNotices();renderRecent();renderSearch();if(page==='result')renderResults();
   if(!quiet)toast('서버 폴더·문서 정보를 확인했습니다.');
 }catch(e){$('backend-summary').textContent='API 조회 실패: '+(e.message||e)+' — 로그인/네트워크/명세를 확인해 주세요.';if(!quiet)toast('서버 조회 실패: '+(e.message||e));}
 finally{overviewBusy=false;}
}
async function refreshStatus({silent=false}={}){if(statusRequestRunning)return;if(!bridge?.workspaceStatus){toast('Electron 앱에서만 서버 상태를 조회할 수 있어요.');return;}try{statusRequestRunning=true;const result=await bridge.workspaceStatus();realRows=fromServerRows(result.documents||[]);lastSeenFolderId=result.folderId||lastSeenFolderId;backendDataLoaded=true;backendDocs=realRows.slice();renderRecent();for(const f of latestReal?.uploadErrors||[])realRows.push({relative_path:f.relative_path,status:f.status||'upload_failed',error:f.error,stage:f.stage,retryable:f.retryable,document_id:f.document_id||null,version:f.version||null});for(const f of entries().filter(e=>e.node.kind==='file'&&isOff(e.rel)))realRows.push({relative_path:f.rel,status:'excluded'});realRows=dedupeRows(realRows);renderResults();const c=summarizeRows(realRows);$('home-ready').textContent=c.ready;$('home-pending').textContent=c.pending;$('home-failed').textContent=c.failed;$('home-analysis').textContent=`완료 ${c.ready}개 · 진행 ${c.pending}개 · 실패 ${c.failed}개`;const pct=(c.ready+c.pending+c.failed)?Math.round(c.ready/(c.ready+c.pending+c.failed)*100):0;$('home-pct').textContent=pct+'%';document.querySelector('#page-home .progress-circle').style.setProperty('--pct',pct+'%');if(!silent)toast('서버 문서 상태를 다시 확인했어요.');if(!c.pending&&c.ready+c.failed>0)stopPolling()}catch(e){if(!silent)toast('상태 조회 실패: '+(e.message||e))}finally{statusRequestRunning=false}}
function resetDemo(){stopPolling();notices=seedNotices.map((n,i)=>({...n,read:i>=3}));focus=false;latestReal=null;realRows=[];demoDone=false;folderPath='';sampleMode=true;root={name:'',kind:'folder',children:[]};excluded=new Set();expanded=new Set(['']);$('current-folder-name').textContent=root.name||'선택 안 됨';$('current-folder-path').textContent='샘플 폴더 · 실제 파일 접근 없음';$('folder-mode').textContent='시연 폴더';saveDemo();renderTree();renderNotices();toast('UI 시연 상태를 초기화했어요.');go('home')}
// Events
for(const b of document.querySelectorAll('[data-page]'))b.addEventListener('click',()=>go(b.dataset.page));
$('side-search').onclick=()=>{go('search');$('search-input').focus()};$('main-search').onkeydown=e=>{if(e.key==='Enter'){go('search');$('search-input').value=e.target.value;if(liveMode())void runSemanticSearch();else renderSearch()}};
$('search-input').onkeydown=e=>{if(e.key==='Enter')void runSemanticSearch()};$('semantic-search-submit').onclick=()=>runSemanticSearch();$('search-input').oninput=()=>{if(!liveMode())renderSearch();};$('search-clear').onclick=()=>{$('search-input').value='';liveSearchItems=[];liveSearchStarted=false;liveSearchError='';renderSearch()};
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();go('search');$('search-input').focus()}});
$('only-excluded').onchange=renderTree;$('restore-all').onclick=()=>{excluded.clear();renderTree();toast('모든 파일을 다시 포함했어요.')};
function applyFolderSelection(result){
 if(!result)return;
 root=result.tree;folderPath=result.path;sampleMode=false;truncated=!!result.truncated;latestReal=null;folderExclusionError=result.exclusionsWarning||'';
 expanded=new Set(['']);for(const child of root.children||[])if(child.kind==='folder')expanded.add(child.name.normalize('NFC'));
 excluded=new Set(Array.isArray(result.excludedPaths)?result.excludedPaths:[]);
 $('current-folder-name').textContent=root.name;$('current-folder-path').textContent=folderPath;
 $('folder-mode').textContent=desktopDemoMode?'선택된 폴더 · 서버 전송 없음':'로컬 폴더 확인';
 $('folder-warning').textContent=truncated?'폴더 크기·깊이 제한 초과로 업로드가 차단됩니다.':folderExclusionError||'';
 $('save-start').disabled=!!truncated||!!folderExclusionError;
 $('sidebar-folders').innerHTML='<div>▱ &nbsp; '+escapeHtml(root.name)+'</div><small>직접 선택한 로컬 폴더</small>';
 renderTree();toast(folderExclusionError||'폴더를 선택했습니다. 제외할 파일을 확인해 주세요.');
}
$('choose-folder').onclick=async()=>{
 if(!bridge?.chooseWorkspaceFolder){toast('Windows Electron 앱에서만 폴더를 선택할 수 있습니다.');return;}
 try{const result=await bridge.chooseWorkspaceFolder();applyFolderSelection(result)}catch(e){toast('폴더 선택 실패: '+(e.message||e))}
};
$('empty-choose').onclick=()=>$('choose-folder').click();
for(const dropArea of [$('folder-empty'),$('file-tree')]){
 dropArea.addEventListener('dragover',e=>{e.preventDefault();dropArea.classList.add('drag-over')});
 dropArea.addEventListener('dragleave',()=>dropArea.classList.remove('drag-over'));
 dropArea.addEventListener('drop',async e=>{
  e.preventDefault();dropArea.classList.remove('drag-over');
  const files=[...e.dataTransfer.files];
  if(files.length!==1){toast('폴더는 한 번에 하나만 추가할 수 있습니다.');return;}
  if(!bridge?.resolveDroppedFolderPaths||!bridge?.dropWorkspaceFolder){toast('Electron에서만 폴더 끌어놓기를 사용할 수 있습니다.');return;}
  try{const paths=bridge.resolveDroppedFolderPaths(files);applyFolderSelection(await bridge.dropWorkspaceFolder(paths));}
  catch(error){toast('폴더 끌어놓기 실패: '+(error.message||error));}
 });
}
$('save-start').onclick=async()=>{if(folderExclusionError){toast('기존 제외 목록을 확인할 수 없어 업로드가 차단되었습니다. 폴더를 다시 선택해 주세요.');return;}if(desktopDemoMode){demoUpload();return;}if(!sampleMode&&bridge?.workspaceConnection){const c=await bridge.workspaceConnection().catch(()=>({connected:false}));if(!c.connected){toast('팀 백엔드 연결과 OAuth 로그인 후 실제 업로드가 가능해요.');go('settings');return;}await realUpload();}else{toast('실제 모드에서는 먼저 Windows 폴더를 선택하세요. 개발용 UI 시연은 npm run demo에서 이용할 수 있습니다.');go('folders')}};
$('resume-upload').onclick=async()=>{await restoreUploadSession();go(uploadStillRunning?'progress':'result');if(!uploadStillRunning)await refreshStatus({silent:true});};
$('result-search').onclick=()=>{go('search');$('search-input').focus();};
$('retry-all').onclick=async()=>{const folderId=latestReal?.folderId||lastSeenFolderId;if(!folderId)return toast('재시도할 폴더를 먼저 선택해 주세요.');const b=$('retry-all');b.disabled=true;try{const output=await bridge.retryAllFailed(folderId);toast('전체 재시도 요청: 재분석 '+output.reprocessing.length+'개 · 재업로드 '+output.completed.length+'개 · 실패 '+output.failed.length+'개');await restoreUploadSession();await refreshStatus({silent:true});startPolling();}catch(e){toast('전체 재시도 실패: '+(e.message||e))}finally{b.disabled=false}};
$('progress-result').onclick=()=>go('result');$('refresh-status').onclick=refreshStatus;$('toggle-result').onclick=()=>{resultOpen=!resultOpen;const el=$('result-list');el.style.display=resultOpen?'':'none';toast(resultOpen?'상세 목록 표시':'상세 목록 접기')};document.querySelectorAll('[data-result-filter]').forEach(b=>b.onclick=()=>{resultFilter=b.dataset.resultFilter;renderResults()});
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{if(liveMode()&&b.dataset.filter==='system')return;noticeFilter=b.dataset.filter;noticePage=0;if(liveMode())void refreshLiveNotifications();else renderNotices()});$('mark-read').onclick=()=>{if(liveMode()){toast('서버에는 모두 읽음 API가 없습니다. 알림을 하나씩 열어 확인해 주세요.');return;}notices.forEach(n=>n.read=true);saveDemo();renderNotices();toast('모든 알림을 읽음으로 표시했어요.')};
$('original-open').onclick=()=>toast('시연용 버튼입니다. 실제 모드에서는 알림 상세 API의 문서 버전으로 열립니다.');$('document-download').onclick=()=>toast('시연용 버튼입니다. 실제 모드에서는 R2 원본 다운로드를 요청합니다.');$('later-save').onclick=()=>toast('보관함 API는 아직 제공되지 않아 DEMO 전용입니다.');
$('notice-more').onclick=()=>{noticePage++;void refreshLiveNotifications()};$('notice-prev').onclick=()=>{noticePage=Math.max(0,noticePage-1);void refreshLiveNotifications()};$('notice-refresh').onclick=()=>refreshLiveNotifications();
$('focus-btn').onclick=()=>{focus=!focus;$('focus-checkbox').checked=focus;saveDemo();toast(focus?'집중 모드를 켰어요. (UI 시연)':'집중 모드를 껐어요. (UI 시연)')};$('focus-checkbox').onchange=e=>{focus=e.target.checked;saveDemo()};$('reset-demo').onclick=resetDemo;
$('refresh-overview').onclick=()=>refreshOverview();
$('refresh-sync').onclick=()=>refreshSyncStatus();
$('close-document-detail').onclick=()=>$('document-details').close();
bridge?.onSyncState?.(items=>{syncStates=items;renderSyncStatus();});
$('auth-open').onclick=()=>desktopDemoMode?toast('시연 모드는 로그인 기능을 사용하지 않습니다. 앱을 종료하고 npm start로 실행해 주세요.'):bridge?.openAuth?bridge.openAuth():toast('Electron 앱에서 소셜 로그인을 사용할 수 있습니다.');
$('min-window').onclick=()=>bridge?.minimizeWorkspace?.();$('close-window').onclick=()=>bridge?.closeWorkspace?.();$('minimize-main').onclick=()=>bridge?.minimizeWorkspace?bridge.minimizeWorkspace():toast('Electron 환경에서만 최소화할 수 있어요.');
bridge?.onDocumentProgress?.(data=>{liveProgress=data;uploadStillRunning=data.stage!=='analysis';$('resume-upload').hidden=false;$('resume-upload').textContent=uploadStillRunning?'↻ 진행 중인 업로드 보기':'✓ 업로드 처리 결과 보기';renderProgress(data)});
bridge?.onOpenNotification?.(id=>{if(liveMode())void openRealNotice(id)});
loadDemo();$('focus-checkbox').checked=focus;renderRecent();renderTree();renderNotices();renderResults();initAppMode().then(async()=>{renderResults();await refreshConnection();if(!desktopDemoMode&&bridge?.workspaceOverview){await refreshOverview({quiet:true});await refreshLiveNotifications({silent:true});}await refreshSyncStatus();await restoreUploadSession();}).catch(()=>{});go('home');
setInterval(()=>{if(liveMode())void refreshLiveNotifications({silent:true})},60000);
