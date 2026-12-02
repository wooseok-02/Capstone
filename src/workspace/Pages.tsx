import {useEffect,useState} from 'react';
import type * as React from 'react';
import type {DragEvent,FormEvent} from 'react';
import petImage from '../../assets/koko-pet.png';
import bellImage from '../../assets/koko-notification-bell.png';
import {counts,isExcluded,labelStatus,rowVersion,statStatus} from './model';
import type {DocumentRow,NoticeDocument,SearchHit,TreeNode} from './model';
import {useWorkspace} from './useWorkspaceModel';

function Heading({eyebrow,title,subtitle,actions}:{eyebrow:string;title:string;subtitle:string;actions?:React.ReactNode}){
  return <div className="page-topline"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{actions}</div>;
}
function PanelEmpty({message}:{message:string}){return <p className="react-empty" role="status">{message}</p>}
function PageShell({id,children}:{id:string;children:React.ReactNode}){return <section className="page active" id={'page-'+id}>{children}</section>}

export function HomePage(){
  const w=useWorkspace();const rows=w.demo?[]:w.documents;
  const metrics=counts(rows);const total=metrics.ready+metrics.processing+metrics.failed;
  const sample=w.demo;
  return <PageShell id="home"><Heading eyebrow="YOUR QUIET COMPANION" title="기록이 이어지는, 나의 작업실" subtitle="지금까지의 기록을 잇고, 새로운 인사이트를 발견해요." actions={<span className="demo-badge">{w.initializing?'연결 확인 중':sample?'개발용 시연 · 실제 데이터 없음':'실제 서버 모드'}</span>}/>
    <form className="search-main" onSubmit={(e:FormEvent)=>{e.preventDefault();w.navigate('search');void w.doSearch(w.searchTerm);}}><span>⌕</span><input value={w.searchTerm} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setSearchTerm(e.target.value)} placeholder="문서명이나 기억나는 내용을 검색하세요." aria-label="기록 검색"/><kbd>Enter</kbd></form>
    <div className="home-topcards"><div className="hero"><img src={petImage} alt="코코 고양이"/><div><small>오늘도 코코와 함께</small><h2>연결된 기록을 분석하고,<br/>새로운 연관성을 찾아가고 있어요.</h2><button type="button" className="text-link" onClick={()=>w.navigate('folders')}>+ 내 문서 연결하기 ›</button></div></div>
      <div className="metric"><div className="metric-title"><span className="iconbox">▱</span><b>연결된 폴더</b><button type="button" onClick={()=>w.navigate('folders')}>관리하기 ›</button></div><strong>{sample?'시연 화면':w.overview?.folders?.length??'—'}</strong><p>{sample?'데모 전용 · 실서버 연결 없음':w.overviewError?'조회 오류: '+w.overviewError:'서버 등록 폴더'}</p><div className="folder-tags">{!sample?w.overview?.folders?.slice(0,3).map(f=><span key={f.id}>▱ {f.name}</span>):<span>예시 화면입니다</span>}</div></div>
      <div className="metric"><div className="metric-title"><span className="iconbox">✧</span><b>분석 상태</b><button type="button" onClick={()=>w.navigate('result')}>처리 현황 보기 ›</button></div><div className="analysis-summary"><div className="progress-circle small" style={{'--pct':total?`${Math.round(metrics.ready/total*100)}%`:'0%'} as React.CSSProperties}><span>{total?Math.round(metrics.ready/total*100)+'%':'—'}</span></div><div><b>문서 처리 상태</b><small>{sample?'실제 데이터 미연결':'AI ready 기준으로 완료 처리'}</small></div></div><div className="status-tiles"><span>완료 <b>{sample?'—':metrics.ready}</b></span><span>진행 중 <b>{sample?'—':metrics.processing}</b></span><span>실패 <b>{sample?'—':metrics.failed}</b></span></div></div>
    </div>
    <div className="home-bottomcards"><div className="panel recent"><div className="section-head"><div><h2>▤ 최근 저장 문서</h2><p>가장 최근에 저장하거나 변경한 기록이에요.</p></div><button onClick={()=>w.navigate('search')}>전체 보기 ›</button></div>{rows.length?rows.slice(0,6).map((row,i)=><div className="result-row" key={row.document_id||row.relative_path+i}><span>▤ {row.file_name||row.relative_path}</span><small>{labelStatus(statStatus(row))}</small></div>):<PanelEmpty message={sample?'데모에서는 파일을 전송하지 않아요.':'아직 조회된 문서가 없습니다.'}/>}</div>
    <div className="panel discovered"><div className="section-head"><div><h2>✧ 새롭게 발견한 관련 기록</h2><p>AI 분석 후 서버가 발견한 연결을 보여줘요.</p></div><button onClick={()=>w.navigate('related')}>전체 보기 ›</button></div>{w.notices.length?<div className="connection-card"><strong>{w.notices[0].title}</strong><p>{w.notices[0].message}</p>{sample&&<small className="demo-note">예시 알림 · 실제 AI 결과 아님</small>}<button className="outline" onClick={()=>void w.openNotice(w.notices[0].notification_id)}>연결된 문서 확인 →</button></div>:<PanelEmpty message="추천 알림이 아직 없어요."/>}</div></div>
    <div className="notification-strip"><div className="bigbell"><img src={bellImage} alt="" className="koko-bell bell-home"/></div><div><b>새 알림 {w.unread}건</b><p>{sample?'시연용 예시 알림입니다.':'서버에서 받은 알림'}</p></div><ul>{w.notices.slice(0,2).map(n=><li key={n.notification_id}><button type="button" className="quiet-link" onClick={()=>void w.openNotice(n.notification_id)}>{n.title}</button></li>)}</ul><button className="primary" onClick={()=>w.navigate('history')}>알림 내역 확인 ›</button></div>
  </PageShell>;
}

function FolderTreeRow({node,relative,depth}:{node:TreeNode;relative:string;depth:number}){
  const w=useWorkspace();const folder=node.kind==='folder';const excluded=isExcluded(relative,w.exclusions);const expanded=w.expanded.has(relative);
  // The root name is display-only; child relative paths use server canonical '/' separators.
  const visible=!w.onlyExcluded || excluded || [...w.exclusions].some(path=>!relative||path.startsWith(relative+'/'));
  if(!visible)return null;
  return <><div className={'tree-row'+(excluded?' excluded':'')} style={{'--indent':depth} as React.CSSProperties} role="treeitem" aria-expanded={folder?expanded:undefined}>
    {folder?<button type="button" className="expand-btn" onClick={()=>w.toggleExpanded(relative)} aria-label={`${node.name} ${expanded?'접기':'펼치기'}`}>{expanded?'▾':'▸'}</button>:<span className="expand-btn"/>}
    <span className="file-dot">{folder?'▱':'▤'}</span><span className="row-name" title={relative||node.name}>{node.name}</span>
    {node.error&&<small className="sync-warning">{node.error}</small>}
    {relative&&<button type="button" className={'tree-action'+(excluded?'':' remove')} onClick={()=>w.toggleExcluded(relative)}>{excluded?'복구':'제외'}</button>}
    </div>{folder&&expanded&&(node.children||[]).map((child,i)=><FolderTreeRow key={relative+'/'+child.name+'-'+i} node={child} relative={relative?relative+'/'+child.name:child.name} depth={depth+1}/>)}</>;
}
export function FolderPage(){
  const w=useWorkspace();const scan=w.scan;
  const onDrop=(e:DragEvent<HTMLElement>)=>{e.preventDefault();void w.dropFolder(Array.from(e.dataTransfer.files));};
  return <PageShell id="folders"><Heading eyebrow="파일 감지" title="기록으로 연결할 파일을 확인해요" subtitle="폴더를 선택하고, 분석할 파일을 트리에서 확인해 주세요." actions={<span className="demo-badge">{w.demo?'개발용 데모 · 전송 불가':'로컬 폴더 선택'}</span>}/>
    <div className="steps"><div className={!scan?'current':''}><b>1</b> 폴더 선택</div><span/><div className={scan?'current':''}><b>2</b> 트리 확인</div><span/><div><b>3</b> 저장 시작</div></div>
    {!scan?<div className="folder-empty" onDragOver={(e:React.DragEvent<HTMLElement>)=>e.preventDefault()} onDrop={onDrop} tabIndex={0} aria-label="폴더 선택 또는 끌어놓기"><div className="folder-empty-icon">▱</div><h2>아직 선택한 폴더가 없어요</h2><p>폴더를 선택하면 내부 구조가 여기에 표시돼요.</p><button disabled={w.scanning} className="primary" onClick={()=>void w.chooseFolder()}>{w.scanning?'폴더 확인 중…':'+ 폴더 선택하기'}</button><small>폴더 하나를 선택하거나 이 영역에 끌어놓으세요.</small></div>:
    <><div className="folder-hero" onDragOver={(e:React.DragEvent<HTMLElement>)=>e.preventDefault()} onDrop={onDrop}><div className="folder-symbol">▱</div><div><small>선택한 로컬 폴더</small><strong>{scan.tree.name}</strong><p>{scan.path}</p></div><button className="outline" onClick={()=>void w.chooseFolder()} disabled={w.scanning}>＋ 폴더 변경</button></div>
      <div className="folder-grid"><div className="panel tree-panel"><div className="section-head"><div><h2>저장할 파일을 확인해요</h2><p>제외 항목은 업로드 대상에서 빠집니다.</p></div><label className="switch-line"><input checked={w.onlyExcluded} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setOnlyExcluded(e.target.checked)} type="checkbox"/> 제외 항목만 보기</label></div><div className="file-tree" role="tree"><FolderTreeRow node={scan.tree} relative="" depth={0}/></div><button type="button" className="quiet-link" onClick={w.resetExclusions}>↶ 모든 제외 항목 복구</button></div>
      <div className="panel tree-summary"><h2>트리 확인 요약</h2><p>선택한 폴더의 파일을 점검했어요.</p><div className="summary-pair"><strong>✓ 포함 <span>{w.filePaths.length-w.excludedCount}</span>개</strong><strong>× 제외 <span>{w.excludedCount}</span>개</strong></div><div className="summary-stat"><span>파일</span><b>{w.filePaths.length}개</b></div><div className="summary-stat"><span>제외 목록</span><b>{w.exclusions.size}개 경로</b></div><div className="soft-info">ⓘ 제외된 파일과 하위 폴더는 서버에 업로드되지 않습니다.</div><label className="device-input-label" htmlFor="device-name">이 PC의 이름</label><input id="device-name" className="device-input" maxLength={64} value={w.deviceName} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setDeviceName(e.target.value)}/><button className="primary wide" disabled={w.demo||!!scan.truncated||!!scan.exclusionsWarning||w.busy!==null||w.filePaths.length===w.excludedCount} onClick={()=>void w.beginUpload()}>저장 시작 →</button><small className="inline-warning">{scan.exclusionsWarning||(scan.truncated?'파일 개수 또는 깊이 제한을 초과해 업로드할 수 없습니다.':w.demo?'데모 모드에서는 실제 업로드하지 않습니다.':'')}</small><small className="sync-consent-hint">실제 업로드 시 1회 업로드와 자동 동기화 중 선택할 수 있습니다. 자동 동기화·삭제는 명시적 동의가 필요합니다.</small></div></div>
    </>}
  </PageShell>;
}

export function ProgressPage(){
  const w=useWorkspace();const p=w.session.progress;const total=Number(p?.selected||w.filePaths.length-w.excludedCount||0);const sent=Number(p?.sent||0);const percent=total?Math.min(100,Math.round(sent/total*100)):0;
  const active=w.session.running;
  const byPath=new Map(w.derivedRows.map(row=>[row.relative_path,statStatus(row)]));
  return <PageShell id="progress"><Heading eyebrow="문서 업로드" title="기록을 준비하고 있어요" subtitle="원본 업로드와 AI 분석은 서로 다른 단계예요." actions={<span className="demo-badge">{w.demo?'시연 상태':active?'진행 중':'현재 상태'}</span>}/>
    <div className="panel process-panel"><div className="upload-illustration">▱ <span>⇧</span></div><h2>{active?'문서를 저장하고 있어요':'업로드 요청 처리 상태'}</h2><p>다른 메뉴로 이동해도 Electron Main의 업로드 세션은 유지됩니다.</p><div className="progress-circle large" style={{'--pct':`${percent}%`} as React.CSSProperties}><span>{percent}%</span></div>
      <div className="process-steps"><span className="selected">① 파일 업로드</span><span>→</span><span>② AI 분석</span><span>→</span><span>③ 결과 확인</span></div>
      <div className="progress-metrics"><div><small>전체 대상</small><strong>{total}개</strong></div><div><small>전송</small><strong>{sent}개</strong></div><div><small>실패</small><strong>{p?.failed||0}개</strong></div><div><small>대기</small><strong>{Math.max(0,total-sent)}개</strong></div></div>
      <p role="status">현재 단계: {String(p?.stage||'확인 중')}</p>
      {w.treeRows.length>0&&<div className="progress-folder-tree" aria-label="폴더 구조별 진행 상태">{w.treeRows.slice(0,240).map(({relative,node,depth},index)=><div className="progress-tree-row" style={{paddingLeft:12+depth*17}} key={relative+'-'+index}><span>{node.kind==='folder'?'▱':'▤'} {node.name}</span><small>{node.kind==='file'?labelStatus(byPath.get(relative)||'pending'):'폴더'}</small></div>)}{w.treeRows.length>240&&<small>첫 240개 항목만 표시됩니다. 상세 결과에서 전체 상태를 확인하세요.</small>}</div>}
      <div className="process-list">{w.derivedRows.length?w.derivedRows.slice(0,100).map((row,i)=><div className="process-row" key={row.relative_path+i}><span>{row.relative_path}</span><em>{labelStatus(statStatus(row))}</em></div>):<PanelEmpty message="업로드 진행 중 파일별 상태는 서버 확인 후 표시돼요."/>}</div>
      <div className="soft-info">ⓘ R2 원본 업로드 후에도 AI가 `ready`가 될 때까지 최종 완료로 표시하지 않습니다.</div><div className="actions center"><button className="primary" onClick={()=>w.navigate('home')}>작업실로 이동</button><button className="outline" onClick={()=>w.navigate('result')}>현재 결과 보기 →</button></div></div>
  </PageShell>;
}

function FileRow({row}:{row:DocumentRow}){
  const w=useWorkspace();const status=statStatus(row),failed=['upload_failed','processing_failed'].includes(status);
  return <div className="result-row"><span>{status==='ready'?'✓':failed?'!':'◷'}　{row.relative_path}</span><small className={failed?'bad':''}>{labelStatus(status)}{row.error?' · '+row.error:''}</small><div className="doc-actions">
    {row.document_id&&<button className="outline" onClick={()=>void w.showDocument(row)}>상세 상태</button>}
    {row.document_id&&status==='ready'&&<button className="outline" onClick={()=>void w.download(row.document_id!,row.file_name||row.relative_path.split('/').pop()||'download',rowVersion(row)||1)}>원본 다운로드</button>}
    {failed&&<button className="outline" disabled={row.retryable===false||!!w.busy} onClick={()=>void w.retryOne(row)}>다시 시도</button>}
    </div></div>;
}
export function ResultPage(){
  const w=useWorkspace();const c=w.metrics;const filtered=w.derivedRows.filter(r=>{
    const s=statStatus(r);return w.resultFilter==='all'||w.resultFilter==='ready'&&s==='ready'||w.resultFilter==='pending'&&['uploaded','processing','pending'].includes(s)||w.resultFilter==='failed'&&['upload_failed','processing_failed'].includes(s)||w.resultFilter==='excluded'&&s==='excluded';
  });
  return <PageShell id="result"><Heading eyebrow="저장 결과" title="문서 처리 결과를 확인하세요" subtitle="업로드 상태와 AI 분석 상태를 구분해서 보여드려요." actions={<button className="outline" onClick={()=>void w.refreshStatus()}>↻ 서버 상태 새로고침</button>}/>
    <div className="result-hero"><div className="result-icon">✓</div><div className="result-message"><h2>{w.session.running?'파일을 전송 중이에요':w.session.error?'업로드 중 오류가 발생했어요':'문서 처리 결과'}</h2><p>{w.session.error||w.statusError||'AI 분석이 ready 상태인 파일만 최종 완료입니다.'}</p><div className="actions"><button className="primary" onClick={()=>w.setResultExpanded(!w.resultExpanded)}>{w.resultExpanded?'자세히 접기':'자세히 보기'} →</button><button className="outline" onClick={()=>w.navigate('search')}>⌕ 기록 검색하기</button>{c.failed>0&&<button className="outline" disabled={!!w.busy||w.demo} onClick={()=>void w.retryAll()}>↻ 실패 파일 전체 다시 시도</button>}</div></div>
    <div className="result-stat"><small>원본 업로드 성공</small><b>{c.uploaded}개</b></div><div className="result-stat"><small>AI 분석 완료</small><b>{c.ready}개</b></div><div className="result-stat"><small>분석 중</small><b>{c.processing}개</b></div><div className="result-stat error"><small>실패</small><b>{c.failed}개</b></div></div>
    {w.resultExpanded&&<div className="panel results-panel"><div className="section-head"><div><h2>처리 결과 상세</h2><p>실패 항목을 먼저 확인하고 다시 시도할 수 있어요.</p></div><button onClick={()=>w.navigate('folders')}>폴더 관리 ›</button></div>
      <div className="result-tabs">{(['all','ready','pending','failed','excluded'] as const).map((f,i)=><button type="button" key={f} className={w.resultFilter===f?'active':''} onClick={()=>w.setResultFilter(f)}>{['전체','완료','진행 중','실패','제외'][i]}</button>)}</div>
      <div className="results-list">{filtered.length?filtered.sort((a,b)=>Number(['upload_failed','processing_failed'].includes(statStatus(b)))-Number(['upload_failed','processing_failed'].includes(statStatus(a)))).map((r,i)=><FileRow key={r.relative_path+i} row={r}/>):<PanelEmpty message="표시할 처리 결과가 없습니다."/>}</div>
    </div>}
  </PageShell>;
}

export function NotificationHistoryPage(){
  const w=useWorkspace();const rows=w.notices;
  return <PageShell id="history"><Heading eyebrow="YOUR QUIET COMPANION" title="알림 내역" subtitle="코코가 전해준 알림을 시간순으로 확인하세요." actions={<div className="notification-overview"><img src={bellImage} alt="" className="koko-bell bell-overview"/> 새 알림 <b>{w.unread}개</b></div>}/>
    <div className="notice-filters"><button className={w.noticeFilter==='all'?'selected':''} onClick={()=>w.setNoticeView('all')}>전체</button><button className={w.noticeFilter==='unread'?'selected':''} onClick={()=>w.setNoticeView('unread')}>읽지 않음</button><button className="on-right" onClick={()=>void w.markAllRead()} disabled={w.demo?w.unread===0:w.noticeLoading}>현재 페이지 모두 읽음</button></div>
    <div className="panel notice-list" aria-live="polite">{w.noticeLoading?<PanelEmpty message="알림 불러오는 중…"/>:w.noticeError?<PanelEmpty message={'알림을 불러오지 못했어요: '+w.noticeError}/>:rows.length?rows.map(n=><div key={n.notification_id} className="notice-row" onClick={()=>void w.openNotice(n.notification_id)}><span className="notice-icon"><img src={bellImage} alt="" className="koko-bell"/></span><div className="notice-text"><strong>{n.title}</strong><small>{new Date(n.created_at).toLocaleString('ko-KR')} · 관련 문서 {n.related_document_count}개</small></div>{!n.is_read&&<span className="notice-new" aria-label="읽지 않음"/>}<button className="outline" onClick={(e:React.MouseEvent<HTMLButtonElement>)=>{e.stopPropagation();void w.openNotice(n.notification_id);}}>상세 보기 →</button></div>):<PanelEmpty message="표시할 알림이 없습니다."/>}</div>
    <div className="notice-page-actions"><span role="status">{w.noticeOffset+1}–{w.noticeOffset+rows.length} / {w.noticeTotal}건 {w.demo?'· 예시':''}</span><button className="outline" disabled={w.noticeOffset===0||w.noticeLoading} onClick={()=>void w.loadNotices(Math.max(0,w.noticeOffset-10))}>← 이전 페이지</button><button className="outline" disabled={rows.length<10||w.noticeLoading} onClick={()=>void w.loadNotices(w.noticeOffset+10)}>다음 페이지 →</button><button className="outline" onClick={()=>void w.loadNotices()}>↻ 새로고침</button></div>
  </PageShell>;
}

function VerifiedDocumentActions({file}:{file:NoticeDocument}){
  const w=useWorkspace();const [availability,setAvailability]=useState<{available:boolean;reason?:string|null}|null>(null);
  useEffect(()=>{let cancel=false;setAvailability(null);if(w.demo||!file.document_id||!file.version){setAvailability({available:false,reason:'시연용 문서'});return;}
    void w.api.canOpenNotificationDocument({documentId:file.document_id,version:file.version}).then(r=>{if(!cancel)setAvailability(r);}).catch(()=>{if(!cancel)setAvailability({available:false,reason:'현재 PC에서 파일 확인 불가'});});return()=>{cancel=true;};
  },[w.api,w.demo,file.document_id,file.version]);
  return <div className="actions doc-actions"><button className="primary" disabled={!availability?.available} title={availability?.reason||undefined} onClick={()=>void w.reveal(file.document_id,file.version)}>파일 위치 열기</button>
    <button className="outline" disabled={!availability?.available} onClick={()=>void w.openLocal(file.document_id,file.version)}>로컬에서 열기</button>
    <button className="outline" disabled={w.demo||!file.document_id} onClick={()=>void w.download(file.document_id,file.file_name,file.version)}>원본 다운로드</button>
    {availability===null&&<small>로컬 원본 확인 중…</small>}</div>;
}
export function NotificationDetailPage(){
  const w=useWorkspace(),detail=w.noticeDetail;const docs=detail?[detail.source_document,...detail.related_documents]:[];
  return <PageShell id="detail"><Heading eyebrow="YOUR QUIET COMPANION" title="알림 기록" subtitle="KOKO가 발견한 연결과 주요 근거를 확인하세요." actions={<button className="outline" onClick={()=>w.navigate('history')}>← 알림 목록으로</button>}/>
    <div className="detail-grid"><div className="panel detail-sidebar"><div className="section-head"><h2>모든 알림</h2><span>{w.noticeTotal}</span></div>{w.notices.map(n=><button key={n.notification_id} className={'mini-notice'+(w.chosenNotice===n.notification_id?' selected':'')} onClick={()=>void w.openNotice(n.notification_id)}><b>{n.title}</b><small>{new Date(n.created_at).toLocaleString('ko-KR')}</small></button>)}</div>
    <div className="panel detail-main">{w.detailLoading?<PanelEmpty message="알림 상세를 불러오는 중…"/>:!detail?<PanelEmpty message="알림 목록에서 기록을 선택해 주세요."/>:<><div className="detail-category"><img src={bellImage} alt="" className="koko-bell bell-category"/> 문서 연결 알림 {w.demo&&<span className="demo-label">예시 데이터</span>}</div>
      <h2>{detail.title}</h2><p>{detail.message}</p><div className="detail-meta"><div>◷ 발견 시각 <b>{new Date(detail.created_at).toLocaleString('ko-KR')}</b></div><div>▤ 기준 문서 <b>{detail.source_document.file_name}</b></div></div>
      <h3>연결된 문서</h3>{docs.map((d,i)=><div key={d.document_id+'-'+i} className="evidence"><b>{d.file_name} · v{d.version}</b><p>{d.connection_reason||'기준 문서'}</p><VerifiedDocumentActions file={d}/></div>)}
      <div className="soft-info">ⓘ 현재 API에서 제공하는 연결 이유만 표시합니다. 원문 근거 구절은 별도 데이터가 없으면 생성하지 않습니다.</div>
    </>}</div></div>
  </PageShell>;
}

function SearchHitRow({hit,checked,checking}:{hit:SearchHit;checked:{available:boolean;reason?:string|null}|undefined;checking:boolean}){
  const w=useWorkspace();const available=checked?.available===true;
  return <div className="search-hit"><div className="search-hit-head"><button className="search-hit-title" title={checked?.reason||'파일 위치 열기'} disabled={!available} onClick={()=>void w.reveal(hit.document_id,hit.version)}>{hit.file_name||hit.relative_path}</button><small>v{hit.version} {typeof hit.score==='number'?'· 유사도 '+Math.round(hit.score*100)+'%':''}</small></div><small className="search-hit-path">{hit.relative_path}</small><p>{hit.snippet||'검색 결과 본문 미제공'}</p><div className="doc-actions"><button className="outline" disabled={!available} title={checked?.reason||undefined} onClick={()=>void w.reveal(hit.document_id,hit.version)}>파일 위치 열기</button><button className="outline" disabled={!available} onClick={()=>void w.openLocal(hit.document_id,hit.version)}>로컬에서 열기</button><button className="outline" disabled={!hit.document_id||w.demo} onClick={()=>void w.download(hit.document_id,hit.file_name,hit.version)}>원본 다운로드</button>{checking&&!checked&&<small>현재 PC 확인 중…</small>}{!checking&&checked&&!checked.available&&<small>{checked.reason||'현재 PC에 원본이 없습니다.'}</small>}</div></div>;
}
export function SearchPage(){
  const w=useWorkspace();const submit=(e:FormEvent)=>{e.preventDefault();void w.doSearch();};
  return <PageShell id="search"><Heading eyebrow="SEARCH MY RECORDS" title="기록 검색" subtitle="기억나는 단어로 저장된 기록을 찾아보세요."/>
    <form className="search-main" onSubmit={submit}><span>⌕</span><input value={w.searchTerm} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setSearchTerm(e.target.value)} placeholder="문서명 또는 기억나는 내용을 입력하세요"/><button type="button" onClick={()=>{w.setSearchTerm('');void w.doSearch('');}}>×</button><button type="submit" className="primary" disabled={w.searchLoading}>{w.searchLoading?'검색 중…':w.demo?'예시 검색':'AI 검색'}</button></form>
    <p className="search-live-hint">{w.demo?'DEMO: 로컬 예시 파일명을 검색합니다. 실제 서버 데이터가 아닙니다.':'AI 분석이 완료된 서버 문서를 검색합니다.'}</p><div className="panel simple-results" role="status" aria-live="polite">
      {w.searchError?<PanelEmpty message={'검색 실패: '+w.searchError}/>:w.searchLoading?<PanelEmpty message="AI 검색 중…"/>:!w.searchSubmitted?<PanelEmpty message="검색어를 입력하고 Enter를 눌러 주세요."/>:w.searchResults.length?w.searchResults.map((hit,i)=><SearchHitRow key={hit.document_id+'|'+hit.version+'|'+(hit.chunk_id||i)} hit={hit} checked={w.localFiles[hit.document_id+'|'+hit.version]} checking={w.fileCheckBusy}/>):<PanelEmpty message="일치하는 검색 결과가 없습니다."/>}
    </div><p className="demo-footnote">{w.demo?'시연용 목록 · 서버 검색 없음':'실제 API · AI 의미 검색 · 기기별 파일 위치 검증'}</p>
  </PageShell>;
}
export function RelatedRecordsPage(){
  const w=useWorkspace();return <PageShell id="related"><Heading eyebrow="RELATED RECORDS" title="관련 기록" subtitle="AI가 관련된 기록을 조용히 모아뒀어요."/>
    <div className="panel related-big">{w.notices.length?w.notices.map(n=><div className="live-related-item" key={n.notification_id}><div className="live-related-copy"><strong>{n.title}</strong><p>{n.message}</p><small>{new Date(n.created_at).toLocaleString('ko-KR')} · 관련 문서 {n.related_document_count}개</small></div><button className="outline" onClick={()=>void w.openNotice(n.notification_id)}>연결 이유 보기 →</button></div>):<PanelEmpty message={w.demo?'예시 관련 기록이 없습니다.':'서버에 등록된 관련 기록이 없습니다.'}/>}</div>
  </PageShell>;
}
export function SettingsPage(){
  const w=useWorkspace();return <PageShell id="settings"><Heading eyebrow="SETTINGS" title="코코 설정" subtitle="로그인과 연결 상태, 자동 동기화를 관리하세요."/>
    <div className="panel settings-panel"><h2>화면 테마</h2><p>다크모드를 켜면 작업실·로그인·팝업·코코 말풍선에 적용돼요.</p><label className="theme-setting-row"><span><strong>다크모드</strong><small>{w.theme==='dark'?'다크모드 사용 중':'라이트모드 사용 중'}</small></span><input type="checkbox" role="switch" aria-label="다크모드 사용" checked={w.theme==='dark'} onChange={()=>void w.toggleTheme()}/></label>
      <hr/><h2>파일 자동 동기화</h2><p>동의한 폴더만 파일 추가·수정·확정된 삭제를 동기화합니다. 서버 원본 삭제는 되돌리기 어려울 수 있습니다.</p>
      <div className="sync-status" role="status">{w.demo?<PanelEmpty message="데모에서는 실제 동기화를 실행하지 않습니다."/>:w.syncError?<PanelEmpty message={'동기화 상태 조회 실패: '+w.syncError}/>:w.syncFolders.length?w.syncFolders.map(s=><div className="sync-folder" key={s.folderId}><strong>▱ {s.name} · {s.connected?(s.watching?'실시간 감시 + 주기 검사':'주기 검사'):'연결 안 됨'}</strong><small>동기화 {s.synced||0}개 · 자동 업로드 {s.autoUploads||0}개</small>{s.lastError&&<small className="sync-warning">검사 실패: {s.lastError}</small>}{s.missing?.length?<small className="sync-warning">누락 {s.missing.length}개 · 자동 삭제 {s.deleteEnabled?'신규 동의 · 실제 삭제 검증 후':'동의 없음'}</small>:null}<div className="sync-actions"><button className="outline" onClick={()=>void w.rescanSync(s.folderId)}>변경 사항 다시 검사</button><button className="outline" onClick={()=>void w.stopSync(s.folderId)}>자동 동기화 중지</button></div></div>):<PanelEmpty message="자동 동기화 중인 폴더가 없어요."/>}</div>
      <button className="outline" onClick={()=>void w.refreshSync()}>↻ 동기화 상태 확인</button><hr/><h2>서버 및 로그인 상태</h2><p>{w.demo?'개발용 UI 시연 · 서버 미연결':w.overview?.connected?'서버 연결됨':w.overviewError||'서버 연결 상태 확인 중'}</p><p className="real-data-indicator">{w.demo?'실제 API를 호출하지 않습니다.':`연결 폴더 ${w.overview?.folders?.length??'—'}개 · 조회 문서 ${w.documents.length}개`}</p><button className="outline" onClick={()=>void w.refreshOverview()}>↻ 서버 데이터 불러오기</button><button className="primary" disabled={w.demo} onClick={()=>void w.api.openAuth()}>소셜 로그인·계정 관리 열기</button>
      <hr/><h2>조용한 알림</h2><label><input type="checkbox" checked={w.focus} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setFocus(e.target.checked)}/> 집중 모드: 알림을 조용히 모으기</label><hr/><h2>UI 시연</h2><p>시연 모드는 npm run demo로 실행합니다. 실제 파일 업로드와 AI 분석은 수행하지 않습니다.</p></div>
  </PageShell>;
}
