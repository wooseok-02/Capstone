import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ChangeEvent } from 'react';
import iconImage from '../assets/koko-icon.png';
import { useKokoTheme } from './useKokoTheme';
import type { AuthSnapshot } from './types';

const BUSY = new Set(['preparing','waiting','exchanging','restoring']);
export default function Auth() {
  const [auth, setAuth] = useState<AuthSnapshot | null>(null);
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [message, setMessage] = useState<string>('백엔드 서버 주소를 설정하면 로그인을 시작할 수 있어요.');
  const [messageType, setMessageType] = useState<'normal'|'error'>('normal');
  const [busyOverride, setBusyOverride] = useState(false);
  const { theme, toggleTheme } = useKokoTheme();

  const applyState = useCallback((next: AuthSnapshot) => {
    if (!next || typeof next !== 'object') return;
    setAuth(next);
    if (typeof next.apiBaseUrl === 'string') setApiBaseUrl(next.apiBaseUrl);
    const busy = BUSY.has(next.phase || '');
    if (next.phase === 'error') {setMessageType('error');setMessage(next.message || '로그인에 실패했습니다.');}
    else {setMessageType('normal');setMessage(next.message || (busy ? '처리 중…' : next.apiConfigured ? '소셜 로그인 버튼을 누르면 기본 브라우저가 열려요.' : '팀 백엔드 서버 주소를 저장해 주세요.'));}
    setBusyOverride(false);
  }, []);
  useEffect(() => {
    const off = window.koko?.onAuthState(applyState);
    void window.koko?.getState().then(applyState).catch(() => {setMessageType('error');setMessage('앱 상태를 불러올 수 없습니다.');});
    return () => off?.();
  }, [applyState]);
  const loggedIn = Boolean(auth?.loggedIn && auth?.user);
  const firstTime = !auth?.hasAuthenticatedBefore;
  const configured = Boolean(auth?.apiConfigured);
  const busy = busyOverride || BUSY.has(auth?.phase || '');
  const canCancel = auth?.phase === 'preparing' || auth?.phase === 'waiting';
  useEffect(() => { document.title = loggedIn ? '코코 (KOKO) — 내 계정' : `코코 (KOKO) — ${firstTime ? '회원가입' : '로그인'}`; }, [loggedIn,firstTime]);
  const saveApi = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      applyState(await window.koko.setApiBase(apiBaseUrl));
      setMessage('백엔드 서버 주소를 저장했어요.');setMessageType('normal');
    } catch (err) {setMessageType('error');setMessage(err instanceof Error ? err.message : '서버 주소 저장 실패');}
  };
  const login = async (provider: string) => {
    if (busy || !configured) return;
    setBusyOverride(true);
    try {await window.koko.startLogin(provider);}
    catch (err) {setBusyOverride(false);setMessageType('error');setMessage(err instanceof Error ? err.message : '로그인 시작에 실패했습니다.');}
  };
  const reload = async () => {setBusyOverride(true);try {applyState(await window.koko.refreshProfile());}catch {setMessageType('error');setMessage('회원 정보 조회에 실패했습니다.');}finally {setBusyOverride(false);}};
  const logout = async () => {setBusyOverride(true);try {await window.koko.logout();applyState(await window.koko.getState());}catch(err) {setMessageType('error');setMessage(err instanceof Error ? err.message : '로그아웃 실패');}finally {setBusyOverride(false);}};
  return (
    <div className="window-shell">
      <header className="titlebar"><div className="brand"><img src={iconImage} alt=""/><span>코코 <small>(KOKO)</small></span></div>
        <div className="window-actions"><button type="button" className="window-action" id="minimize" aria-label="창 최소화" onClick={() => void window.koko.minimizeAuth()}>─</button>
          <button type="button" className="window-action close" id="close" aria-label="창 닫기" onClick={() => void window.koko.closeAuth()}>×</button></div></header>
      <main className="auth-content">
        {!loggedIn ? <section id="login-view" className="auth-inner">
          <div className="auth-intro"><div className="badge" id="mode-tag">{firstTime?'간편 가입':'로그인'}</div>
            <h1 id="headline">{firstTime?'회원가입 방식을 선택하세요':'코코에 로그인하세요'}</h1>
            <p id="subtitle">{firstTime?'처음 연결하는 계정은 로그인할 때 자동으로 가입돼요.':'연결했던 계정으로 다시 시작해요.'}</p></div>
          <section className="api-setup" aria-label="백엔드 API 서버 설정"><div className="api-label-line"><strong>백엔드 서버</strong><span id="server-state">{configured?'연결 주소 설정됨':'주소 설정 필요'}</span></div>
            <form id="api-config-form" className="config-row" onSubmit={saveApi}><input id="api-base" name="api-base" type="url" placeholder="https://api.example.com" aria-label="백엔드 서버 기본 주소" autoComplete="off" spellCheck={false} required disabled={busy} value={apiBaseUrl} onChange={(e:ChangeEvent<HTMLInputElement>)=>setApiBaseUrl(e.target.value)}/>
              <button type="submit" className="save-config" disabled={busy}>저장</button></form>
            <p className="setup-help">팀 백엔드 주소를 한 번 입력해 주세요. 로컬 테스트는 http://127.0.0.1:포트 도 허용돼요.</p></section>
          <div className="provider-list" aria-label="소셜 로그인 제공자">
            <button className="provider naver" data-provider="naver" type="button" disabled={!configured||busy} onClick={()=>void login('naver')}><span className="provider-icon naver-mark" aria-hidden="true">N</span><span id="naver-text">{firstTime?'네이버로 간편가입':'네이버 로그인'}</span></button>
            <button className="provider google" data-provider="google" type="button" disabled={!configured||busy} onClick={()=>void login('google')}><span className="provider-icon google-mark" aria-hidden="true">G</span><span id="google-text">{firstTime?'Google 계정으로 가입':'Google 로그인'}</span></button>
            <button className="provider kakao" data-provider="kakao" type="button" disabled={!configured||busy} onClick={()=>void login('kakao')}><span className="provider-icon kakao-mark" aria-hidden="true"></span><span>카카오 로그인</span></button>
          </div>
          <section className="auth-feedback" aria-label="로그인 진행 상태"><p id="auth-status" data-type={messageType} role="status" aria-live="polite">{message}</p>
            {canCancel && <button type="button" id="cancel-login" className="cancel-login" onClick={()=>void window.koko.cancelLogin()}>로그인 취소</button>}</section>
        </section> : <section id="profile-view" className="profile-view"><div className="profile-icon"><img src={iconImage} alt="코코"/></div><div className="badge">로그인 완료</div><h1>코코에 오신 걸 환영해요!</h1>
          <p className="profile-lead">소셜 계정이 안전하게 연결되었어요.</p><div className="account-card">
            <div className="account-line"><span>닉네임</span><strong id="profile-nickname">{auth?.user?.nickname||'(이름 없음)'}</strong></div>
            <div className="account-line"><span>로그인 제공자</span><strong id="profile-provider">{auth?.user?.provider||'알 수 없음'}</strong></div>
            <div className="account-line"><span>회원 ID</span><strong id="profile-id">{auth?.user?.id??'—'}</strong></div>
            <div className="account-line"><span>가입 날짜</span><strong id="profile-created">{auth?.user?.created_at||'정보 없음'}</strong></div>
          </div><div className="account-buttons"><button type="button" id="reload-profile" disabled={busyOverride} onClick={()=>void reload()}>회원 정보 다시 조회</button>
            <button type="button" id="logout" className="logout-button" disabled={busyOverride} onClick={()=>void logout()}>로그아웃</button></div>
          <button type="button" id="open-workspace" className="workspace-preview-button" onClick={()=>void window.koko.openWorkspace()}>코코 작업실 열기 →</button>
          <p className="profile-footnote">Access Token은 메모리에, Refresh Token은 OS 암호화 저장소를 이용해 보관합니다.</p>
        </section>}
      </main>
      <footer className="auth-footer"><span>코코 KOKO · 소셜 로그인 API 연동</span><span className="separator">·</span><span>약관 동의는 이번 통합 테스트에서 생략</span>
        <button type="button" id="auth-theme-toggle" className="auth-theme-toggle" aria-pressed={theme==='dark'} onClick={()=>void toggleTheme()}>{theme==='dark'?'☀ 라이트모드':'☾ 다크모드'}</button></footer>
    </div>
  );
}
