import {useEffect,useState} from 'react';
import type * as React from 'react';
import bell from '../assets/koko-notification-bell.png';
import appSymbol from '../assets/koko-app-symbol.webp';
import {SettingsPage} from './workspace/SettingsPage';
import {useWorkspaceModel,WorkspaceContext} from './workspace/useWorkspaceModel';
import {ConnectedFolders} from './workspace/ConnectedFolders';
import type {Page} from './workspace/model';
import {HomePage,ManagePage,FolderPage,ProgressPage,ResultPage,NotificationHistoryPage,NotificationDetailPage,SearchPage,RelatedRecordsPage} from './workspace/Pages';

const navigation:{page:Page;label:string;icon:string}[]=[
  {page:'home',label:'작업실',icon:'⌂'},
  {page:'history',label:'관련 기록·알림',icon:'↗'},
  {page:'search',label:'기록 검색',icon:'⌕'},
  {page:'folders',label:'폴더 업로드',icon:'▱'},
  {page:'result',label:'문서 처리 결과',icon:'✓'},

];
const titles:Record<Page,string>={manage:'폴더 관리',home:'작업실',related:'관련 기록',search:'기록 검색',folders:'폴더 업로드',progress:'파일 업로드',result:'문서 처리 결과',history:'관련 기록·알림',detail:'알림 상세',settings:'설정'};
/** The workspace is 100% React-controlled: no legacy controller, imperative
 * DOM creation, or untyped renderer globals. All dynamic lists render from state. */
export default function Workspace(){
  const w=useWorkspaceModel();
  const [maximized,setMaximized]=useState(false);
  useEffect(()=>{
    let active=true;
    void w.api.isWorkspaceMaximized().then(value=>{if(active)setMaximized(value);}).catch(()=>{});
    const unsubscribe=w.api.onWorkspaceMaximizedChanged(value=>{if(active)setMaximized(value);});
    return()=>{active=false;unsubscribe();};
  },[w.api]);
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();w.navigate('search');}};
    window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);
  },[w.navigate]);
  const body={home:<HomePage/>,manage:<ManagePage/>,folders:<FolderPage/>,progress:<ProgressPage/>,result:<ResultPage/>,history:<NotificationHistoryPage/>,detail:<NotificationDetailPage/>,search:<SearchPage/>,related:<RelatedRecordsPage/>,settings:<SettingsPage/>}[w.page];
  return <WorkspaceContext.Provider value={w}>
    <div className="app">
      <header className="titlebar"><div className="winbrand"><b>KOKO</b><span className="koko-brand-caption">AI 기록 도우미</span></div><div className="winbuttons winbuttons-right" role="group" aria-label="창 제어"><button type="button" aria-label="최소화" title="최소화" onClick={()=>void w.api.minimizeWorkspace()}>−</button><button type="button" aria-label={maximized?"이전 크기로 복원":"최대화"} title={maximized?"이전 크기로 복원":"최대화"} aria-pressed={maximized} onClick={()=>void w.api.toggleMaximizeWorkspace()}>{maximized?"❐":"□"}</button><button type="button" className="window-close" aria-label="닫기" title="닫기" onClick={()=>void w.api.closeWorkspace()}>×</button></div></header>
      <div className="shell"><aside className="sidebar"><div className="sidebar-logo"><span className="logo-mark ks-logo-mark" aria-hidden="true"><img src={appSymbol} alt=""/></span><div><strong>KOKO</strong><small>나의 기록을 잇는 친구</small></div></div>
        <div className="s-label">나의 기록 공간 <span>⌄</span></div>
        {(w.session.running||w.session.result||w.session.error)&&<button className="resume-upload" onClick={()=>w.navigate(w.session.running?'progress':'result')}>↻ {w.session.running?'진행 중인 업로드 보기':'전체 처리 결과 보기'}</button>}
        <button className="sidebar-search" onClick={()=>w.navigate('search')}>⌕ 기록 찾아보기 <kbd>Ctrl K</kbd></button>
        <div className="nav-head">WORKSPACE</div><nav aria-label="작업실 메뉴">{navigation.map(n=><button key={n.page} type="button" className={'nav-item'+((w.page===n.page||(['detail','manage'].includes(w.page)&&n.page===(w.page==='detail'?'history':'result')))?' active':'')} onClick={()=>w.navigate(n.page)}>
          <span className="nav-icon">{n.page==='history'?<img src={bell} className="koko-bell bell-nav" alt=""/>:n.icon}</span>{n.label}{n.page==='history'&&w.unread>0&&<span className="count-pill unread-badge">{w.unread}</span>}
        </button>)}</nav>
        <ConnectedFolders folders={w.overview?.folders??[]} loading={w.initializing} error={w.overviewError} selectedName={w.scan?.tree.name}/>
        <div className="sidebar-bottom"><button className="settings-button" onClick={()=>w.navigate('settings')}>⚙ 설정</button><small className="footnote">{w.demo?'개발용 UI 시연 · 실제 업로드 없음':w.initializing?'서버 상태 확인 중':'실제 서버 연결 모드'}</small>
        </div>
      </aside>
      <div className="main-column">{w.demo&&<div className="dev-demo-banner">🧪 개발용 시연 모드 — 로그인·서버 연결 없음 · 예시 알림 · 실제 업로드 없음</div>}
        <div className="toolbar"><div>나의 기록 공간　›　{titles[w.page]}</div><div className="toolbar-right"><button type="button" aria-pressed={w.theme==='dark'} onClick={()=>void w.toggleTheme()}>{w.theme==='dark'?'☀ 라이트모드':'☾ 다크모드'}</button><span className="sep"/><button type="button" onClick={()=>w.setFocus(!w.focus)}>{w.focus?'◉ 집중 모드':'☾ 집중 모드'}</button><span className="sep"/><button onClick={()=>w.navigate('settings')}>☷ 설정</button><button id="minimize-main" onClick={()=>void w.api.minimizeWorkspace()}>▣ 바탕화면으로 접기</button><span className="avatar">나</span></div></div>
        <main className="content" id="main">{body}</main>
      </div></div>
    </div>
    <div role="status" aria-live="polite" className={'koko-react-toast'+(w.toast?' show':'')}>{w.toast}</div>
    {w.documentDetail!==null&&<div className="koko-react-modal-overlay" role="presentation" onMouseDown={()=>w.setDocumentDetail(null)}><section className="koko-react-modal" role="dialog" aria-modal="true" aria-label="문서 상세 상태" onMouseDown={(e:React.MouseEvent<HTMLElement>)=>e.stopPropagation()}><h2>문서 상태 상세</h2><pre>{w.documentDetail}</pre><button className="primary" onClick={()=>w.setDocumentDetail(null)}>닫기</button></section></div>}
  </WorkspaceContext.Provider>;
}
