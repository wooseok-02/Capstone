type LoginHost = Pick<Electron.App,'isPackaged'|'getLoginItemSettings'|'setLoginItemSettings'>;

export function supportsLogin(host:LoginHost, os:string) {
  return host.isPackaged && (os==='win32'||os==='darwin');
}

export function loginEnabled(host:LoginHost, os:string, verify=false) {
  if(!supportsLogin(host,os))return false;
  try {
    const state=host.getLoginItemSettings();
    if(os==='darwin' && state.status==='requires-approval'){
      if(verify)throw Error('Mac 시스템 설정 → 일반 → 로그인 항목에서 KOKO를 허용해 주세요.');
      return false;
    }
    if(os==='darwin' && state.status==='enabled')return true;
    return state.openAtLogin;
  }catch(error){
    if(verify)throw error;
    return false;
  }
}

export function changeLogin(host:LoginHost, os:string, value:boolean){
  if(!supportsLogin(host,os))throw Error('Windows 또는 Mac 설치 버전에서만 설정할 수 있습니다.');
  host.setLoginItemSettings({openAtLogin:value});
  if(loginEnabled(host,os,true)!==value){
    throw Error(os==='darwin'?'응용 프로그램 폴더에 KOKO를 설치하고 로그인 항목을 확인해 주세요.':'Windows 시작 앱 설정을 확인해 주세요.');
  }
}
