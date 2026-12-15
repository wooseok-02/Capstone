import {supportsLogin,loginEnabled,changeLogin} from './lib/login-start';
import {selectItem,plan,snapshot} from './lib/batch';
'use strict';
import { app, BrowserWindow, Menu, Tray, screen, ipcMain, nativeImage, nativeTheme, safeStorage, shell, dialog } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ApiClient } from './lib/api-client';
import { AuthService } from './lib/auth-service';
import { SecureTokenStore } from './lib/token-store';
import { validateBaseUrl } from './lib/oauth-utils';
import { DocumentService, fileListFromTree, scanFolder, safeFilePath, safeDownloadUrl, getFolderRows, statusFrom, sha256File, requireUuid, requireVersion, isExcluded, cleanRelative } from './lib/document-service';
import { AutoSyncManager } from './lib/auto-sync';
import * as crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import { entryDestination, shouldOpenAfterLogin } from './lib/entry-route';
import { demoEnabled, petDestination, workspaceConnection } from './lib/demo-mode';
import { loadTheme, saveTheme, normalizeTheme } from './lib/theme-preferences';
import type { ThemeMode } from './lib/theme-preferences';
const DEMO_MODE = demoEnabled({ isPackaged: app.isPackaged, argv: process.argv });

const APP_ICON = path.join(__dirname, 'assets', 'koko-icon.png');
const PET_WIDTH = 348;
const PET_HEIGHT = 362;
const PET_NOTICE_MAX_HEIGHT = 172;
const PET_NOTICE_OVERLAP = 40;
function petWindowSize(scale:number){
  const factor=scale/100;
  const width=Math.round(PET_WIDTH*factor);
  const petHeight=Math.round(230*factor);
  const height=Math.max(Math.round(PET_HEIGHT*factor),PET_NOTICE_MAX_HEIGHT+petHeight-PET_NOTICE_OVERLAP);
  return {width,height};
}
let petWindow = null;
let petReactReady = false;
let petReactWatchdog = null;
function clearPetReactWatchdog() { if (petReactWatchdog) clearTimeout(petReactWatchdog); petReactWatchdog = null; }
let authWindow = null;
let workspaceWindow = null;
let tray = null;
let apiUrl = '';
let auth;
let configFile;
let bootPromise;
let historyFile;
let selectedTheme: ThemeMode = 'light';
// Device-only UI preferences. Server data, token state, and folder sync remain unchanged.
type KokoAppSettings = {
  popupEnabled: boolean; soundEnabled: boolean; soundVolume: number;
  focusEnabled: boolean; quietHoursEnabled: boolean; quietStart: string; quietEnd: string;
  startAtLogin: boolean; closeBehavior: 'tray' | 'quit'; petScale: number;
};
const DEFAULT_APP_SETTINGS:KokoAppSettings = {
  popupEnabled:true, soundEnabled:false, soundVolume:70, focusEnabled:false,
  quietHoursEnabled:false, quietStart:'22:00', quietEnd:'07:00',
  startAtLogin:false, closeBehavior:'tray', petScale:80
};
let appSettings:KokoAppSettings={...DEFAULT_APP_SETTINGS};
let appSettingsFile='';
let isAppQuitting=false;
const validClock=(v:unknown):v is string=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
function cleanAppSettings(raw:unknown):KokoAppSettings {
  const v=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  return {
    popupEnabled:typeof v.popupEnabled==='boolean'?v.popupEnabled:true,
    soundEnabled:typeof v.soundEnabled==='boolean'?v.soundEnabled:false,
    soundVolume:typeof v.soundVolume==='number'&&Number.isFinite(v.soundVolume)?Math.max(0,Math.min(100,Math.round(v.soundVolume))):70,
    focusEnabled:typeof v.focusEnabled==='boolean'?v.focusEnabled:false,
    quietHoursEnabled:typeof v.quietHoursEnabled==='boolean'?v.quietHoursEnabled:false,
    quietStart:validClock(v.quietStart)?v.quietStart:'22:00',
    quietEnd:validClock(v.quietEnd)?v.quietEnd:'07:00',
    startAtLogin:typeof v.startAtLogin==='boolean'?v.startAtLogin:false,
    closeBehavior:v.closeBehavior==='quit'?'quit':'tray',
    petScale:typeof v.petScale==='number'&&Number.isFinite(v.petScale)?Math.max(60,Math.min(130,Math.round(v.petScale/5)*5)):80
  };
}
function loadAppSettings(){
  try {appSettings=cleanAppSettings(JSON.parse(fs.readFileSync(appSettingsFile,'utf8')));}catch{appSettings={...DEFAULT_APP_SETTINGS};}
}
function inQuietHours(now=new Date()):boolean {
  if(!appSettings.quietHoursEnabled||appSettings.quietStart===appSettings.quietEnd)return false;
  const time=now.getHours()*60+now.getMinutes();
  const toMinutes=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3,5));
  const start=toMinutes(appSettings.quietStart),end=toMinutes(appSettings.quietEnd);
  return start<end?(time>=start&&time<end):(time>=start||time<end);
}
function suppressPetPopups():boolean{return !appSettings.popupEnabled||appSettings.focusEnabled||inQuietHours();}
function publishAppSettings(){for(const win of [workspaceWindow,petWindow])if(win&&!win.isDestroyed())win.webContents.send('koko:app-settings-updated',{...appSettings,version:app.getVersion(),canStartAtLogin:supportsLogin(app,process.platform)});}
function saveAppSettings(){
  const temp=appSettingsFile+'.tmp';
  try {fs.writeFileSync(temp,JSON.stringify(appSettings,null,2),{mode:0o600});fs.renameSync(temp,appSettingsFile);}
  finally {try{fs.rmSync(temp,{force:true});}catch{}}
  publishAppSettings();
}

let hasAuthenticatedBefore = false;
let selectedScan = null;
const pendingSelections=new Map<string,any>()
let lastSnapshot:any=null,inflight:any=null
async function allStatus(){
 if(DEMO_MODE||!auth?.user)return {folders:[],documents:[],configured:false}
 const scope=accountScope()
 if(inflight?.scope===scope)return inflight.task
 const task=(async()=>{
 await auth.fetchUser()
 if(scope!==accountScope())throw Error('계정이 변경됐습니다.')
 const value=await snapshot(deviceService(),lastSnapshot?.scope===scope?lastSnapshot:null)
 if(accountScope()!==scope)throw Error('계정이 변경되었습니다.')
  value.folders=value.folders.map(x=>({...x,created_at:typeof x.created_at==='string'?x.created_at:null}))
 lastSnapshot={scope,...value}
 return {...value,folderId:latestFolderId||restoreLastFolderId()}
 })()
 inflight={scope,task}
 try{return await task}finally{if(inflight?.task===task)inflight=null}
}
async function prepareSelections(paths:string[]){
 const scope=accountScope(),known=[]
 if(!DEMO_MODE){
 const service=deviceService(),device=await service.storedDeviceId()
 if(device)for(const f of getFolderRows(await service.listFolders())){
 const folderId=f.folder_id||f.id,info=await service.getFolder(folderId)
 if(!Array.isArray(info.excluded_paths)||!Array.isArray(info.locations))throw Error('등록 폴더 정보를 확인할 수 없습니다.')
 for(const loc of info.locations)if(loc.device_id===device)known.push({path:loc.local_path,folderId,locked:info.excluded_paths.map(cleanRelative)})
 }
 }
 if(scope!==accountScope())throw Error('계정이 변경됐습니다.')
 const scans=[],errors=[]
 for(const p of paths)try{
 const scan=selectItem(p,known),token=crypto.randomUUID()
 pendingSelections.set(token,{scope,scan})
 if(!scan.single)selectedScan=scan
 scans.push({...scan,token})
 }catch(e){errors.push(path.basename(p)+' · '+e.message)}
 if(errors.length&&!scans.length)throw Error(errors.join(' / '))
 if(errors.length)scans[0].warning=errors.join(' / ')
 return scans
}
let latestFolderId = null;
let isUploading = false;
let uploadSession={running:false,progress:null,result:null,error:null,startedAt:null,finishedAt:null};
let activeUploadScope=null;
let pendingOpenNoticeId=null;
function publishUploadProgress(state){
  uploadSession.progress=state;
  if(workspaceWindow && !workspaceWindow.isDestroyed())workspaceWindow.webContents.send('koko:document-progress',state);
}
function failureFile(){return path.join(app.getPath('userData'),'koko-upload-failures-'+crypto.createHash('sha256').update(accountScope()).digest('hex').slice(0,24)+'.json');}
async function storeFailureList(failures,folderId=latestFolderId){
  if(!folderId)return;
  const file=failureFile(),temp=file+'.tmp-'+crypto.randomBytes(4).toString('hex');
  let previous: any={};try{previous=JSON.parse(await fs.promises.readFile(file,'utf8'))}catch{}
  const folders=previous.folders&&typeof previous.folders==='object'?previous.folders:{};
  const cleaned=failures.map(f=>({relative_path:f.relative_path,error:String(f.error||'').slice(0,250),stage:f.stage||'register',status:f.status||'upload_failed',error_code:f.error_code||null,document_id:f.document_id||null,version:f.version||null,retryable:f.retryable!==false}));
  folders[folderId]=cleaned;
  try{await fs.promises.writeFile(temp,JSON.stringify({version:2,lastFolderId:folderId,folders}),{mode:0o600});await fs.promises.rename(temp,file);}finally{await fs.promises.rm(temp,{force:true}).catch(()=>{});}
}
async function loadFailureList(folderId=latestFolderId||restoreLastFolderId()){
  try{
    const data=JSON.parse(await fs.promises.readFile(failureFile(),'utf8'));
    if(data.version===2){const key=folderId||data.lastFolderId;return {folderId:key,failures:data.folders?.[key]||[]};}
    return {folderId:data.folderId,failures:data.folderId===folderId?data.failures||[]:[]};
  }catch{return {folderId:folderId||null,failures:[]};}
}

// Continuous account-scoped notification poller; unrelated to file watching/upload.
let notificationWatch: ReturnType<typeof setTimeout>|null=null;
let notificationGeneration=0;
let notificationScope='';
let knownNotices=new Set<string>();
let notificationFailureCount=0;
let notificationSignature='';
let activePetNotice:string|null=null;
const petNoticeQueue:{id:string;title:string;description:string}[]=[];
const POLL_INTERVAL_MS=5_000;
function notifyWorkspaceNotices(){
  if(workspaceWindow&&!workspaceWindow.isDestroyed())workspaceWindow.webContents.send('koko:notifications-changed');
}
function pumpPetNotice(){
  if(activePetNotice||!petReactReady||!petWindow||petWindow.isDestroyed()||!petNoticeQueue.length)return;
  if(suppressPetPopups()){petNoticeQueue.length=0;return;}
  const item=petNoticeQueue[0];activePetNotice=item.id;
  petWindow.webContents.send('koko:pet-notification',item);
}
function releasePetNotice(id:string){
  if(activePetNotice!==id)return;
  petNoticeQueue.shift();activePetNotice=null;pumpPetNotice();
}
function stopNoticeWatch(){
  notificationGeneration++;
  if(notificationWatch)clearTimeout(notificationWatch);
  notificationWatch=null;notificationScope='';knownNotices.clear();notificationFailureCount=0;notificationSignature='';
  activePetNotice=null;petNoticeQueue.length=0;
  if(petWindow&&!petWindow.isDestroyed())petWindow.webContents.send('koko:pet-notification-clear');
}
// Pagination and cursors are separate from the UI's 8-notification pages.
async function scanUnreadNotices(service:DocumentService,generation:number){
  const fresh:any[]=[];let total=0;let unreadCount=0;
  for(let offset=0;offset<10_000;offset+=100){
    const page=await service.listNotifications({limit:100,offset,unreadOnly:true});
    if(generation!==notificationGeneration)return null;
    total=page.total_count;unreadCount=page.unread_count;
    let metKnown=false;
    for(const n of page.notifications){
      if(knownNotices.has(n.notification_id)){metKnown=true;break;}
      fresh.push(n);
    }
    if(metKnown||page.notifications.length<100||offset+100>=page.unread_count)break;
  }
  return {fresh,total,unreadCount};
}
async function queueFreshNotices(service:DocumentService,fresh:any[],generation:number){
  const deviceId=await service.storedDeviceId();
  if(generation!==notificationGeneration)return;
  if(suppressPetPopups())return;
  for(const n of [...fresh].reverse()){
    if(!deviceId||!n.source_device_id||n.source_device_id!==deviceId)continue;
    if(typeof n.bubble_message!=='string'||!n.bubble_message.trim())continue;
    if(petNoticeQueue.some(item=>item.id===n.notification_id))continue;
    petNoticeQueue.push({id:n.notification_id,title:typeof n.title==='string'&&n.title.trim()?n.title:'관련 기록 알림',description:n.bubble_message.trim()});
  }
  pumpPetNotice();
}
async function pollUploadNotices(generation:number){
  if(generation!==notificationGeneration||DEMO_MODE||!auth?.user)return;
  const service=deviceService();
  try{
    const state=await scanUnreadNotices(service,generation);
    if(!state||generation!==notificationGeneration||notificationScope!==accountScope())return;
    const {fresh,total,unreadCount}=state;
    // Existing seen notifications remain seen even when the same ID occurs again.
    for(const n of fresh)knownNotices.add(n.notification_id);
    const signature=`${total}|${unreadCount}|${fresh.map(n=>n.notification_id).join(',')}`;
    if(notificationSignature!==signature){notificationSignature=signature;notifyWorkspaceNotices();}
    await queueFreshNotices(service,fresh,generation);
    notificationFailureCount=0;
  }catch(error){
    notificationFailureCount=Math.min(5,notificationFailureCount+1);
    console.warn('[KOKO] 알림 조회 실패:',(error as Error)?.message);
    if((error as {status?:number})?.status===401){stopNoticeWatch();return;}
  }
  if(generation!==notificationGeneration||!auth?.user)return;
  const delay=notificationFailureCount?Math.min(60_000,POLL_INTERVAL_MS*2**notificationFailureCount):POLL_INTERVAL_MS;
  notificationWatch=setTimeout(()=>{void pollUploadNotices(generation);},delay);
}
async function watchUploadNotices(){
  if(DEMO_MODE||!auth?.user)return;
  const scope=accountScope();
  if(notificationScope===scope)return; // never duplicate timers when uploads occur
  stopNoticeWatch();notificationScope=scope;
  const generation=notificationGeneration;
  const seededAt=Date.now();
  try{
    const service=deviceService();
    const state=await scanUnreadNotices(service,generation);
    if(!state||generation!==notificationGeneration||scope!==accountScope())return;
    // Existing unread alerts are history, not new desktop bubbles at login.
    for(const n of state.fresh)knownNotices.add(n.notification_id);
    // A notification created while the initial snapshot was in flight is genuinely new.
    const createdDuringSeed=state.fresh.filter(n=>{
      const timestamp=Date.parse(typeof n.created_at==='string'?n.created_at:'');
      return Number.isFinite(timestamp)&&timestamp>seededAt;
    });
    if(createdDuringSeed.length)await queueFreshNotices(service,createdDuringSeed,generation);
    if(generation!==notificationGeneration)return;
    notificationSignature=`${state.total}|${state.unreadCount}|`;
    notifyWorkspaceNotices();
    notificationWatch=setTimeout(()=>{void pollUploadNotices(generation);},POLL_INTERVAL_MS);
  }catch(error){
    console.warn('[KOKO] 알림 초기 조회 실패:',(error as Error)?.message);
    if(generation===notificationGeneration){notificationWatch=setTimeout(()=>{void watchUploadNoticesRetry(generation);},POLL_INTERVAL_MS);}
  }
}
async function watchUploadNoticesRetry(generation:number){
  if(generation!==notificationGeneration||!auth?.user)return;
  notificationScope='';await watchUploadNotices();
}
let folderRegistryPath;
let interactiveLoginPending = false;
let autoSync = null;
let autoSyncInitialization = null;
const recentlyDownloaded = new Map(); // User-selected local paths; never expose to renderer
const DEFAULT_API_URL = 'https://capstone.nsu-coco.online'; // public API origin only; never put secrets here
let lastFolderPath;
let knownLastFolderId = null;
const accountScope = () => [apiUrl, auth?.user?.provider, auth?.user?.id].join('|');
const deviceService = (onProgress: (state: any) => void = () => {}) => new DocumentService({
  baseUrl: apiUrl, accessToken: auth.access,
  getAccessToken: async () => { if (Date.now() > auth.expiresAt - 30000) await auth.refreshSession(); return auth.access; },
  userData: app.getPath('userData'), accountKey: accountScope(), refreshAccessToken: async()=>auth.refreshSession(), onProgress
});
const lastFolderFilename = () => path.join(app.getPath('userData'),'koko-last-folder-' + crypto.createHash('sha256').update(accountScope()).digest('hex').slice(0,20) + '.json');

function notifySync(status) {
  if (workspaceWindow && !workspaceWindow.isDestroyed()) workspaceWindow.webContents.send('koko:sync-state',status);
}
async function ensureAutoSync() {
  if (DEMO_MODE || !auth?.user || !auth?.access || !apiUrl) return null;
  if (autoSync && autoSync.currentScope === accountScope()) return autoSync;
  if (autoSyncInitialization) return autoSyncInitialization;
  const scope=accountScope();
  autoSyncInitialization=(async()=>{
    autoSync?.stop();autoSync=null;
    const candidate=new AutoSyncManager({userData:app.getPath('userData'),accountKey:scope,apiOrigin:apiUrl,
      serviceFactory:()=>deviceService(),onUpdate:notifySync});
    await candidate.load();
    if (!auth?.user || !auth?.access || accountScope()!==scope) {candidate.stop();return null;}
    candidate.currentScope=scope;autoSync=candidate;candidate.start();return candidate;
  })();
  try{return await autoSyncInitialization;}finally{autoSyncInitialization=null;}
}
function stopAutoSync(){autoSync?.stop();autoSync=null;}

function restoreLastFolderId() {
  if (knownLastFolderId) return knownLastFolderId;
  try { const s=JSON.parse(fs.readFileSync(lastFolderFilename(),'utf8')); if (typeof s.folderId === 'string' && /^[0-9a-f-]{36}$/i.test(s.folderId)) knownLastFolderId=s.folderId; } catch {}
  return knownLastFolderId;
}

function secureWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
}
function sendStatus(state) {
  for (const win of [authWindow, petWindow, workspaceWindow]) {
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('koko:auth-state', state);
    }
  }
}
function publicState() {
  if (DEMO_MODE) return { phase: 'demo', user: null, apiConfigured: false, apiBaseUrl: '', oauthEnabled: false, hasAuthenticatedBefore: false, demoMode: true };
  return { ...auth.snapshot(), apiConfigured: !!apiUrl, apiBaseUrl: apiUrl, oauthEnabled: true, hasAuthenticatedBefore, demoMode: false };
}
function recordSuccessfulAuthentication() {
  if (hasAuthenticatedBefore) return;
  hasAuthenticatedBefore = true;
  try { fs.writeFileSync(historyFile, JSON.stringify({ hasAuthenticatedBefore: true }), { mode: 0o600 }); }
  catch { /* The account is authenticated; UI-only history does not affect it. */ }
}
function loadConfig() {
  apiUrl = DEFAULT_API_URL;
  if(app.isPackaged)return;
  try {
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (config?.apiBaseUrl) apiUrl = validateBaseUrl(config.apiBaseUrl);
  } catch { apiUrl = DEFAULT_API_URL; }
  if (process.env.KOKO_API_BASE_URL) {
    try { apiUrl = validateBaseUrl(process.env.KOKO_API_BASE_URL); }
    catch { apiUrl = ''; }
  }
}
function createPetWindow() {
  if (petWindow && !petWindow.isDestroyed()) return petWindow;
  const workArea = screen.getPrimaryDisplay().workArea;
  const {width:petWidth,height:petHeight}=petWindowSize(appSettings.petScale);
  petReactReady = false;
  clearPetReactWatchdog();
  petWindow = new BrowserWindow({
    width: petWidth, height: petHeight,
    x: workArea.x + workArea.width - petWidth - 30,
    y: workArea.y + workArea.height - petHeight - 26,
    useContentSize: true, frame: false, transparent: true, backgroundColor: '#00000000',
    hasShadow: false, alwaysOnTop: true, skipTaskbar: true,
    maximizable: false, minimizable: false, fullscreenable: false, resizable: false,
    show: false, icon: APP_ICON,
    webPreferences: { autoplayPolicy:'no-user-gesture-required', preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  secureWindow(petWindow);
  const reactPetHtml = path.join(__dirname, 'renderer', 'react-dist', 'pet-react.html');
  // A missing React build is a startup error; do not silently launch an untyped legacy pet.
  if (!fs.existsSync(reactPetHtml)) {
    throw new Error('React 펫 빌드가 없습니다. npm run build:ui를 실행하세요.');
  }
  void petWindow.loadURL(pathToFileURL(reactPetHtml).href).then(() => {
    // Detect an unsuccessful React render and surface an actionable error rather than an invisible pet.
    if (petWindow && !petWindow.isDestroyed() && !petReactReady) {
      petReactWatchdog = setTimeout(() => {
        petReactWatchdog = null;
        if (!petReactReady && petWindow && !petWindow.isDestroyed()) {
          console.error('[KOKO] React 펫 렌더링에 실패했습니다. 개발자 콘솔과 UI 빌드를 확인하세요.');
          dialog.showErrorBox('코코 펫 표시 실패', 'React 펫 화면을 표시하지 못했습니다. npm run check로 검사하세요.');
        }
      }, 7000);
    }
  }).catch((error: Error) => {
    console.error('[KOKO] React 펫 화면 로드 실패:', error?.message);
    dialog.showErrorBox('코코 펫 로드 실패', 'React 화면 파일을 불러오지 못했습니다. npm run check를 실행하세요.');
  });
  petWindow.once('ready-to-show', () => petWindow?.show());
  petWindow.on('closed', () => { clearPetReactWatchdog(); petWindow = null; petReactReady = false; activePetNotice = null; });
  return petWindow;
}

function resizePetWindow(scale:number){
  if(!petWindow||petWindow.isDestroyed())return;
  const {width,height}=petWindowSize(scale);
  const bounds=petWindow.getBounds(),area=screen.getDisplayMatching(bounds).workArea;
  const x=Math.max(area.x,Math.min(bounds.x+bounds.width-width,area.x+area.width-width));
  const y=Math.max(area.y,Math.min(bounds.y+bounds.height-height,area.y+area.height-height));
  petWindow.setBounds({x,y,width,height});
}
function createAuthWindow() {
  if (authWindow && !authWindow.isDestroyed()) {
    if (authWindow.isMinimized()) authWindow.restore();
    authWindow.show(); authWindow.focus(); return authWindow;
  }
  authWindow = new BrowserWindow({
    width: 780, height: 830, minWidth: 620, minHeight: 640,
    frame: false, show: false, title: '코코 (KOKO)', icon: APP_ICON,
    backgroundColor: '#F2EFE7', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  secureWindow(authWindow);
  authWindow.loadURL(pathToFileURL(path.join(__dirname, 'renderer', 'react-dist', 'auth-react.html')).href);
  authWindow.once('ready-to-show', () => authWindow?.show());
  authWindow.on('closed', () => {
    authWindow = null;
    if (auth && ['preparing', 'waiting', 'exchanging'].includes(auth.phase)) {
      interactiveLoginPending = false;
      auth.cancel(true);
    }
  });
  return authWindow;
}

function createWorkspaceWindow() {
  // The explicit dev-only demo never constitutes authentication. Production requires OAuth.
  if (!DEMO_MODE && entryDestination(auth) !== 'workspace') return createAuthWindow();
  if (workspaceWindow && !workspaceWindow.isDestroyed()) {
    if (workspaceWindow.isMinimized()) workspaceWindow.restore();
    workspaceWindow.show(); workspaceWindow.focus(); return workspaceWindow;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(1440, area.width);
  const height = Math.min(900, area.height);
  workspaceWindow = new BrowserWindow({
    width, height, x: Math.round(area.x+(area.width-width)/2), y: Math.round(area.y+(area.height-height)/2),
    minWidth: Math.min(800, area.width), minHeight: Math.min(600, area.height),
    resizable: true, maximizable: true, minimizable: true,
    frame: false, show: false, title: '코코 (KOKO) — 나의 작업실',
    backgroundColor: '#F2EFE7', icon: APP_ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname,'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  secureWindow(workspaceWindow);
  workspaceWindow.loadURL(pathToFileURL(path.join(__dirname, 'renderer', 'react-dist', 'workspace-react.html')).href);
  workspaceWindow.webContents.on('did-finish-load',()=>{if(pendingOpenNoticeId){workspaceWindow.webContents.send('koko:open-notification',pendingOpenNoticeId);pendingOpenNoticeId=null;}});
  workspaceWindow.once('ready-to-show', () => workspaceWindow?.show());
  workspaceWindow.on('close',(event)=>{if(!isAppQuitting&&(DEMO_MODE||!!auth?.user)&&appSettings.closeBehavior==='tray'){event.preventDefault();workspaceWindow?.hide();}});
  const publishMaximized = () => { if(workspaceWindow && !workspaceWindow.isDestroyed())workspaceWindow.webContents.send('koko:workspace-maximized-changed',workspaceWindow.isMaximized()); };
  workspaceWindow.on('maximize',publishMaximized);
  workspaceWindow.on('unmaximize',publishMaximized);
  workspaceWindow.on('closed', () => { workspaceWindow = null; });
  return workspaceWindow;
}
// Pet click is the single entry point: login when signed out, workspace when signed in.
async function openKokoFromPet() {
  if (DEMO_MODE) return createWorkspaceWindow();
  try { await bootPromise; } catch { /* show the login UI if restore failed */ }
  if (petDestination({demoMode:DEMO_MODE, session:auth}) === 'workspace') {
    // Avoid leaving a redundant account window above the workspace.
    if (authWindow && !authWindow.isDestroyed()) authWindow.close();
    return createWorkspaceWindow();
  }
  return createAuthWindow();
}
function checkWorkspaceSender(event) {
  return !!workspaceWindow && !workspaceWindow.isDestroyed() && event.sender === workspaceWindow.webContents;
}

function showPetMenu() {
  Menu.buildFromTemplate([
    { label: '코코 열기', click: () => { void openKokoFromPet(); } },
    { label: DEMO_MODE ? '개발용 시연 중 · 로그인 없음' : '로그인 및 계정 관리', enabled: !DEMO_MODE, click: createAuthWindow },
    { label: '작업실 열기', click: () => { void openKokoFromPet(); } },
    { label: selectedTheme === 'dark' ? '라이트모드 켜기' : '다크모드 켜기', click: () => { try { updateTheme(selectedTheme === 'dark' ? 'light' : 'dark'); } catch (e) { dialog.showErrorBox('테마 저장 실패', e.message); } } },
    { type: 'separator' },
    { label: '로그인 취소', enabled: !!auth?.pending, click: () => { interactiveLoginPending = false; auth.cancel(); } },
    { label: '로그아웃', enabled: !!auth?.user, click: () => { interactiveLoginPending = false; void auth.logout(); } },
    { type: 'separator' },
    { label: '코코 종료', click: () => app.quit() }
  ]).popup({ window: petWindow ?? undefined });
}
function createTray() {
  tray = new Tray(nativeImage.createFromPath(APP_ICON).resize({ width: 24, height: 24 }));
  tray.setToolTip('코코 KOKO — 데스크톱 펫');
  tray.on('double-click', () => createPetWindow().show());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '코코 표시', click: () => createPetWindow().show() },
    { label: DEMO_MODE ? '개발용 시연 중 · 서버 미연결' : '로그인 및 계정 관리', enabled: !DEMO_MODE, click: createAuthWindow },
    { label: '작업실 열기', click: () => { void openKokoFromPet(); } },
    { label: selectedTheme === 'dark' ? '라이트모드 켜기' : '다크모드 켜기', click: () => { try { updateTheme(selectedTheme === 'dark' ? 'light' : 'dark'); } catch (e) { dialog.showErrorBox('테마 저장 실패', e.message); } } },
    { label: '종료', click: () => app.quit() }
  ]));
}
function checkSender(event) {
  return !!authWindow && !authWindow.isDestroyed() && event.sender === authWindow.webContents;
}
async function canOpenNotificationLocal(input){
  const documentId=requireUuid(input?.documentId,'문서 ID'),version=requireVersion(input?.version);
  const service=deviceService(),deviceId=await service.storedDeviceId();
  if(!deviceId)return {available:false,reason:'현재 기기 등록 정보 없음'};
  const downloaded=recentlyDownloaded.get(documentId+'|'+version);
  if(downloaded){try{const doc=await service.getDocument(documentId);const row=(doc.versions||[]).find(v=>v.version===version);if(row?.sha256&&fs.lstatSync(downloaded).isFile()&&(await sha256File(downloaded)).toLowerCase()===row.sha256.toLowerCase())return {available:true,file:downloaded};}catch{}}
  let location;
  try{location=await service.getLocation(documentId,deviceId);}catch(e){if(e.status===404)return {available:false,reason:'현재 기기에 해당 파일 없음'};throw e;}
  if(!location?.local_path||location.version!==version)return {available:false,reason:'현재 기기의 파일 버전 불일치'};
  const approved=[selectedScan?.root,...(autoSync?[...autoSync.records.values()].map(r=>r.root):[])].filter(Boolean);
  for(const root of approved){
    const relative=path.relative(path.resolve(root),path.resolve(location.local_path));
    if(!relative||relative.startsWith('..')||path.isAbsolute(relative))continue;
    try{
      const file=safeFilePath(root,relative.split(path.sep).join('/'));
      const doc=await service.getDocument(documentId);
      const latest=(doc.versions||[]).find(x=>x.version===version);
      if(latest?.sha256&&(await sha256File(file.abs)).toLowerCase()===latest.sha256.toLowerCase())return {available:true,file:file.abs};
    }catch{}
  }
  return {available:false,reason:'현재 PC에 검증된 원본 파일 없음'};
}
function publishTheme(theme) {
  for (const window of [workspaceWindow, authWindow, petWindow]) {
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('koko:theme-updated', theme);
    }
  }
}
function checkThemeSender(event) {
  return [workspaceWindow, authWindow, petWindow].some(window =>
    window && !window.isDestroyed() && event.sender === window.webContents);
}
function updateTheme(theme) {
  const nextTheme = normalizeTheme(theme);
  saveTheme(app.getPath('userData'), nextTheme);
  selectedTheme = nextTheme;
  nativeTheme.themeSource = selectedTheme;
  publishTheme(selectedTheme);
  return selectedTheme;
}
import { latest, downloadRelease } from './lib/release-update';
function registerIpc() {
  let updating=false;
  ipcMain.handle('koko:check-update',async event=>{
    if(!checkWorkspaceSender(event)||updating)throw Error('현재 업데이트할 수 없습니다.');
    updating=true;
    try{
      const file=await latest(app.getVersion());
      if(!file)return '현재 설치 가능한 새 버전이 없습니다.';
      const mac=process.platform==='darwin';
      const answer=await dialog.showMessageBox({type:'question',buttons:['취소','다운로드 및 열기'],cancelId:0,defaultId:0,
        message:'KOKO '+file.tag+(file.preview?' (사전 릴리즈)':''),
        detail:mac?'다운로드 후 코코가 종료됩니다. 열린 DMG에서 KOKO를 응용 프로그램 폴더로 옮겨 교체하세요.':'다운로드 후 코코가 종료됩니다. 설치 마법사를 진행하세요.'});
      if(answer.response!==1)return '업데이트를 취소했습니다.';
      if(!app.isPackaged||uploadSession.running)throw Error('설치된 앱에서 업로드 완료 후 시도하세요.');
      const target=await downloadRelease(file,app.getPath('temp'));
      if(uploadSession.running)throw Error('업로드 완료 후 다시 시도하세요.');
      const error=await shell.openPath(target);
      if(error)throw Error(error);
      app.quit();
      return '설치 파일을 열었습니다.';
    }finally{updating=false}
  });
  ipcMain.on('koko:pet-render-ready', (event) => {
    if (petWindow && !petWindow.isDestroyed() && event.sender === petWindow.webContents) {
      petReactReady = true;
      clearPetReactWatchdog();
      pumpPetNotice();
    }
  });
  ipcMain.handle('koko:theme-get', (event) => {
    if (!checkThemeSender(event)) throw new Error('허용되지 않은 요청입니다.');
    return selectedTheme;
  });
  ipcMain.handle('koko:theme-set', (event, next) => {
    if (!checkThemeSender(event)) throw new Error('허용되지 않은 요청입니다.');
    if (next !== 'light' && next !== 'dark') throw new Error('올바르지 않은 테마입니다.');
    return updateTheme(next);
  });
  ipcMain.handle('koko:get-app-mode', () => ({ demoMode: DEMO_MODE, canUseBackend: !DEMO_MODE, notificationPreview: DEMO_MODE && process.argv.includes('--koko-notification-preview') }));
  ipcMain.handle('koko:app-settings-get',(event)=>{
    if(!checkWorkspaceSender(event)&&event.sender!==petWindow?.webContents)throw new Error('허용되지 않은 요청입니다.');
    if(supportsLogin(app,process.platform))appSettings.startAtLogin=loginEnabled(app,process.platform);
    return {...appSettings,version:app.getVersion(),canStartAtLogin:supportsLogin(app,process.platform)};
  });
  ipcMain.handle('koko:app-settings-set',(event,patch:Partial<KokoAppSettings>)=>{
    if(!checkWorkspaceSender(event))throw new Error('허용되지 않은 요청입니다.');
    if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new Error('잘못된 설정 값입니다.');
    const allowed=new Set(['popupEnabled','soundEnabled','soundVolume','focusEnabled','quietHoursEnabled','quietStart','quietEnd','startAtLogin','closeBehavior','petScale']);
    if(Object.keys(patch).some(k=>!allowed.has(k)))throw new Error('허용되지 않은 설정입니다.');
    for(const [k,v] of Object.entries(patch)){
      if(['popupEnabled','soundEnabled','focusEnabled','quietHoursEnabled','startAtLogin'].includes(k)&&typeof v!=='boolean')throw new Error('올바르지 않은 설정 값입니다.');
      if(k==='soundVolume'&&(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100))throw new Error('알림 음량은 0~100이어야 합니다.');
      if((k==='quietStart'||k==='quietEnd')&&!validClock(v))throw new Error('시간 형식이 올바르지 않습니다.');
      if(k==='closeBehavior'&&v!=='tray'&&v!=='quit')throw new Error('닫기 동작이 올바르지 않습니다.');
      if(k==='petScale'&&(typeof v!=='number'||!Number.isInteger(v)||v<60||v>130))throw new Error('펫 크기는 60~130% 사이여야 합니다.');
    }
    const next=cleanAppSettings({...appSettings,...patch});
    if('startAtLogin' in patch){
      changeLogin(app,process.platform,next.startAtLogin);
    }
    appSettings=next;saveAppSettings();
    if('petScale' in patch)resizePetWindow(next.petScale);
    if(suppressPetPopups()){
      activePetNotice=null;petNoticeQueue.length=0;
      if(petWindow&&!petWindow.isDestroyed())petWindow.webContents.send('koko:pet-notification-clear');
    }
    return {...appSettings,version:app.getVersion(),canStartAtLogin:supportsLogin(app,process.platform)};
  });

  ipcMain.handle('koko:open-entry', async (event) => {
    if (event.sender !== petWindow?.webContents) throw new Error('허용되지 않은 요청입니다.');
    await openKokoFromPet();
    return true;
  });
  ipcMain.handle('koko:open-workspace', (event) => {
    if (event.sender !== authWindow?.webContents && event.sender !== petWindow?.webContents) return false;
    if (!DEMO_MODE && entryDestination(auth) !== 'workspace') { createAuthWindow(); return false; }
    createWorkspaceWindow(); return true;
  });
  ipcMain.handle('koko:close-workspace', (event) => { if(!checkWorkspaceSender(event))return false; if(appSettings.closeBehavior==='quit')app.quit();else workspaceWindow?.hide();return true; });
  ipcMain.handle('koko:minimize-workspace', (event) => { if (checkWorkspaceSender(event)) workspaceWindow?.minimize(); return true; });
  ipcMain.handle('koko:is-workspace-maximized', (event) => { if (!checkWorkspaceSender(event)) return false; return !!workspaceWindow?.isMaximized(); });
  ipcMain.handle('koko:toggle-maximize-workspace', (event) => {
    if (!checkWorkspaceSender(event) || !workspaceWindow || workspaceWindow.isDestroyed()) return false;
    if (workspaceWindow.isMaximized()) workspaceWindow.unmaximize();
    else workspaceWindow.maximize();
    return workspaceWindow.isMaximized();
  });
  ipcMain.handle('koko:release-selection',(event,token)=>{
 if(checkWorkspaceSender(event))pendingSelections.delete(token)
 })
  ipcMain.handle('koko:choose-workspace-folder',async(event,files=false)=>{
 if(!checkWorkspaceSender(event)||isUploading)throw Error('선택할 수 없습니다.')
 const result=await dialog.showOpenDialog(workspaceWindow,{title:files?'파일 선택':'폴더 선택',properties:files?['openFile','multiSelections']:['openDirectory','multiSelections']})
 return result.canceled?null:prepareSelections(result.filePaths)
 })
 ipcMain.handle('koko:workspace-drop-folder',async(event,paths)=>{
 if(!checkWorkspaceSender(event)||isUploading||!Array.isArray(paths)||!paths.every(p=>typeof p==='string'&&path.isAbsolute(p)))throw Error('경로를 확인하세요.')
 return prepareSelections(paths)
 })
  ipcMain.handle('koko:workspace-connection', async (event) => {
    if (!checkWorkspaceSender(event)) throw new Error('허용되지 않은 요청입니다.');
    await bootPromise;
    return workspaceConnection({ demoMode: DEMO_MODE, session: auth, apiUrl });
  });
  ipcMain.handle('koko:workspace-overview', async (event) => {
    if (!checkWorkspaceSender(event)) throw new Error('허용되지 않은 요청입니다.');
    return allStatus()
  });
  ipcMain.handle('koko:workspace-open-local', async (event, relative) => {
    if (!checkWorkspaceSender(event) || DEMO_MODE || !auth?.user) throw new Error('로그인이 필요합니다.');
    if (!selectedScan) throw new Error('먼저 폴더를 다시 선택해 주세요.');
    if (typeof relative !== 'string') throw new Error('파일 경로가 올바르지 않습니다.');
    const file=safeFilePath(selectedScan.root,relative);
    return {error:await shell.openPath(file.abs)};
  });
  ipcMain.handle('koko:workspace-notifications', async (event, options: {limit?:number;offset?:number;unreadOnly?:boolean}={}) => {
    if (!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user) throw Error('실제 로그인 후에만 알림을 조회할 수 있습니다.');
    return deviceService().listNotifications({limit:options?.limit??20,offset:options?.offset??0,unreadOnly:options?.unreadOnly??false});
  });
  ipcMain.handle('koko:workspace-notification-detail', async (event, id) => {
    if (!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user) throw Error('로그인이 필요합니다.');
    return deviceService().getNotification(id);
  });
  ipcMain.handle('koko:workspace-notification-read', async (event, id) => {
    if (!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user) throw Error('로그인이 필요합니다.');
    return deviceService().markNotificationRead(id);
  });
  ipcMain.handle('koko:workspace-notification-source-location',async(event,input)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('로그인이 필요합니다.');
    const documentId=requireUuid(input?.documentId,'문서 ID'),version=requireVersion(input?.version);
    const service=deviceService(),deviceId=await service.storedDeviceId();
    if(!deviceId||!input?.sourceDeviceId||deviceId!==input.sourceDeviceId)return {path:null,reason:'다른 기기에서 등록된 문서 또는 기기 정보 없음'};
    try{
      const location=await service.getLocation(documentId,deviceId);
      if(location?.version!==version||typeof location?.local_path!=='string')return {path:null,reason:'현재 기기에 해당 버전의 위치 정보가 없습니다.'};
      return {path:location.local_path.replace(/[\r\n\0]/g,'').slice(0,1024)};
    }catch(error){if((error as {status?:number}).status===404)return {path:null,reason:'원본 위치 확인 불가'};throw error;}
  });
  ipcMain.handle('koko:workspace-can-open-related-document',async(event,input)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('로그인이 필요합니다.');
    const documentId=requireUuid(input?.documentId,'문서 ID'),version=requireVersion(input?.version);
    const service=deviceService(),deviceId=await service.storedDeviceId();
    if(!deviceId||!input?.sourceDeviceId||deviceId!==input.sourceDeviceId)return {available:false,reason:'알림 발생 기기와 현재 기기가 다릅니다.'};
    const checked=await canOpenNotificationLocal({documentId,version});return {available:checked.available,reason:checked.reason||null};
  });
  ipcMain.handle('koko:workspace-semantic-search', async (event, input) => {
    if (!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user) throw Error('실제 로그인 후 AI 검색을 사용할 수 있습니다.');
    return deviceService().searchDocuments(input?.query,input?.topK??10);
  });
  ipcMain.handle('koko:workspace-can-open-notification-document',async(event,input)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('로그인이 필요합니다.');
    const check=await canOpenNotificationLocal(input);return {available:check.available,reason:check.reason||null};
  });
  ipcMain.handle('koko:workspace-reveal-notification-document',async(event,input)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('로그인이 필요합니다.');
    const check=await canOpenNotificationLocal(input);
    if(!check.available)return {opened:false,reason:check.reason||'현재 기기 파일 없음'};
    shell.showItemInFolder(check.file);return {opened:true};
  });
  ipcMain.handle('koko:workspace-open-notification-document', async (event, input) => {
    if (!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user) throw Error('로그인이 필요합니다.');
    const documentId=requireUuid(input?.documentId,'문서 ID');
    const version=requireVersion(input?.version);
    const service=deviceService(),deviceId=await service.storedDeviceId();
    const recent=recentlyDownloaded.get(documentId+'|'+version);
    if(recent){try{const info=await service.getDocument(documentId);const matching=(info.versions||[]).find(v=>v.version===version);const file=fs.lstatSync(recent);if(file.isFile()&&!file.isSymbolicLink()&&matching?.sha256&&(await sha256File(recent)).toLowerCase()===matching.sha256.toLowerCase()){const error=await shell.openPath(recent);return {opened:!error,reason:error||null};}}catch{recentlyDownloaded.delete(documentId+'|'+version);}}

    if(!deviceId)return {opened:false,reason:'이 PC의 기기 등록 정보가 없습니다. 원본 다운로드를 이용해 주세요.'};
    let location;
    try{location=await service.getLocation(documentId,deviceId)}
    catch(e){if(e.status===404)return {opened:false,reason:'이 PC에 등록된 문서 위치가 없습니다. 원본 다운로드를 이용해 주세요.'};throw e;}
    if(typeof location?.local_path!=='string')return {opened:false,reason:'이 PC에 등록된 파일 경로가 없습니다.'};
    // Never open an arbitrary path returned by a remote server: require a known opt-in/selected root.
    const recordRoots=[selectedScan?.root,...(autoSync?[...autoSync.records.values()].map(r=>r.root):[])].filter(Boolean);
    let localFile=null;
    for(const root of recordRoots){
      const relative=path.relative(path.resolve(root),path.resolve(location.local_path));
      if(!relative||relative.startsWith('..')||path.isAbsolute(relative))continue;
      try{localFile=safeFilePath(root,relative.split(path.sep).join('/'));break}catch{}
    }
    if(!localFile)return {opened:false,reason:'확인된 동기화 폴더에 이 파일이 없습니다. 원본 다운로드를 이용해 주세요.'};
    const info=await service.getDocument(documentId);
    const expected=(info.versions||[]).find(v=>v.version===version);
    if(!expected?.sha256||location.version!==version)return {opened:false,reason:'이 PC의 파일이 알림의 문서 버전과 일치하지 않습니다. 해당 버전을 다운로드해 주세요.'};
    if((await sha256File(localFile.abs)).toLowerCase()!==expected.sha256.toLowerCase())return {opened:false,reason:'파일 내용이 알림에서 참조한 버전과 다릅니다. 다운로드해 주세요.'};
    const error=await shell.openPath(localFile.abs);
    return {opened:!error,reason:error||null};
  });
  ipcMain.handle('koko:workspace-download', async (event, input) => {
    if (!checkWorkspaceSender(event) || DEMO_MODE || !auth?.user || !apiUrl) throw new Error('로그인과 서버 연결이 필요합니다.');
    const documentId=input?.documentId;
    if (typeof documentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(documentId)) throw new Error('문서 ID가 올바르지 않습니다.');
    await auth.fetchUser();
    const service=deviceService();
    const version=input?.version??null;
    if(version!==null)requireVersion(version);
    const response=await service.getDownloadUrl(documentId,version);
    const remote=safeDownloadUrl(response,apiUrl);
    const rawName=String(response?.file_name||input?.fileName||'download').replace(/[\/\\:*?"<>|\x00-\x1f]/g,'_').slice(0,120);
    const file=await dialog.showSaveDialog(workspaceWindow,{title:'R2 원본 파일 저장',defaultPath:rawName});
    if (file.canceled || !file.filePath) return {cancelled:true};
    const pending=file.filePath+'.koko-part-'+crypto.randomBytes(6).toString('hex');
    try {
      const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),120000);
      try {
        const result=await fetch(remote,{method:'GET',redirect:'error',signal:controller.signal});
        if (!result.ok || !result.body) throw Error('원본 다운로드 실패 (HTTP '+result.status+')');
        const size=Number(result.headers.get('content-length')||0);
        if (size>100*1024*1024)throw Error('100MB를 초과한 파일을 받지 않습니다.');
        let bytes=0;
        // Transform is imported at module scope below.
        const limit=new Transform({transform(chunk,_,cb){bytes+=chunk.length;cb(bytes>100*1024*1024?Error('다운로드 크기 제한 초과'):null,chunk)}});
        await pipeline(Readable.fromWeb(result.body as any),limit,fs.createWriteStream(pending,{flags:'wx'}));
      }finally{clearTimeout(timeout)}
      await fs.promises.rename(pending,file.filePath);
      recentlyDownloaded.set(documentId+'|'+response.version,file.filePath);
      if(recentlyDownloaded.size>50)recentlyDownloaded.delete(recentlyDownloaded.keys().next().value);
      let locationUpdated=false;
      const deviceId=await service.storedDeviceId();
      if(deviceId){try{const hash=await sha256File(file.filePath);await service.putLocation(documentId,deviceId,{localPath:file.filePath,version:response.version,sha256:hash});locationUpdated=true;}catch(e){console.warn('[KOKO] 로컬 위치 갱신 실패:',e?.message);}}
      return {saved:true,fileName:path.basename(file.filePath),locationUpdated};
    }catch(err){await fs.promises.unlink(pending).catch(()=>{});throw err;}
  });
  ipcMain.handle('koko:workspace-upload', async (event, payload) => {
    if (!checkWorkspaceSender(event)) throw new Error('허용되지 않은 요청입니다.');
    if (DEMO_MODE) throw new Error('개발용 시연 모드에서는 실제 업로드를 수행하지 않습니다.');
    if (isUploading) throw new Error('이미 업로드가 진행 중입니다.');
    if(!auth?.user||!apiUrl)throw Error('로그인이 필요합니다.')
 const scope=accountScope(),deviceName=String(payload.deviceName||'').trim()
 if(!deviceName||deviceName.length>64)throw Error('PC 이름을 확인하세요.')
 const jobs=plan(payload.items.map(item=>{
 const entry=pendingSelections.get(item.token)
 if(entry?.scope!==scope)throw Error('다시 선택해 주세요.')
 return {scan:entry.scan,exclusions:item.exclusions}
 }))
 if(!jobs.length)throw Error('선택한 파일이 없습니다.')
 isUploading=true
 try{
 for(const job of jobs){
 const confirm=await dialog.showMessageBox(workspaceWindow,{type:'warning',title:'클라우드 업로드 동의',message:job.root+' · '+job.files.length+'개',detail:job.single?'선택한 파일만 한 번 전송합니다. 기존 동기화 설정은 유지됩니다.':'자동 동기화는 이후 추가·수정 및 실제 삭제를 클라우드에 반영합니다. 이번에만 업로드하면 기존 동기화 설정은 유지됩니다.',buttons:job.single?['취소','이번에만 업로드']:['취소','이번에만 업로드','업로드 + 수정·삭제 자동 동기화'],defaultId:0,cancelId:0})
 if(!confirm.response)return {cancelled:true}
 job.autoSyncOptIn=!job.single&&confirm.response===2
 }
 if(scope!==accountScope())throw Error('다시 로그인해 주세요.')
 activeUploadScope=scope
 const selected=jobs.reduce((n,j)=>n+j.files.length,0)
 const batch:any={selected,sent:0,successful:[],uploadErrors:[],excluded:[]}
 uploadSession={running:true,progress:null,result:batch,error:null,startedAt:Date.now(),finishedAt:null}
 const warnings=[]
 for(const [i,job] of jobs.entries()){
 if(scope!==accountScope())throw Error('계정이 변경됐습니다.')
 const pausedSyncIds=autoSync?[...autoSync.records.values()].filter(r=>path.resolve(r.root)===path.resolve(job.root)).map(r=>r.folderId):[]
 const progress=p=>publishUploadProgress({...p,folder:job.root,index:i+1,groups:jobs.length,localSent:p.sent,localTotal:job.files.length,selected,sent:batch.sent+(p.sent||0),failed:batch.uploadErrors.length+(p.failed||0)})
 try{
 for(const id of pausedSyncIds)autoSync.stopOne(id)
 progress({stage:'device',sent:0})
 await auth.fetchUser()
 const service=deviceService(progress)
 const result:any=await service.run({root:job.root,tree:job.tree,exclusions:job.exclusions,deviceName,existingId:job.folderId,single:job.single,confirmedServerExclusions:job.excludedPaths})
 if(scope!==accountScope())throw Error('계정이 변경됐습니다.')
 latestFolderId=result.folderId
 batch.folderId=result.folderId
 const tag=row=>({...row,folder_id:result.folderId})
 batch.successful.push(...result.successful.map(tag))
 batch.uploadErrors.push(...result.uploadErrors.map(tag))
 for(const relative_path of fileListFromTree(job.tree,[]))if(isExcluded(relative_path,job.exclusions))batch.excluded.push(tag({relative_path,status:'excluded'}))
 const prior=(await loadFailureList(result.folderId)).failures.filter(f=>!job.files.includes(f.relative_path))
 await storeFailureList([...prior,...result.uploadErrors],result.folderId).catch(e=>warnings.push(e.message))
      knownLastFolderId=result.folderId;
      try { fs.writeFileSync(lastFolderFilename(),JSON.stringify({folderId:result.folderId}),{mode:0o600}); } catch { result.lastFolderWarning='마지막 폴더 정보를 저장하지 못했습니다.'; }
      let registry=[];try{registry=JSON.parse(fs.readFileSync(folderRegistryPath,'utf8'));if(!Array.isArray(registry))registry=[];}catch{}
      const account=String(auth.user.provider)+':'+String(auth.user.id);
      if(!registry.some(x=>x.account===account&&x.path===job.root&&x.apiOrigin===apiUrl))registry.push({account,path:job.root,apiOrigin:apiUrl,folderId:result.folderId});
      else registry=registry.map(x=>x.account===account&&x.path===job.root&&x.apiOrigin===apiUrl?{...x,folderId:result.folderId}:x);
      try { fs.writeFileSync(folderRegistryPath,JSON.stringify(registry),{mode:0o600}); } catch { result.registryWarning='폴더 목록을 로컬에 저장하지 못했습니다.'; }
      if (job.autoSyncOptIn) {
        try {
          const manager=await ensureAutoSync();
          if (!manager)throw Error('동기화 관리자를 시작할 수 없습니다.');
          await manager.enable({root:job.root,folderId:result.folderId,deviceId:result.deviceId,
            deviceName,exclusions:job.exclusions,
            successful:result.successful||[],failed:result.uploadErrors||[],deleteConsent:true});
          result.autoSyncEnabled=true;
        } catch(error) {result.autoSyncWarning='파일은 전송됐지만 자동 동기화 설정 저장에 실패했습니다: '+String(error.message||error).slice(0,170);}

      }
      for(const warning of [result.autoSyncWarning,result.registryWarning,result.lastFolderWarning])if(warning)warnings.push(warning)
 }catch(e){
 if(scope!==accountScope())throw e
 warnings.push(job.root+' · '+e.message)
 for(const relative_path of job.files)batch.uploadErrors.push({relative_path,folder_id:job.folderId||'local:'+job.root,status:'upload_failed',error:e.message,retryable:false})
 }finally{
 batch.sent+=job.files.length
 for(const id of pausedSyncIds)if(autoSync?.records.has(id))autoSync.startOne(id)
 }
 }
 pendingSelections.clear()
 uploadSession.error=warnings.join(' / ')||null
 publishUploadProgress({stage:'analysis',selected,sent:batch.sent,failed:batch.uploadErrors.length})
 return batch
 }finally{isUploading=false;uploadSession.running=false;uploadSession.finishedAt=Date.now()}
 });
  ipcMain.handle('koko:workspace-upload-state',async event=>{
    if(!checkWorkspaceSender(event))throw Error('허용되지 않은 요청입니다.');
    const saved=DEMO_MODE?{folderId:null,failures:[]}:await loadFailureList();
    return {...uploadSession,uploadErrors:saved.failures.map(r=>({...r,folder_id:saved.folderId})),failedFolderId:saved.folderId};
  });
  ipcMain.handle('koko:workspace-retry-all',async(event,folderId)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('로그인이 필요합니다.');
    if(isUploading)throw Error('현재 파일 업로드가 진행 중입니다.');
    requireUuid(folderId,'폴더 ID');
    const service=deviceService(publishUploadProgress);
    let response;
    try{response=await service.retryFailed(folderId);}catch(e){if(e.status===404)throw Error('서버에 전체 재시도 API가 없습니다. 최신 backend/docs/API.md를 확인하세요.');throw e;}
    let registry=[];try{registry=JSON.parse(fs.readFileSync(folderRegistryPath,'utf8'));}catch{}
    const account=String(auth.user.provider)+':'+String(auth.user.id);
    const entry=Array.isArray(registry)?registry.find(x=>x.account===account&&x.apiOrigin===apiUrl&&x.folderId===folderId):null;
    const failures=(await loadFailureList(folderId)).failures||[];
    const docs=await service.listDocuments(folderId);
    const map=new Map(docs.map(x=>[x.document_id||x.id,x.relative_path]));
    const candidates=new Map();
    const unresolved=[];
    for(const item of response.reupload_required){
      const rel=typeof item==='string'?(map.get(item)||item):item?.relative_path||map.get(item?.document_id);
      if(rel)candidates.set(rel,{relative_path:rel});
      else unresolved.push({relative_path:'(경로 확인 필요)',error:'재업로드 대상에 문서 경로 또는 ID가 없습니다. 최신 API 명세를 확인하세요.',stage:'register',retryable:false});
    }
    const serverReprocessing=new Set(response.reprocessing.map(x=>x?.document_id||x));
    const localCompletion=[];
    for(const error of failures){
      if(error.retryable===false)continue;
      if(['register','put','hash','validation'].includes(error.stage))candidates.set(error.relative_path,error);
      else if(['complete','analysis'].includes(error.stage)&&error.document_id&&!serverReprocessing.has(error.document_id))localCompletion.push(error);
    }
    const failed=[...unresolved],completed=[];
    for(const error of localCompletion){
      try{
        const result=await service.retryProcessing(error.document_id,error.version);
        if(!['uploaded','processing','ready'].includes(result?.status))throw Error('재분석 결과 실패: '+result?.status);
        completed.push({relative_path:error.relative_path,status:result.status});
      }catch(e){failed.push({...error,error:String(e.message||e).slice(0,180)});}
    }
    for(const [relative,entryFailure] of candidates){
      try{
        if(!entry)throw Error('등록된 로컬 폴더가 없어 원본을 찾을 수 없습니다.');
        const exclusions=await service.getFolder(folderId);
        
        const rel=cleanRelative(relative);
        if(isExcluded(rel,exclusions.excluded_paths||[]))continue;
        safeFilePath(entry.path,rel);
        const deviceId=await service.ensureDevice();
        const result=await service.uploadOne({root:entry.path,relative:rel,folderId,deviceId});
        completed.push({relative_path:rel,status:result.status});
      }catch(e){failed.push({relative_path:relative,error:String(e.message||e),stage:e.stage||entryFailure.stage||'register',document_id:e.document_id||null,version:e.version||null,status:e.statusValue||'upload_failed',retryable:e.status!==413&&e.status!==422});}
    }
    const completedNames=new Set(completed.map(x=>x.relative_path));
    const remain=failures.filter(x=>!completedNames.has(x.relative_path)&&!candidates.has(x.relative_path)&&!localCompletion.includes(x));
    await storeFailureList([...remain,...failed],folderId);
    return {reprocessing:response.reprocessing,reupload_required:response.reupload_required,completed,failed};
  });
  ipcMain.handle('koko:workspace-retry-local',async(event,input)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('로그인이 필요합니다.');
    const folderId=requireUuid(input?.folderId,'폴더 ID');
    const failures=(await loadFailureList(folderId)).failures||[];
    const target=failures.find(f=>f.relative_path===input?.relativePath);
    if(!target)throw Error('재시도할 로컬 실패 기록이 없습니다.');
    if(!target.retryable)throw Error('파일 또는 입력 오류가 해결되어야 재시도할 수 있습니다.');
    let registry=[];try{registry=JSON.parse(fs.readFileSync(folderRegistryPath,'utf8'));}catch{}
    const account=String(auth.user.provider)+':'+String(auth.user.id);
    const entry=Array.isArray(registry)?registry.find(x=>x.account===account&&x.apiOrigin===apiUrl&&x.folderId===folderId):null;
    if(!entry)throw Error('원본 폴더의 경로가 없어 다시 시도할 수 없습니다.');
    const service=deviceService();let result;
    if(['complete','analysis'].includes(target.stage)&&target.document_id&&Number.isInteger(target.version))result=await service.retryProcessing(target.document_id,target.version);
    else{const exclusions=await service.getFolder(folderId);if(isExcluded(target.relative_path,exclusions.excluded_paths||[]))throw Error('제외된 파일입니다.');result=await service.uploadOne({root:entry.path,relative:target.relative_path,folderId,deviceId:await service.ensureDevice()});}
    if(!['uploaded','processing','ready'].includes(result?.status))throw Error('서버가 재시도 실패 상태를 반환했습니다.');
    await storeFailureList(failures.filter(x=>x!==target),folderId);
    return {result};
  });
  ipcMain.handle('koko:workspace-status',async event=>{
 if(!checkWorkspaceSender(event))throw Error('허용되지 않은 요청입니다.')
 return allStatus()
 })
  ipcMain.handle('koko:workspace-sync-status', async event => {
    if (!checkWorkspaceSender(event)) throw Error('허용되지 않은 요청입니다.');
    if(DEMO_MODE)return {demoMode:true,folders:[]};
    const manager=await ensureAutoSync();return {demoMode:false,folders:manager?.status()||[]};
  });
  ipcMain.handle('koko:workspace-sync-rescan', async (event, folderId) => {
    if (!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('실제 로그인과 작업실이 필요합니다.');
    const manager=await ensureAutoSync();if(!manager?.records.has(folderId))throw Error('자동 동기화에 동의한 폴더를 선택해 주세요.');
    const record=manager.records.get(folderId);
    // The server issues a scan ID; the disk scan itself remains entirely in Electron.
    const request=await deviceService().requestRescan(folderId,record.deviceId);
    const result=await manager.rescan(folderId,{force:true});return {scanId:request.scan_id,result,folders:manager.status()};
  });
  ipcMain.handle('koko:workspace-sync-stop', async (event, folderId) => {
    if (!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('허용되지 않은 요청입니다.');
    const manager=await ensureAutoSync();if(!manager?.records.has(folderId))return {stopped:true};
    const confirm=await dialog.showMessageBox(workspaceWindow,{type:'question',buttons:['취소','자동 동기화 중지'],defaultId:0,cancelId:0,
      message:'이 폴더의 자동 업로드를 중지할까요?',detail:'로컬 파일 및 이미 업로드된 서버 원본은 삭제하지 않습니다.'});
    if(confirm.response!==1)return {cancelled:true};
    await manager.disable(folderId);return {stopped:true};
  });
  ipcMain.handle('koko:workspace-document-detail', async (event,documentId)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('실제 로그인이 필요합니다.');
    await auth.fetchUser();return deviceService().getDocument(documentId);
  });
  ipcMain.handle('koko:remove-record',async(event,kind,id)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('로그인이 필요합니다.');
    requireUuid(id,'ID');
    const scope=accountScope();
    await auth.fetchUser();
    if(scope!==accountScope())throw Error('계정이 변경되었습니다.');
    const service=deviceService();
    if(kind==='document'){
      if(uploadSession.running)throw Error('업로드 완료 후 다시 시도하세요.');
      await service.deleteDocument(id);
      const result:any=uploadSession.result;
      for(const key of ['successful','uploadErrors'])if(result?.[key])result[key]=result[key].filter(row=>(row.document_id||row.id)!==id);
    }else if(kind==='notice'){
      await service.json('DELETE','/api/v1/notifications/'+id);
      const index=petNoticeQueue.findIndex(n=>n.id===id);
      if(index>=0)petNoticeQueue.splice(index,1);
      if(activePetNotice===id){activePetNotice=null;petWindow?.webContents.send('koko:pet-notification-clear');pumpPetNotice();}
    }else throw Error('잘못된 삭제 대상');
  });
  ipcMain.handle('koko:workspace-retry-document', async (event, input)=>{
    if(!checkWorkspaceSender(event)||DEMO_MODE||!auth?.user)throw Error('실제 로그인이 필요합니다.');
    const documentId=input?.documentId,folderId=input?.folderId||latestFolderId||restoreLastFolderId();
    if(!/^[0-9a-f-]{36}$/i.test(String(documentId))||!/^[0-9a-f-]{36}$/i.test(String(folderId)))throw Error('문서 또는 폴더 ID 오류');
    await auth.fetchUser();
    const service=deviceService();
    const rows=await service.listDocuments(folderId);
    const row=rows.find(x=>(x.document_id||x.id)===documentId);
    if(!row)throw Error('해당 폴더의 문서를 찾지 못했습니다.');
    const status=statusFrom(row);
    if(!['upload_failed','processing_failed'].includes(status))throw Error('실패 상태의 문서만 다시 시도할 수 있습니다.');
    const detail=await service.getDocument(documentId);
    const latest=detail?.versions?.[0]||{};
    if(status==='processing_failed'){
      const version=detail.latest_version||latest.version||row.latest_version||row.version;
      if(!Number.isInteger(Number(version))||Number(version)<1)throw Error('서버가 문서 버전 정보를 반환하지 않아 재분석을 시작할 수 없습니다.');
      const retried=await service.retryProcessing(documentId,version);if(!['uploaded','processing','ready'].includes(retried?.status))throw Error('재분석 요청이 실패 상태를 반환했습니다: '+retried?.status);return {mode:'reprocess',result:retried};
    }
    const relative=String(row.relative_path||'');
    let registry=[];try{registry=JSON.parse(fs.readFileSync(folderRegistryPath,'utf8'));}catch{}
    const account=String(auth.user.provider)+':'+String(auth.user.id);
    const found=registry.find(x=>x.account===account&&x.apiOrigin===apiUrl&&x.folderId===folderId);
    if(!found)throw Error('해당 폴더의 로컬 경로를 찾을 수 없습니다. 폴더를 다시 등록해 주세요.');
    const info=await service.getFolder(folderId);
    const exclusions=Array.isArray(info.excluded_paths)?info.excluded_paths:[];
    
    const clean=cleanRelative(relative);
    if(isExcluded(clean,exclusions))throw Error('제외된 파일은 업로드할 수 없습니다.');
    const file=safeFilePath(found.path,clean);
    if(!file.stat.isFile())throw Error('로컬 파일이 존재하지 않습니다.');
    const confirm=await dialog.showMessageBox(workspaceWindow,{type:'question',buttons:['취소','다시 업로드'],defaultId:0,cancelId:0,
      title:'실패한 문서 재전송',message:'이 파일을 R2에 다시 업로드할까요?',detail:'서버가 제공한 업로드 URL로 원본이 재전송됩니다.'});
    if(confirm.response!==1)return {cancelled:true};
    const deviceId=await service.ensureDevice();
    const result=await service.uploadOne({root:found.path,relative:clean,folderId,deviceId});
    if(result.status==='upload_failed')throw Error('서버가 여전히 업로드 실패 상태를 반환했습니다.');
    return {mode:'reupload',result};
  });
  ipcMain.handle('koko:get-state', async () => { await bootPromise; return publicState(); });
  ipcMain.handle('koko:open-auth', () => { if (DEMO_MODE) return false; createAuthWindow(); return true; });
  ipcMain.handle('koko:close-auth', (event) => { if (checkSender(event)) authWindow?.close(); return true; });
  ipcMain.handle('koko:minimize-auth', (event) => { if (checkSender(event)) authWindow?.minimize(); return true; });
  ipcMain.handle('koko:set-api-base', async (event, input) => {
    if(app.isPackaged)throw Error('배포 버전에서는 변경할 수 없습니다.');
    if (DEMO_MODE) throw new Error('시연 모드에서 서버 설정을 변경할 수 없습니다.');
    if (!checkSender(event)) throw new Error('허용되지 않은 요청입니다.');
    const next = validateBaseUrl(input);
    if (auth.user || auth.pending) throw new Error('진행 중인 인증을 종료하고 서버를 변경해 주세요.');
    if (next !== apiUrl) {
      // Reset session when switching backends; never send tokens to a different backend.
      await auth.logout();
      apiUrl = next;
      fs.writeFileSync(configFile, JSON.stringify({ apiBaseUrl: apiUrl }, null, 2), { mode: 0o600 });
    }
    sendStatus(publicState());
    return publicState();
  });
  ipcMain.handle('koko:start-login', async (event, provider) => {
    if (DEMO_MODE) throw new Error('시연 모드는 실제 로그인에 연결되지 않습니다.');
    if (!checkSender(event)) throw new Error('허용되지 않은 요청입니다.');
    if (!apiUrl) throw new Error('백엔드 API 서버 주소를 먼저 설정해 주세요.');
    if (auth.user) throw new Error('이미 로그인되어 있습니다.');
    interactiveLoginPending = true;
    try { await auth.start(provider); }
    catch (error) { interactiveLoginPending = false; throw error; }
    return publicState();
  });
  ipcMain.handle('koko:cancel-login', (event) => {
    if (!checkSender(event)) return false;
    interactiveLoginPending = false;
    auth.cancel(); return true;
  });
  ipcMain.handle('koko:logout', async (event) => {
    if (!checkSender(event)&&!checkWorkspaceSender(event)) throw new Error('허용되지 않은 요청입니다.');
    interactiveLoginPending = false;
    stopAutoSync();stopNoticeWatch();uploadSession={running:false,progress:null,result:null,error:null,startedAt:null,finishedAt:null};recentlyDownloaded.clear();knownLastFolderId=null;latestFolderId=null;selectedScan=null;pendingSelections.clear();lastSnapshot=null;
    return auth.logout();
  });
  ipcMain.handle('koko:refresh-profile', async (event) => {
    if (!checkSender(event)) throw new Error('허용되지 않은 요청입니다.');
    await auth.getProfile(); return publicState();
  });
  ipcMain.on('koko:move-pet', (event, delta) => {
    if (event.sender !== petWindow?.webContents || !delta || !petWindow || petWindow.isDestroyed()) return;
    const [x, y] = petWindow.getPosition();
    const dx = Number.isFinite(delta.x) ? Math.max(-100, Math.min(100, delta.x)) : 0;
    const dy = Number.isFinite(delta.y) ? Math.max(-100, Math.min(100, delta.y)) : 0;
    petWindow.setPosition(Math.round(x + dx), Math.round(y + dy));
  });
  ipcMain.on('koko:pet-notice-dismiss',(event,id)=>{
    if(event.sender!==petWindow?.webContents)return;
    if(typeof id==='string')releasePetNotice(id);
  });
  ipcMain.handle('koko:pet-notice-open',async(event,id)=>{
    if(event.sender!==petWindow?.webContents||DEMO_MODE||!auth?.user)throw Error('알림 접근 권한이 없습니다.');
    requireUuid(id,'알림 ID');createWorkspaceWindow();
    const data=await deviceService().getNotification(id); // validate ownership before navigation
    pendingOpenNoticeId=data.notification_id;
    if(!workspaceWindow.webContents.isLoading()){workspaceWindow.webContents.send('koko:open-notification',pendingOpenNoticeId);pendingOpenNoticeId=null;}
    releasePetNotice(id);
    return true;
  });
  ipcMain.on('koko:pet-menu', (event) => { if (event.sender === petWindow?.webContents) showPetMenu(); });
}

const locked = app.requestSingleInstanceLock();
if (!locked) app.quit();
else {
  app.on('second-instance', () => { createPetWindow().show(); petWindow?.focus(); });
  app.whenReady().then(async () => {
    const userData = app.getPath('userData');
    selectedTheme = loadTheme(userData);
    nativeTheme.themeSource = selectedTheme;
    configFile = path.join(userData, 'koko-api-config.json');
    appSettingsFile = path.join(userData, 'koko-ui-settings.json');
    loadAppSettings();
    if(supportsLogin(app,process.platform))appSettings.startAtLogin=loginEnabled(app,process.platform);
    historyFile = path.join(userData, 'koko-onboarding-ui.json');
    folderRegistryPath = path.join(userData, 'koko-folders.json');
    try { hasAuthenticatedBefore = JSON.parse(fs.readFileSync(historyFile, 'utf8')).hasAuthenticatedBefore === true; }
    catch { hasAuthenticatedBefore = false; }
    if (!DEMO_MODE) loadConfig();
    const store = new SecureTokenStore({ storage: safeStorage, file: path.join(userData, 'koko-refresh-token.bin') });
    const api = new ApiClient({ getBaseUrl: () => apiUrl });
    auth = new AuthService({ api, store, getBaseUrl: () => apiUrl,
      openBrowser: (url) => {
        const uri = new URL(url);
        if (!['https:', 'http:'].includes(uri.protocol) || !url.startsWith(apiUrl + '/auth/')) throw new Error('브라우저 URL을 검증할 수 없습니다.');
        return shell.openExternal(url);
      },
      onUpdate: (state) => {
        if (state.phase === 'authenticated') { recordSuccessfulAuthentication(); void ensureAutoSync().catch(error=>console.error('[KOKO] 동기화 시작 실패:', error?.message)); void watchUploadNotices(); }
        if (!DEMO_MODE && !auth?.user) {stopAutoSync();stopNoticeWatch();}
        sendStatus(publicState());
        if (state.phase === 'authenticated' && petWindow && !petWindow.isDestroyed()) {
          petWindow.webContents.send('koko:pet-message', '로그인되었어요!');
        }
        if (shouldOpenAfterLogin({ phase: state.phase, interactive: interactiveLoginPending, session: auth })) {
          interactiveLoginPending = false;
          createWorkspaceWindow();
          if (authWindow && !authWindow.isDestroyed()) authWindow.close();
        } else if (['error', 'cancelled'].includes(state.phase)) {
          interactiveLoginPending = false;
        }
        // A revoked/expired session must not leave authenticated workspace data visible.
        if (!DEMO_MODE && !auth?.user && workspaceWindow && !workspaceWindow.isDestroyed()) workspaceWindow.close();
      }
    });
    // Demo must never restore tokens or initiate background requests to a configured server.
    bootPromise = DEMO_MODE ? Promise.resolve() : (apiUrl ? auth.restore() : (async () => { auth.emit('idle'); })());
    registerIpc();
    createPetWindow();
    createTray();
    await bootPromise;
  }).catch((error) => { console.error('[KOKO] 초기화 실패:', error?.message); });
  app.on('activate', () => { if (app.isReady()) createPetWindow().show(); });
  app.on('before-quit', () => { isAppQuitting=true;stopNoticeWatch();stopAutoSync();auth?.cancel(true); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin' && !tray) app.quit(); });
}

export {};
