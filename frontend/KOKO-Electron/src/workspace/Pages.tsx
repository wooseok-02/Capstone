import {useEffect,useState} from 'react';
import type * as React from 'react';
import type {DragEvent,FormEvent} from 'react';
import petImage from '../../assets/koko-pet.png';
import bellImage from '../../assets/koko-notification-bell.png';
import {counts,isExcluded,labelStatus,rowVersion,statStatus} from './model';
import type {ScanResponse,DocumentRow,NoticeDocument,SearchHit,TreeNode} from './model';
import {useWorkspace} from './useWorkspaceModel';
import {NOTICE_PAGE_SIZE,noticePageNumbers,noticePageOffset,noticeTotalPages,formatNoticeDate} from '../../lib/notification-pagination.ts';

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
    <form className="search-main" onSubmit={(e:FormEvent)=>{e.preventDefault();w.navigate('search');void w.doSearch(w.searchTerm);}}><span>⌕</span><input maxLength={2000} value={w.searchTerm} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setSearchTerm(e.target.value)} placeholder="문서명이나 기억나는 내용을 검색하세요." aria-label="기록 검색"/><kbd>Enter</kbd></form>
    <div className="home-topcards"><div className="hero"><img src={petImage} alt="코코 고양이"/><div><small>오늘도 코코와 함께</small><h2>연결된 기록을 분석하고,<br/>새로운 연관성을 찾아가고 있어요.</h2><button type="button" className="text-link" onClick={()=>w.navigate('folders')}>+ 내 문서 연결하기 ›</button></div></div>
      <div className="metric"><div className="metric-title"><span className="iconbox">▱</span><b>연결된 폴더</b><button type="button" onClick={()=>w.navigate('manage')}>관리하기 ›</button></div><strong>{sample?'시연 화면':w.overview?.folders?.length??'—'}</strong><p>{sample?'데모 전용 · 실서버 연결 없음':w.overviewError?'조회 오류: '+w.overviewError:'서버 등록 폴더'}</p><div className="folder-tags">{!sample?w.overview?.folders?.slice(0,3).map(f=><span key={f.id}>▱ {f.name}</span>):<span>예시 화면입니다</span>}</div></div>
      <div className="metric"><div className="metric-title"><span className="iconbox">✧</span><b>분석 상태</b><button type="button" onClick={()=>w.navigate('result')}>처리 현황 보기 ›</button></div><div className="analysis-summary"><div className="progress-circle small" style={{'--pct':total?`${Math.round(metrics.ready/total*100)}%`:'0%'} as React.CSSProperties}><span>{total?Math.round(metrics.ready/total*100)+'%':'—'}</span></div><div><b>문서 처리 상태</b><small>{sample?'실제 데이터 미연결':'AI ready 기준으로 완료 처리'}</small></div></div><div className="status-tiles"><span>완료 <b>{sample?'—':metrics.ready}</b></span><span>진행 중 <b>{sample?'—':metrics.processing}</b></span><span>실패 <b>{sample?'—':metrics.failed}</b></span></div></div>
    </div>
    <div className="home-bottomcards"><div className="panel recent"><div className="section-head"><div><h2>▤ 최근 저장 문서</h2><p>가장 최근에 저장하거나 변경한 기록이에요.</p></div><button onClick={()=>w.navigate('search')}>전체 보기 ›</button></div>{rows.length?rows.slice(0,6).map((row,i)=><div className="result-row" data-status={phase(row)} key={row.document_id||row.relative_path+i}><span>▤ {row.file_name||row.relative_path}</span><small>{labelStatus(statStatus(row))}</small></div>):<PanelEmpty message={sample?'데모에서는 파일을 전송하지 않아요.':'아직 조회된 문서가 없습니다.'}/>}</div>
    <div className="panel discovered"><div className="section-head"><div><h2>✧ 새롭게 발견한 관련 기록</h2><p>AI 분석 후 서버가 발견한 연결을 보여줘요.</p></div><button onClick={()=>w.navigate('related')}>전체 보기 ›</button></div>{w.notices.length?<div className="connection-card"><strong>{w.notices[0].title}</strong><p>{w.notices[0].related_document_count}개의 연결 문서가 있어요.</p>{sample&&<small className="demo-note">예시 알림 · 실제 AI 결과 아님</small>}<button className="outline" onClick={()=>void w.openNotice(w.notices[0].notification_id)}>연결된 문서 확인 →</button></div>:<PanelEmpty message="추천 알림이 아직 없어요."/>}</div></div>
    <div className="notification-strip"><div className="bigbell"><img src={bellImage} alt="" className="koko-bell bell-home"/></div><div><b>새 알림 {w.unread}건</b><p>{sample?'시연용 예시 알림입니다.':'서버에서 받은 알림'}</p></div><ul>{w.notices.slice(0,2).map(n=><li key={n.notification_id}><button type="button" className="quiet-link" onClick={()=>void w.openNotice(n.notification_id)}>{n.title}</button></li>)}</ul><button className="primary" onClick={()=>w.navigate('history')}>알림 내역 확인 ›</button></div>
  </PageShell>;
}

function FolderTreeRow({item,node,relative,depth}:{item:ScanResponse;node:TreeNode;relative:string;depth:number}){
  const w=useWorkspace();const folder=node.kind==='folder';const paths=w.excluded(item),locked=isExcluded(relative,w.locked(item)),excluded=isExcluded(relative,paths),k=item.token+'/'+relative;
const expanded=w.onlyExcluded||item.single||(!relative?!w.expanded.has(k):w.expanded.has(k))
const inherited=excluded&&!paths.has(relative)

  // The root name is display-only; child relative paths use server canonical '/' separators.
  const visible=!w.onlyExcluded || excluded || [...paths].some(path=>!relative||path.startsWith(relative+'/'));
  if(!visible)return null;
  return <><div className={'tree-row'+(excluded?' excluded':'')} style={{'--indent':depth} as React.CSSProperties} role="treeitem" aria-expanded={folder?expanded:undefined}>
    {folder?<button type="button" className="expand-btn" onClick={()=>w.toggleExpanded(k)} aria-label={`${node.name} ${expanded?'접기':'펼치기'}`}>{expanded?'▾':'▸'}</button>:<span className="expand-btn"/>}
    <span className="file-dot">{folder?'▱':'▤'}</span><span className="row-name" style={{cursor:folder?'pointer':undefined}} onClick={()=>folder&&w.toggleExpanded(k)} title={relative||node.name}>{node.name}</span>
    {node.error&&<small className="sync-warning">{node.error}</small>}
    {locked?<small>서버 제외</small>:inherited?<small>상위 폴더 제외</small>:relative&&<button type="button" className={'tree-action'+(excluded?'':' remove')} onClick={()=>w.toggleExcluded(item,relative)}>{excluded?'복구':'제외'}</button>}
    </div>{folder&&expanded&&(node.children||[]).map((child,i)=><FolderTreeRow item={item} key={relative+'/'+child.name+'-'+i} node={child} relative={relative?relative+'/'+child.name:child.name} depth={depth+1}/>)}</>;
}
export function FolderPage(){
  const w=useWorkspace();const scan=w.scan;
  const onDrop=(e:DragEvent<HTMLElement>)=>{e.preventDefault();void w.dropFolder(Array.from(e.dataTransfer.files));};
  return <PageShell id="folders"><Heading eyebrow="폴더 업로드" title="기록으로 연결할 파일을 확인해요" subtitle="폴더와 개별 파일을 추가한 다음 전송할 항목을 확인하세요." actions={<span className="demo-badge">{w.demo?'개발용 데모 · 전송 불가':'로컬 파일 · 폴더'}</span>}/>
    <div className="steps"><div className={!scan?'current':''}><b>1</b> 폴더 선택</div><span/><div className={scan?'current':''}><b>2</b> 트리 확인</div><span/><div><b>3</b> 저장 시작</div></div>
    {!scan?<div className="folder-empty" onDragOver={(e:React.DragEvent<HTMLElement>)=>e.preventDefault()} onDrop={onDrop} tabIndex={0} aria-label="폴더 선택 또는 끌어놓기"><div className="folder-empty-icon">▱</div><h2>어떤 기록을 저장할까요?</h2><p>폴더의 하위 항목을 펼쳐 파일별로 제외할 수 있어요.</p><div className="actions"><button disabled={w.scanning||w.session.running} className="primary" onClick={()=>void w.chooseFolder()}>＋ 폴더 선택</button><button className="outline" disabled={w.scanning||w.session.running} onClick={()=>void w.chooseFolder(true)}>＋ 파일 선택</button></div><small>여러 항목을 한 번에 끌어놓을 수 있어요.</small></div>:
    <><div className="folder-hero" onDragOver={(e:React.DragEvent<HTMLElement>)=>e.preventDefault()} onDrop={onDrop}><div className="folder-symbol">▱</div><div><strong>폴더 {w.scans.filter(x=>!x.single).length}개 · 개별 파일 {w.scans.filter(x=>x.single).length}개</strong><p>개별 파일은 한 번만 전송해요.</p></div><div className="actions"><button className="outline" disabled={w.scanning||w.session.running} onClick={()=>void w.chooseFolder()}>＋ 폴더 추가</button><button className="outline" disabled={w.scanning||w.session.running} onClick={()=>void w.chooseFolder(true)}>＋ 파일 추가</button></div></div>
      <div className="folder-grid"><div className="panel tree-panel"><div className="section-head"><div><h2>저장할 파일을 확인해요</h2><p>제외 항목은 업로드 대상에서 빠집니다.</p></div><label className="switch-line"><input checked={w.onlyExcluded} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setOnlyExcluded(e.target.checked)} type="checkbox"/> 제외 항목만 보기</label></div><div className="file-tree" role="tree">{w.scans.map(item=><section key={item.token}>{(!w.onlyExcluded||w.excluded(item).size>0)&&<><div className="batch-head"><small>{item.registered?'등록됨 · ':''}{item.path}{item.truncated?' · 탐색 한도 초과':''}</small><button className="outline" onClick={()=>w.remove(item.token)}>목록에서 제거</button></div><FolderTreeRow item={item} node={item.tree} relative="" depth={0}/></>}</section>)}</div><button type="button" className="quiet-link" onClick={w.resetExclusions}>↶ 모든 제외 항목 복구</button></div>
      <div className="panel tree-summary"><h2>트리 확인 요약</h2><p>선택한 폴더의 파일을 점검했어요.</p><div className="summary-pair"><strong>✓ 포함 <span>{w.filePaths.length-w.excludedCount}</span>개</strong><strong>× 제외 <span>{w.excludedCount}</span>개</strong></div><div className="summary-stat"><span>파일</span><b>{w.filePaths.length}개</b></div><div className="summary-stat"><span>제외 목록</span><b>{w.scans.reduce((n,s)=>n+w.excluded(s).size,0)}개 경로</b></div><div className="soft-info">ⓘ 제외된 파일과 하위 폴더는 서버에 업로드되지 않습니다.</div><label className="device-input-label" htmlFor="device-name">이 PC의 이름</label><input id="device-name" className="device-input" maxLength={64} value={w.deviceName} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setDeviceName(e.target.value)}/><button className="primary wide" disabled={w.demo||w.scanning||w.session.running||w.scans.some(s=>s.truncated)||!!scan.exclusionsWarning||w.busy!==null||w.filePaths.length===w.excludedCount} onClick={()=>void w.beginUpload()}>저장 시작 →</button><small className="inline-warning">{scan.exclusionsWarning||(w.scans.some(s=>s.truncated)?'파일 개수 또는 깊이 제한을 초과해 업로드할 수 없습니다.':w.demo?'데모 모드에서는 실제 업로드하지 않습니다.':'')}</small><small className="sync-consent-hint">실제 업로드 시 1회 업로드와 자동 동기화 중 선택할 수 있습니다. 자동 동기화·삭제는 명시적 동의가 필요합니다.</small></div></div>
    </>}
  </PageShell>;
}

export function ProgressPage(){
  const w=useWorkspace();const p=w.session.progress;const total=Number(p?.selected||w.filePaths.length-w.excludedCount||0);const sent=Number(p?.sent||0);const percent=total?Math.min(100,Math.round(sent/total*100)):0;
  const active=w.session.running;
  return <PageShell id="progress"><Heading eyebrow="문서 업로드" title="기록을 준비하고 있어요" subtitle="원본 업로드와 AI 분석은 서로 다른 단계예요." actions={<span className="demo-badge">{w.demo?'시연 상태':active?'진행 중':'현재 상태'}</span>}/>
    <div className="panel process-panel"><div className="upload-illustration">▱ <span>⇧</span></div><h2>{active?'문서를 저장하고 있어요':'업로드 요청 처리 상태'}</h2><p>다른 메뉴로 이동해도 Electron Main의 업로드 세션은 유지됩니다.</p><div className="progress-circle large" style={{'--pct':`${percent}%`} as React.CSSProperties}><span>{percent}%</span></div>
      <div className="process-steps"><span className="selected">① 파일 업로드</span><span>→</span><span>② AI 분석</span><span>→</span><span>③ 결과 확인</span></div>
      <div className="progress-metrics"><div><small>전체 대상</small><strong>{total}개</strong></div><div><small>전송</small><strong>{sent}개</strong></div><div><small>실패</small><strong>{p?.failed||0}개</strong></div><div><small>대기</small><strong>{Math.max(0,total-sent)}개</strong></div></div>
      <p role="status">{p?.folder?String(p.index)+' / '+String(p.groups)+' · '+String(p.folder)+' · '+String(p.localSent||0)+' / '+String(p.localTotal):'업로드 준비 중'}</p>
      <div className="process-list">{w.derivedRows.length?w.derivedRows.slice(0,100).map((row,i)=><div className="process-row" key={row.relative_path+i}><span>{w.overview?.folders?.find(f=>f.id===row.folder_id)?.name} / {row.relative_path}</span><em>{labelStatus(statStatus(row))}</em></div>):<PanelEmpty message="업로드 진행 중 파일별 상태는 서버 확인 후 표시돼요."/>}</div>
      <div className="soft-info">ⓘ R2 원본 업로드 후에도 AI가 `ready`가 될 때까지 최종 완료로 표시하지 않습니다.</div><div className="actions center"><button className="primary" onClick={()=>w.navigate('home')}>작업실로 이동</button><button className="outline" onClick={()=>w.navigate('result')}>현재 결과 보기 →</button></div></div>
  </PageShell>;
}

function FileRow({row}:{row:DocumentRow}){
  const w=useWorkspace();const status=statStatus(row),failed=['upload_failed','processing_failed'].includes(status);
  return <div className="result-row" data-status={phase(row)}><span>{status==='ready'?'✓':failed?'!':'◷'}　{row.relative_path}</span><small className={failed?'bad':''}>{phase(row)} · {String(row.updated_at||row.created_at||"").replace("T"," ").slice(0,16)}{row.error?' · '+row.error:''}</small><div className="doc-actions">
    {!w.demo&&row.document_id&&<button className="outline" onClick={()=>void w.showDocument(row)}>상세 상태</button>}
    {!w.demo&&row.document_id&&status==='ready'&&<button className="outline" onClick={()=>void w.download(row.document_id!,row.file_name||row.relative_path.split('/').pop()||'download',rowVersion(row)||1)}>원본 다운로드</button>}
    {failed&&<button className="outline" disabled={row.retryable===false||!!w.busy} onClick={()=>void w.retryOne(row)}>다시 시도</button>}
    </div></div>;
}
function groups(w:ReturnType<typeof useWorkspace>){
 const map=new Map((w.overview?.folders||[]).map(f=>[f.id,{...f,rows:[] as DocumentRow[]}]))
 for(const row of w.derivedRows){
   const id=row.folder_id||w.session.result?.folderId||'local'
   if(!map.has(id))map.set(id,{id,name:id.startsWith('local')?'로컬 업로드':'폴더 '+id.slice(0,8),rows:[]})
   map.get(id)!.rows.push(row)
 }
 return [...map.values()]
}
function phase(r:DocumentRow){
 const s=statStatus(r)
 return s==='ready'?'분석 완료':s.endsWith('failed')?'실패':s==='excluded'?'제외':'처리 중'
}
export function ResultPage(){
 const w=useWorkspace(), folders=groups(w)
 const [q,query]=useState(''),[filter,set]=useState('전체 상태')
 const term=q.trim().toLowerCase()
 const items=folders.map(f=>({...f,visible:f.rows.filter(r=>(filter==='전체 상태'||phase(r)===filter)&&(f.name+'/'+r.relative_path).toLowerCase().includes(term))})).filter(f=>f.visible.length||(!term&&filter==='전체 상태'))
 return <PageShell id="result"><Heading eyebrow="DOCUMENT RESULTS" title="문서 처리 결과" subtitle="모든 폴더의 문서 처리 상태를 확인하고 폴더별로 관리할 수 있어요." actions={!w.demo&&<button className="outline" onClick={()=>void w.refreshStatus()}>새로고침</button>}/>
 <div className="k75">
 {(w.statusError||w.session.error)&&<p role="alert">{w.statusError||w.session.error}</p>}
 <div className="panel totals">{['전체 폴더','전체 문서','분석 완료','처리 중','실패','제외'].map((s,i)=>{
 const n=i===0?folders.length:i===1?w.derivedRows.length:w.derivedRows.filter(r=>phase(r)===s).length
 return i===5&&!n?null:<div key={s}>{s}<strong data-status={s}>{n}</strong></div>})}</div>
 <div className="bar"><input placeholder="폴더명 또는 문서명 검색" value={q} onChange={e=>query(e.target.value)}/><select aria-label="처리 상태" value={filter} onChange={e=>set(e.target.value)}>{['전체 상태','분석 완료','처리 중','실패','제외'].map(s=><option key={s}>{s}</option>)}</select>
 {w.metrics.failed>0&&!w.demo&&<button className="outline" disabled={!!w.busy} onClick={()=>void w.retryAll()}>실패 전체 재시도</button>}</div>
 {items.map((f,i)=><FolderResult key={f.id} f={f} first={!i} filtered={!!term||filter!=='전체 상태'}/>)}
 {!items.length&&<PanelEmpty message={w.initializing?'불러오는 중…':'표시할 문서가 없습니다.'}/>}</div></PageShell>
}
function FolderResult({f,first,filtered}:{f:ReturnType<typeof groups>[number]&{visible:DocumentRow[]};first:boolean;filtered:boolean}){
 const w=useWorkspace(),[open,toggle]=useState(first)
 useEffect(()=>{if(filtered)toggle(true)},[filtered])
 return <section className="panel fold"><div className="bar"><button className="grow" aria-expanded={open} onClick={()=>toggle(!open)}>{open?'⌄':'›'}　▱　{f.name}　<small>문서 {f.rows.length}개 {['분석 완료','처리 중','실패','제외'].map(s=>{const n=f.rows.filter(r=>phase(r)===s).length;return n?' · '+s+' '+n:''})}</small></button>
 <button className="outline" onClick={()=>{w.setFolder(f.id);w.navigate('manage')}}>폴더 관리 →</button></div>
 {open&&f.visible.map(r=><FileRow row={r} key={r.relative_path}/>)}{open&&!f.visible.length&&<PanelEmpty message="등록된 문서가 없습니다."/>}</section>
}
type Entry={id:string;body:React.ReactNode}
function Selection({kind,entries,scope,all}:{kind:'notice'|'document';entries:Entry[];scope:string;all?:()=>Promise<string[]>}){
 const w=useWorkspace(),[checked,select]=useState<string[]>([]),[targets,confirm]=useState<string[]>([]),[busy,lock]=useState(false),[message,say]=useState('')
 const ids=entries.map(e=>e.id).filter(Boolean), selected=ids.filter(id=>checked.includes(id)), full=!!ids.length&&ids.length===selected.length
 const doc=kind==='document',name=doc?'문서':'알림'
 async function submit(){
   lock(true)
   try{
     const {ok,error}=await w.removeRecords(kind,targets)
     select(targets.filter(id=>!ok.has(id)))
     say(ok.size+'개 삭제됨'+(error?' · '+(targets.length-ok.size)+'개 미삭제 — '+error:''))
   }catch(e){say(String(e))}finally{confirm([]);lock(false)}
 }
 async function collect(){
   lock(true)
   try{const list=await all!();confirm(list)}catch(e){say(String(e))}finally{lock(false)}
 }
 return <div className="panel fold">
 <div className="bar"><label><input type="checkbox" ref={el=>{if(el)el.indeterminate=!!selected.length&&!full}} disabled={busy||!ids.length} checked={full} onChange={()=>select(full?[]:ids)}/> {all?'현재 페이지 전체 선택':'전체 선택'}</label>
 <span>{selected.length}개 선택됨</span>
 {full&&all&&<button className="outline" disabled={busy} onClick={()=>void collect()}>모든 페이지 선택 후 삭제…</button>}
 <button className="danger" disabled={busy||!selected.length} onClick={()=>confirm(selected)}>{busy?'처리 중…':full&&!all?'전체 삭제':'선택 삭제'} ({selected.length})</button></div>
 {message&&<p role="status">{message}</p>}
 {!entries.length&&<PanelEmpty message={'표시할 '+name+'이 없습니다.'}/>}
 {entries.map(({id,body},i)=><div className="line" key={id||i} data-picked={selected.includes(id)}><input aria-label={name+' '+(i+1)+' 선택'} type="checkbox" checked={selected.includes(id)} disabled={!id||busy} onChange={e=>select(e.target.checked?[...selected,id]:selected.filter(x=>x!==id))}/>{body}
 {doc&&<button className="outline" disabled={!id||busy} onClick={()=>confirm([id])}>삭제</button>}</div>)}
 {!!targets.length&&<dialog aria-label="삭제 확인" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={e=>{e.preventDefault();if(!busy)confirm([])}}>
 <h2>{scope}에서 {name} {targets.length}개를 삭제할까요?</h2>
 <p>{w.demo?'시연 데이터에만 적용됩니다.':doc?'서버 원본과 모든 버전이 삭제됩니다. PC 파일은 유지됩니다. 자동 동기화 시 다시 등록될 수 있습니다.':'문서는 유지되며 삭제한 알림은 복구할 수 없습니다.'}</p>
 <div className="bar"><button className="outline" autoFocus disabled={busy} onClick={()=>confirm([])}>취소</button><button className="danger" disabled={busy} onClick={()=>void submit()}>{busy?'삭제 중…':targets.length+'개 삭제'}</button></div></dialog>}
 </div>
}
function NoticePaginator(){
  const w=useWorkspace();
  const pages=noticeTotalPages(w.noticeTotal,w.unread,w.noticeFilter);
  const current=Math.floor(w.noticeOffset/NOTICE_PAGE_SIZE)+1;
  const numbers=noticePageNumbers(current,pages);
  const go=(page:number)=>{if(page>=1&&page<=pages&&!w.noticeLoading)void w.loadNotices(noticePageOffset(page));};
  if(pages===0)return null;
  const groupFirst=numbers[0],groupLast=numbers[numbers.length-1];
  return <nav className="koko-notice-pagination" aria-label="알림 페이지 이동">
    <button disabled={groupFirst===1||w.noticeLoading} onClick={()=>go(groupFirst-5)} title="이전 페이지 그룹" aria-label="이전 페이지 그룹">«</button>
    <button disabled={current===1||w.noticeLoading} onClick={()=>go(current-1)} aria-label="이전 페이지">‹</button>
    {numbers.map(page=><button key={page} className={current===page?'active':''} aria-current={current===page?'page':undefined} disabled={w.noticeLoading} onClick={()=>go(page)}>{page}</button>)}
    <button disabled={current>=pages||w.noticeLoading} onClick={()=>go(current+1)} aria-label="다음 페이지">›</button>
    <button disabled={groupLast>=pages||w.noticeLoading} onClick={()=>go(groupLast+1)} title="다음 페이지 그룹" aria-label="다음 페이지 그룹">»</button>
  </nav>;
}
/** 알림 내역 필터는 전체/읽지 않음 두 종류만 사용한다. 관련 기록은 사이드바의 독립 화면이다. */
function NoticeListFilter(){
  const w=useWorkspace();
  return <div className="koko-notice-filter" role="group" aria-label="알림 필터">
    <button type="button" aria-pressed={w.noticeFilter==='all'} className={w.noticeFilter==='all'?'active':''} onClick={()=>w.setNoticeView('all')}>전체 <b>{w.noticeTotal}</b></button>
    <button type="button" aria-pressed={w.noticeFilter==='unread'} className={w.noticeFilter==='unread'?'active':''} onClick={()=>w.setNoticeView('unread')}>읽지 않음 <b>{w.unread}</b></button>
  </div>;
}
export function NotificationHistoryPage(){
 const w=useWorkspace(), unread=w.noticeFilter==='unread', total=unread?w.unread:w.noticeTotal
 async function collect(){
   if(w.demo)return w.demoNotices().filter(n=>!unread||!n.is_read).map(n=>n.notification_id)
   const ids=new Set<string>()
   while(ids.size<total){
     const page=await w.api.notifications({limit:100,offset:ids.size,unreadOnly:unread})
     const before=ids.size
     page.notifications.forEach(n=>ids.add(n.notification_id))
     if((unread?page.unread_count:page.total_count)!==total||ids.size!==before+page.notifications.length||ids.size===before||ids.size>total)throw Error('알림 목록이 변경되었습니다. 새로고침 후 다시 선택하세요.')
   }
   return [...ids]
 }
 return <PageShell id="history"><Heading eyebrow="RELATED RECORDS" title="관련 기록·알림" subtitle="관련 기록과 알림을 시간순으로 모아봤어요."/>
 <div className="k75 koko-notifications koko-notification-history"><NoticeListFilter/>
 {w.noticeError?<button className="outline" onClick={()=>void w.loadNotices()}>{w.noticeError} · 다시 시도</button>:<Selection kind="notice" key={w.noticeFilter+w.noticeOffset} scope={unread?'읽지 않은 알림 목록':'전체 알림 목록'} all={total>w.notices.length?collect:undefined} entries={w.notices.map(n=>{
 const type=({similar:'유사',duplicate:'반복',conflict:'충돌'} as Record<string,string>)[n.relationship_type||'']||'알림'
 return {id:n.notification_id,body:<><span data-status={type}>{type}</span><button className="grow" onClick={()=>void w.openNotice(n.notification_id)}>{!n.is_read&&'● '}{n.title||'관련 기록 알림'}<small>관련 문서 {n.related_document_count}개　·　<time className="koko-notice-time">{formatNoticeDate(n.created_at,true)}</time></small></button><button className="outline" onClick={()=>void w.openNotice(n.notification_id)}>상세 보기 →</button></>}
 })}/>}
 <NoticePaginator/></div></PageShell>
}
/** The accordion controls only the exact related document and its recorded version. */
function RelatedDocumentCard({file,sourceDeviceId}:{file:NoticeDocument;sourceDeviceId?:string|null}){
  const w=useWorkspace();
  const [expanded,setExpanded]=useState(false);
  const [availability,setAvailability]=useState<{available:boolean;reason?:string|null}|null>(null);
  useEffect(()=>{let cancelled=false;setAvailability(null);
    if(w.demo||!file.document_id){setAvailability({available:false,reason:'시연용 문서'});return;}
    void w.api.canOpenRelatedDocument({documentId:file.document_id,version:file.version,sourceDeviceId}).then(result=>{if(!cancelled)setAvailability(result);}).catch(()=>{if(!cancelled)setAvailability({available:false,reason:'로컬 원본 확인 실패'});});
    return()=>{cancelled=true;};
  },[w.api,w.demo,file.document_id,file.version,sourceDeviceId]);
  return <div className={'koko-related-accordion'+(expanded?' is-open':'')}>
    <button className="koko-related-trigger" type="button" aria-expanded={expanded} onClick={()=>setExpanded(e=>!e)}><span className="koko-related-file-icon">▤</span><span>{file.file_name}</span><span className="koko-accordion-chevron">⌄</span></button>
    {expanded&&<div className="koko-related-content">
      <div className="koko-related-reason"><strong>연결 이유</strong><p>{file.connection_reason||'연결 이유 정보가 없습니다.'}</p></div>
      <div className="koko-evidence-grid">
        <div className="koko-excerpt"><strong>기준 문서 근거</strong><p>{file.source_excerpt?.trim()||'근거 구절 정보가 없습니다.'}</p><small>{w.noticeDetail?.source_document.file_name||'기준 문서'}</small></div>
        <div className="koko-excerpt"><strong>관련 문서 근거</strong><p>{file.related_excerpt?.trim()||'근거 구절 정보가 없습니다.'}</p><small>{file.file_name}</small></div>
      </div>
      <div className="koko-related-actions"><button className="outline" type="button" disabled={!availability?.available} title={availability?.reason||undefined} onClick={()=>void w.reveal(file.document_id,file.version)}>파일 위치 열기</button><button className="outline" type="button" disabled={w.demo||!file.document_id} onClick={()=>void w.download(file.document_id,file.file_name,file.version)}>원본 다운로드</button>
      {availability===null&&<small>로컬 경로 확인 중…</small>}</div>
    </div>}
  </div>;
}
export function NotificationDetailPage(){
  const w=useWorkspace(),detail=w.noticeDetail;
  return <PageShell id="detail"><div className="koko-notifications koko-notification-detail">
    <div className="koko-detail-heading"><h1>알림 상세</h1><button type="button" className="koko-detail-back" onClick={()=>w.navigate('history')}>← 알림 내역으로</button></div>
    <div className="koko-detail-grid">
      <aside className="koko-detail-sidebar"><div className="koko-detail-side-title">알림 내역</div><div className="koko-detail-mini-list">{w.notices.map(n=><button key={n.notification_id} className={'koko-detail-mini'+(w.chosenNotice===n.notification_id?' selected':'')+(n.is_read?' is-read':'')} onClick={()=>void w.openNotice(n.notification_id)}><strong>{n.title?.trim()||'관련 기록 알림'}</strong><small><time className="koko-notice-time">{formatNoticeDate(n.created_at,true)}</time></small></button>)}</div><NoticePaginator/><div className="koko-detail-page-label">{Math.floor(w.noticeOffset/NOTICE_PAGE_SIZE)+1} / {Math.max(1,noticeTotalPages(w.noticeTotal,w.unread,w.noticeFilter))} 페이지</div></aside>
      <div className="koko-detail-content">{w.detailLoading?<PanelEmpty message="알림 상세를 불러오는 중이에요…"/>:!detail?<PanelEmpty message="알림을 선택해 주세요."/>:<>
        <div className="koko-detail-overview"><h2>{detail.title?.trim()||'관련 기록 알림'}</h2><p className="koko-detail-date">발견 시각 · {formatNoticeDate(detail.created_at)}</p></div>
        <section className="koko-source-section" aria-label="기준 문서"><h3>기준 문서</h3><div className="koko-source-card"><strong className="koko-source-name"><span aria-hidden="true">▤</span>{detail.source_document.file_name}</strong><p className="koko-source-path"><span>원본 위치</span>{w.sourceLocation||w.sourceLocationNote||'현재 기기에서 확인할 수 없습니다.'}</p></div></section>
        <h3 className="koko-related-heading">관련 문서 <span>{detail.related_documents.length}개</span></h3>
        <div className="koko-related-documents" key={detail.notification_id}>{detail.related_documents.length?(['conflict','similar','duplicate',''] as const).map((type,index)=>{
 const rows=detail.related_documents.map((doc,i)=>({doc,i})).filter(({doc})=>(doc.relationship_type||'')===type)
 return rows.length?<section key={type}>{type&&<h3 className="batch-head">{['충돌','유사','반복'][index]} ({rows.length})</h3>}{rows.map(({doc,i})=><RelatedDocumentCard key={doc.document_id+'|'+doc.version+'|'+i} file={doc} sourceDeviceId={detail.source_device_id}/>)}</section>:null}):<PanelEmpty message="연결된 관련 문서가 없습니다."/>}</div>
        {w.demo&&<small className="koko-demo-footnote">시연용 예시 · 실제 AI 분석 결과가 아닙니다.</small>}
      </>}</div>
    </div></div></PageShell>;
}

function SearchHitRow({hit,checked,checking}:{hit:SearchHit;checked:{available:boolean;reason?:string|null}|undefined;checking:boolean}){
  const w=useWorkspace();const available=checked?.available===true;
  return <div className="search-hit"><div className="search-hit-head"><button className="search-hit-title" title={checked?.reason||'파일 위치 열기'} disabled={!available} onClick={()=>void w.reveal(hit.document_id,hit.version)}>{hit.file_name||hit.relative_path}</button><small>v{hit.version} {typeof hit.score==='number'?'· 유사도 '+Math.round(hit.score*100)+'%':''}</small></div><small className="search-hit-path">{hit.relative_path}</small><p>{hit.snippet||'검색 결과 본문 미제공'}</p><div className="doc-actions"><button className="outline" disabled={!available} title={checked?.reason||undefined} onClick={()=>void w.reveal(hit.document_id,hit.version)}>파일 위치 열기</button><button className="outline" disabled={!available} onClick={()=>void w.openLocal(hit.document_id,hit.version)}>로컬에서 열기</button><button className="outline" disabled={!hit.document_id||w.demo} onClick={()=>void w.download(hit.document_id,hit.file_name,hit.version)}>원본 다운로드</button>{checking&&!checked&&<small>현재 PC 확인 중…</small>}{!checking&&checked&&!checked.available&&<small>{checked.reason||'현재 PC에 원본이 없습니다.'}</small>}</div></div>;
}
export function SearchPage(){
  const w=useWorkspace();const submit=(e:FormEvent)=>{e.preventDefault();void w.doSearch();};
  return <PageShell id="search"><Heading eyebrow="SEARCH MY RECORDS" title="기록 검색" subtitle="기억나는 문장이나 문서 내용을 입력하면 관련 기록을 추천해요."/>
    <form className="search-main" onSubmit={submit}><span>⌕</span><input maxLength={2000} value={w.searchTerm} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>w.setSearchTerm(e.target.value)} placeholder="문서명 또는 기억나는 내용을 입력하세요"/><button type="button" onClick={()=>{w.setSearchTerm('');void w.doSearch('');}}>×</button><button type="submit" className="primary" disabled={w.searchLoading}>{w.searchLoading?'검색 중…':w.demo?'예시 검색':'문서 추천'}</button></form>
    <p className="search-live-hint">{w.demo?'DEMO: 로컬 예시 파일명을 검색합니다. 실제 서버 데이터가 아닙니다.':'AI 분석을 마친 문서 중 관련도가 높은 순서로 최대 10개를 추천해요.'}</p><div className="panel simple-results" role="status" aria-live="polite">
      {w.searchError?<PanelEmpty message={'검색 실패: '+w.searchError}/>:w.searchLoading?<PanelEmpty message="AI 검색 중…"/>:!w.searchSubmitted?<PanelEmpty message="검색어를 입력하고 Enter를 눌러 주세요."/>:w.searchResults.length?w.searchResults.map((hit,i)=><SearchHitRow key={hit.document_id+'|'+hit.version+'|'+(hit.chunk_id||i)} hit={hit} checked={w.localFiles[hit.document_id+'|'+hit.version]} checking={w.fileCheckBusy}/>):<PanelEmpty message="일치하는 검색 결과가 없습니다."/>}
    </div><p className="demo-footnote">{w.demo?'시연용 목록 · 서버 검색 없음':'실제 API · AI 의미 검색 · 기기별 파일 위치 검증'}</p>
  </PageShell>;
}
export function ManagePage(){
 const w=useWorkspace(),folders=groups(w),f=folders.find(g=>g.id===w.folder)||folders[0]
 const [sub,set]=useState('')
 const path=(r:DocumentRow)=>r.relative_path.replaceAll('\\','/')
 const dirs=new Set<string>()
 for(const r of f?.rows||[]){
   const parts=path(r).split('/')
   for(let i=1;i<parts.length;i++)dirs.add(parts.slice(0,i).join('/'))
 }
 const folder=sub&&dirs.has(sub)?sub:''
 const rows=f?.rows.filter(r=>!folder||path(r).startsWith(folder+'/'))||[]
 return <PageShell id="manage"><Heading eyebrow="CONNECTED FOLDERS" title="연결된 폴더에서 관리하기" subtitle="선택한 폴더와 하위 폴더의 문서를 관리해요." actions={<button className="outline" onClick={()=>w.navigate('result')}>← 문서 처리 결과</button>}/>
 <div className="k75">{w.statusError&&<p role="alert">{w.statusError}</p>}
 <div className="manager"><aside className="panel fold"><h3>폴더 트리</h3>
 {folders.map(g=><div key={g.id}><button aria-pressed={g===f&&!folder} onClick={()=>{w.setFolder(g.id);set('')}}>▱ {g.name}</button>
 {g===f&&[...dirs].sort().map(d=><button aria-pressed={d===folder} key={d} onClick={()=>set(d)}>{'　'.repeat(d.split('/').length)}↳ {d.split('/').pop()}</button>)}</div>)}</aside>
 <div><div className="bar"><b className="grow">{f?.name||'연결된 폴더'} {folder&&' / '+folder}</b><button className="outline" onClick={()=>w.navigate('folders')}>＋ 문서 추가</button></div>
 <Selection key={f?.id+'/'+folder} kind="document" scope={(f?.name||'폴더')+(folder?'/'+folder:'')} entries={rows.map(r=>({id:statStatus(r)==='excluded'?'':r.document_id||r.id||'',body:<><span className="grow">{path(r)}</span><small>{path(r).split('.').pop()?.toUpperCase()}</small><span data-status={phase(r)}>{phase(r)}</span></>}))}/></div></div></div></PageShell>
}

export function RelatedRecordsPage(){return <NotificationHistoryPage/>}
