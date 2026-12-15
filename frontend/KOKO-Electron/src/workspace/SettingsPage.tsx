import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import appSymbol from '../../assets/koko-app-symbol.webp';
import petImage from '../../assets/koko-pet.png';
import {useWorkspace} from './useWorkspaceModel';
import type {AppSettingsSnapshot,AuthSnapshot,KokoAppSettings} from '../types';

type Section='account'|'theme'|'pet'|'notifications'|'launch'|'about';
const menu:{key:Section;icon:string;name:string;desc:string}[]=[
  {key:'account',icon:'♙',name:'계정 설정',desc:'연결된 계정 · 로그인 방식 · 로그아웃'},
  {key:'theme',icon:'☾',name:'화면 테마',desc:'라이트모드 / 다크모드'},
  {key:'pet',icon:'◎',name:'펫 크기',desc:'슬라이더로 크기 조절'},
  {key:'notifications',icon:'♧',name:'알림 설정',desc:'팝업 알림 · 알림 소리 · 집중 모드'},
  {key:'launch',icon:'▣',name:'프로그램 실행 설정',desc:'자동 실행 · 트레이 최소화 · 완전 종료'},
  {key:'about',icon:'ⓘ',name:'프로그램 정보',desc:'버전 정보 · 업데이트 · 이용약관'}
];
function Switch({checked,onChange,label,disabled=false}:{checked:boolean;onChange:(checked:boolean)=>void;label:string;disabled?:boolean}){
  return <label className="ks-switch" aria-label={label}>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/><span className="ks-switch-track"/>
  </label>;
}
function SettingRow({icon,title,desc,action}:{icon:string;title:string;desc?:string;action:ReactNode}){
  return <div className="ks-setting-row"><span className="ks-row-icon" aria-hidden="true">{icon}</span><div className="ks-row-copy"><strong>{title}</strong>{desc&&<small>{desc}</small>}</div><div className="ks-row-action">{action}</div></div>;
}
function DetailHead({title,desc}:{title:string;desc:string}){
  return <div className="ks-detail-head"><h2>{title}</h2><p>{desc}</p></div>;
}
function StatusNote({children}:{children:ReactNode}){return <div className="ks-status-note" role="note"><span aria-hidden="true">ⓘ</span><span>{children}</span></div>}
const providerLabel:Record<string,string>={google:'Google',naver:'네이버',kakao:'카카오'};

export function SettingsPage(){
  const w=useWorkspace();
  const [section,setSection]=useState<Section>('account');
  const [settings,setSettings]=useState<AppSettingsSnapshot|null>(null);
  const [auth,setAuth]=useState<AuthSnapshot|null>(null);
  const [error,setError]=useState('');
  const [infoNote,setInfoNote]=useState('');
  const [busy,setBusy]=useState(false);
  const [sampleNotice,setSampleNotice]=useState(false);
  const petScaleRequest=useRef(0);
  useEffect(()=>{
    let active=true;
    void w.api.getAppSettings().then(p=>{if(active)setSettings(p);}).catch(e=>{if(active)setError('설정을 불러올 수 없습니다: '+String(e));});
    void w.api.getState().then(p=>{if(active)setAuth(p);}).catch(()=>{});
    const offPrefs=w.api.onAppSettingsChanged(p=>{if(active)setSettings(p);});
    const offAuth=w.api.onAuthState(p=>{if(active)setAuth(p);});
    return()=>{active=false;offPrefs?.();offAuth?.();};
  },[w.api]);
  useEffect(()=>{
    if(busy)return;
    let active=true;
    const refresh=()=>void w.api.getAppSettings().then(p=>{if(active)setSettings(p)}).catch(()=>{});
    window.addEventListener('focus',refresh);
    return ()=>{active=false;window.removeEventListener('focus',refresh)};
  },[w.api,busy]);
  const change=async(patch:Partial<KokoAppSettings>)=>{
    setError('');setBusy(true);
    try {setSettings(await w.api.setAppSettings(patch));}
    catch(e){setError(e instanceof Error?e.message:String(e));try {setSettings(await w.api.getAppSettings());}catch{}}
    finally {setBusy(false);}
  };
  const changePetScale=(petScale:number)=>{
    const request=++petScaleRequest.current;
    setError('');setSettings(previous=>previous?{...previous,petScale}:previous);
    void w.api.setAppSettings({petScale}).then(next=>{if(request===petScaleRequest.current)setSettings(next);}).catch(async e=>{
      if(request!==petScaleRequest.current)return;
      setError(e instanceof Error?e.message:String(e));
      try{setSettings(await w.api.getAppSettings());}catch{}
    });
  };
  const [status,setStatus]=useState('확인 전');
  const [checking,setChecking]=useState(false);
  async function checkUpdate(){
    setChecking(true);setStatus('업데이트 확인 및 다운로드 준비 중…');
    try{setStatus(await w.api.checkUpdate())}
    catch(e){setStatus(String(e).split('Error: ').pop()||'업데이트 실패')}
    finally{setChecking(false)}
  }
  const current=settings;
  const provider=(auth?.user?.provider||'').toLowerCase();
  const linked=!w.demo&&!!auth?.loggedIn&&!!auth?.user;
  const who=providerLabel[provider]||auth?.user?.provider||'연결된 계정';
  const displayName=auth?.user?.nickname || (auth?.user?.id!==undefined?String(auth.user.id):'');
  const loading=current===null?<p className="ks-loading" role="status">설정을 불러오는 중입니다.</p>:null;
  return <section className="page active ks-page" id="page-settings">
    <div className="page-topline"><div><div className="eyebrow">SETTINGS</div><h1>코코 설정</h1><p>계정과 프로그램 동작을 관리합니다.</p></div></div>
    <div className="ks-layout"><nav className="ks-menu" aria-label="설정 항목">{menu.map(item=><button key={item.key} type="button" className={'ks-menu-item'+(section===item.key?' selected':'')} aria-current={section===item.key?'page':undefined} onClick={()=>{setSection(item.key);setError('');setInfoNote('');}}><span className="ks-menu-icon" aria-hidden="true">{item.icon}</span><span className="ks-menu-copy"><strong>{item.name}</strong><small>{item.desc}</small></span><span className="ks-menu-arrow" aria-hidden="true">›</span></button>)}</nav>
      <div className="ks-detail" aria-live="off">{error&&<div className="ks-error" role="alert">{error}</div>}
        {section==='account'&&<>
          <DetailHead title="계정 설정" desc="KOKO에 연결된 계정 정보와 로그인 상태를 확인할 수 있습니다."/>
          {w.demo?<StatusNote>개발용 시연 모드입니다. 실제 계정으로 로그인하거나 서버에 연결되어 있지 않습니다.</StatusNote>:!linked?<StatusNote>연결된 계정이 없습니다. 계정을 연결하려면 로그인 화면으로 이동해 주세요.</StatusNote>:null}
          <section className="ks-subsection"><h3>연결된 계정</h3>
            <div className="ks-account-card"><span className="ks-provider-symbol">{linked?who[0]:'○'}</span><div className="ks-account-copy"><strong>{linked?`${who} 계정으로 연동 중`:w.demo?'시연 계정 없음':'계정 연결 필요'}</strong><small>{linked?(displayName||'계정 정보 확인됨'):'현재 로그인하지 않았습니다.'}</small></div><span className={'ks-connected'+(linked?' yes':'')}>{linked?'✓ 연결됨':'미연결'}</span></div>
            <div className="ks-data-table"><div><span>로그인 방식</span><strong>{linked?`${who} 계정 로그인`:'—'}</strong></div><div><span>계정 이름</span><strong>{linked?(displayName||'제공되지 않음'):'—'}</strong></div><div><span>계정 이메일</span><strong>{linked?'로그인 제공 정보에 없음':'—'}</strong></div><div><span>연동 상태</span><strong className={linked?'ks-positive':''}>{linked?'정상 연결됨':'연결 안 됨'}</strong></div></div>
          </section>
          {linked?<button className="ks-logout" disabled={busy} onClick={()=>{if(!window.confirm('KOKO에서 로그아웃할까요?'))return;setBusy(true);void w.api.logout().catch(e=>setError('로그아웃 실패: '+String(e))).finally(()=>setBusy(false));}}>↪ 로그아웃</button>:<button className="ks-neutral-btn" disabled={w.demo} onClick={()=>void w.api.openAuth()}>로그인 화면 열기</button>}
          {linked&&<p className="ks-hint">이메일 주소는 서버가 계정 정보로 제공한 경우에만 표시됩니다.</p>}
        </>}
        {section==='theme'&&<>
          <DetailHead title="화면 테마" desc="KOKO의 화면 색상 테마를 선택할 수 있습니다."/>
          <div className="ks-themes"><button className={'ks-theme-card'+(w.theme==='light'?' selected':'')} type="button" aria-pressed={w.theme==='light'} onClick={()=>{if(w.theme!=='light')void w.toggleTheme();}}><strong><span className="ks-radio"/>라이트모드</strong><small>밝고 깔끔한 화면으로 이용해요.</small><div className="ks-theme-art ks-theme-light"><span className="ks-art-nav"><i/><i/><i/></span><span className="ks-art-body"><i/><i/><i/><i/></span></div>{w.theme==='light'&&<span className="ks-applied">현재 적용 중</span>}</button>
            <button className={'ks-theme-card'+(w.theme==='dark'?' selected':'')} type="button" aria-pressed={w.theme==='dark'} onClick={()=>{if(w.theme!=='dark')void w.toggleTheme();}}><strong><span className="ks-radio"/>다크모드</strong><small>눈이 편안한 어두운 화면이에요.</small><div className="ks-theme-art ks-theme-dark"><span className="ks-art-nav"><i/><i/><i/></span><span className="ks-art-body"><i/><i/><i/><i/></span></div>{w.theme==='dark'&&<span className="ks-applied">현재 적용 중</span>}</button></div>
          <StatusNote>선택한 테마는 즉시 적용되며, KOKO를 다시 실행해도 유지됩니다.</StatusNote>
        </>}
        {section==='pet'&&<>
          <DetailHead title="펫 크기" desc="슬라이더를 움직여 원하는 크기로 조절하세요."/>
          {loading}
          {current&&<div className="ks-pet-size">
            <div className="ks-pet-preview" aria-label={`코코 크기 미리보기 ${current.petScale}%`}>
              <span className="ks-pet-preview-small">작게 · 60%</span>
              <img src={petImage} alt="코코 펫 미리보기" style={{width:`${current.petScale*2.52}px`,height:`${current.petScale*2.3}px`}}/>
              <span className="ks-pet-preview-large">크게 · 130%</span>
            </div>
            <div className="ks-pet-size-controls">
              <button type="button" className="ks-pet-step" aria-label="펫 크기 줄이기" disabled={current.petScale<=60} onClick={()=>changePetScale(Math.max(60,current.petScale-5))}>−</button>
              <label className="ks-pet-slider-label" htmlFor="pet-scale">크기 조절 <strong>{current.petScale}%</strong></label>
              <input id="pet-scale" type="range" min="60" max="130" step="5" value={current.petScale} aria-label="펫 크기" onChange={e=>changePetScale(Number(e.target.value))}/>
              <div className="ks-pet-range-labels"><span>작게 60%</span><span>크게 130%</span></div>
              <button type="button" className="ks-pet-step" aria-label="펫 크기 키우기" disabled={current.petScale>=130} onClick={()=>changePetScale(Math.min(130,current.petScale+5))}>＋</button>
            </div>
            <button type="button" className="ks-neutral-btn" disabled={current.petScale===80} onClick={()=>changePetScale(80)}>기본 크기로 초기화</button>
            <StatusNote>크기를 조절하면 코코에 바로 적용되고, 다음 실행에도 유지됩니다.</StatusNote>
          </div>}
        </>}
        {section==='notifications'&&<>
          <DetailHead title="알림 설정" desc="KOKO의 말풍선 알림과 집중 모드를 관리합니다."/>
          {loading}
          {current&&<><SettingRow icon="♧" title="말풍선 알림 허용" desc="새로운 연결을 발견하면 코코 말풍선에 표시합니다." action={<Switch label="말풍선 알림 허용" checked={current.popupEnabled} disabled={busy} onChange={v=>void change({popupEnabled:v})}/>}/>
          <div className="ks-setting-group"><SettingRow icon="♫" title="알림 소리" desc="새로운 알림이 도착하면 짧은 소리를 재생합니다." action={<Switch label="알림 소리" checked={current.soundEnabled} disabled={busy} onChange={v=>void change({soundEnabled:v})}/>}/><div className="ks-range-row"><span>알림 음량</span><input aria-label="알림 음량" type="range" min="0" max="100" step="10" value={current.soundVolume} disabled={!current.soundEnabled||busy} onChange={e=>void change({soundVolume:Number(e.target.value)})}/><strong>{current.soundVolume}%</strong></div></div>
          <div className="ks-setting-group"><SettingRow icon="☾" title="집중 모드" desc="말풍선 알림을 잠시 숨기고 알림 내역에는 보관합니다." action={<Switch label="집중 모드" checked={w.focus} onChange={w.setFocus}/>}/>
            <div className="ks-quiet-hours"><label className="ks-quiet-label"><input type="checkbox" checked={current.quietHoursEnabled} disabled={busy} onChange={e=>void change({quietHoursEnabled:e.target.checked})}/> 특정 시간대에 알림 조용히 받기</label><div className="ks-time-range"><input type="time" aria-label="시작 시간" disabled={!current.quietHoursEnabled||busy} value={current.quietStart} onChange={e=>void change({quietStart:e.target.value})}/><span>~</span><input type="time" aria-label="종료 시간" disabled={!current.quietHoursEnabled||busy} value={current.quietEnd} onChange={e=>void change({quietEnd:e.target.value})}/></div></div></div>
          <button className="ks-neutral-btn" type="button" onClick={()=>setSampleNotice(v=>!v)}>{sampleNotice?'미리보기 닫기':'알림 디자인 미리보기'}</button>{sampleNotice&&<div className="ks-sample-notice" role="status"><strong>🔔 관련 기록을 발견했어요</strong><small>이 알림은 설정 화면용 미리보기이며 실제 AI 분석 결과가 아닙니다.</small></div>}
          <p className="ks-hint">집중 모드에서도 기존 알림 내역과 읽음 상태는 유지됩니다.</p></>}
        </>}
        {section==='launch'&&<>
          <DetailHead title="프로그램 실행 설정" desc="컴퓨터 로그인 시 자동 실행과 KOKO 창 닫기 동작을 설정합니다."/>
          {loading}{current&&<><SettingRow icon="▣" title="로그인 시 자동 실행" desc="Windows 또는 Mac 사용자 계정에 로그인하면 KOKO를 실행합니다." action={<Switch checked={current.startAtLogin} disabled={busy||!current.canStartAtLogin} label="로그인 시 자동 실행" onChange={v=>void change({startAtLogin:v})}/>}/>
          {!current.canStartAtLogin&&<p className="ks-hint">Windows 또는 Mac에 설치한 KOKO에서 설정할 수 있습니다. 현재 실행 환경에서는 변경할 수 없습니다.</p>}
          <section className="ks-subsection"><h3>닫기 버튼 동작</h3><p className="ks-muted">오른쪽 상단 × 버튼을 누를 때의 동작을 선택합니다.</p>
            <label className={'ks-choice'+(current.closeBehavior==='tray'?' selected':'')}><input type="radio" name="closeBehavior" checked={current.closeBehavior==='tray'} disabled={busy} onChange={()=>void change({closeBehavior:'tray'})}/><span><strong>트레이로 최소화 (권장)</strong><small>창을 닫아도 코코가 백그라운드에서 계속 실행됩니다.</small></span></label>
            <label className={'ks-choice'+(current.closeBehavior==='quit'?' selected':'')}><input type="radio" name="closeBehavior" checked={current.closeBehavior==='quit'} disabled={busy} onChange={()=>void change({closeBehavior:'quit'})}/><span><strong>프로그램 완전 종료</strong><small>코코를 완전히 종료하고, 알림과 자동 동기화도 중단합니다.</small></span></label>
          </section><StatusNote>트레이로 최소화했을 때는 작업 표시줄 알림 영역에서 KOKO를 다시 열 수 있습니다.</StatusNote></>}
        </>}
        {section==='about'&&<>
          <DetailHead title="프로그램 정보" desc="KOKO의 버전과 업데이트, 이용약관을 확인할 수 있습니다."/>
          <div className="ks-brand"><img src={appSymbol} alt="KOKO 앱 심볼"/><div><strong>KOKO</strong><span>AI 기록 도우미</span></div></div>
          <div className="ks-data-table"><div><span>버전 정보</span><strong>v{current?.version||'확인 중'}</strong></div><div><span>업데이트 상태</span><strong>{status}</strong></div></div>
          <SettingRow icon="↻" title="업데이트 확인" desc="GitHub에서 사전 릴리즈를 포함한 새 버전을 확인합니다." action={<button className="ks-neutral-btn" type="button" disabled={checking} onClick={()=>void checkUpdate()}>{checking?'진행 중…':'업데이트 확인'}</button>}/>
          <div className="ks-policy-links"><button type="button" onClick={()=>setInfoNote('이용약관 문서의 공식 링크가 아직 연결되지 않았습니다. 연결 전에는 임의의 약관을 표시하지 않습니다.')}>▤ <span>이용약관</span> ›</button><button type="button" onClick={()=>setInfoNote('개인정보처리방침 문서의 공식 링크가 아직 연결되지 않았습니다. 연결 전에는 임의의 정책을 표시하지 않습니다.')}>♢ <span>개인정보처리방침</span> ›</button></div>
          {infoNote&&<StatusNote>{infoNote}</StatusNote>}
        </>}
      </div>
    </div>
  </section>;
}
