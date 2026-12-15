export type AuthSnapshot = {
  phase?: string;
  apiConfigured?: boolean;
  apiBaseUrl?: string;
  loggedIn?: boolean;
  user?: {nickname?: string; provider?: string; id?: string | number; created_at?: string};
  hasAuthenticatedBefore?: boolean;
  message?: string;
};
export type PetNotice = {id: string;title?: string;description?: string};
export type Theme = 'light' | 'dark';
export type KokoAppSettings={
  popupEnabled:boolean; soundEnabled:boolean; soundVolume:number;
  focusEnabled:boolean; quietHoursEnabled:boolean; quietStart:string; quietEnd:string;
  startAtLogin:boolean; closeBehavior:'tray'|'quit'; petScale:number;
};
export type AppSettingsSnapshot=KokoAppSettings & {version:string;canStartAtLogin:boolean};

export interface KokoBridge {
  openEntry(): Promise<unknown>;
  petRenderReady(): void;
  movePet(x: number,y: number): void;
  showPetMenu(): void;
  onPetMessage(cb:(text:string)=>void): ()=>void;
  onPetNotification(cb:(item:PetNotice)=>void): ()=>void;
  onPetNotificationClear(cb:()=>void):()=>void;
  petNotificationOpen(id:string): Promise<unknown>;
  petNotificationDismiss(id:string): void;
  getTheme(): Promise<Theme>;
  setTheme(theme:Theme): Promise<Theme>;
  onThemeChanged(cb:(theme:Theme)=>void): ()=>void;
  getState(): Promise<AuthSnapshot>;
  getAppSettings():Promise<AppSettingsSnapshot>;
  setAppSettings(patch:Partial<KokoAppSettings>):Promise<AppSettingsSnapshot>;
  onAppSettingsChanged(cb:(settings:AppSettingsSnapshot)=>void):()=>void;
  onAuthState(cb:(state:AuthSnapshot)=>void): ()=>void;
  setApiBase(url:string): Promise<AuthSnapshot>;
  startLogin(provider:string): Promise<unknown>;
  cancelLogin(): Promise<unknown>;
  refreshProfile(): Promise<AuthSnapshot>;
  logout(): Promise<unknown>;
  canOpenNotificationDocument(input:{documentId:string;version:number}):Promise<{available:boolean;reason?:string|null}>;
  revealNotificationDocument(input:{documentId:string;version:number}):Promise<{opened:boolean;reason?:string|null}>;
  downloadDocument(input:{documentId:string;version?:number;fileName?:string}):Promise<import('./workspace/model').DownloadResult>;
  getAppMode():Promise<{demoMode:boolean;canUseBackend:boolean;notificationPreview?:boolean}>;
  releaseSelection(token:string):Promise<void>;
  chooseWorkspaceFolder(files?:boolean):Promise<import('./workspace/model').ScanResponse[]|null>;
  resolveDroppedFolderPaths(files:File[]):string[];
  dropWorkspaceFolder(paths:string[]):Promise<import('./workspace/model').ScanResponse[]>;
  uploadSession():Promise<import('./workspace/model').UploadSession>;
  workspaceUpload(input:{items:{token:string;exclusions:string[]}[];deviceName:string}):Promise<import('./workspace/model').UploadResult|{cancelled:true}>;
  workspaceStatus():Promise<import('./workspace/model').Overview & {documents:import('./workspace/model').DocumentRow[];configured:boolean;folderId?:string}>;
  workspaceOverview():Promise<import('./workspace/model').Overview>;
  workspaceConnection():Promise<unknown>;
  retryAllFailed(folderId:string):Promise<import('./workspace/model').RetryResult>;
  retryLocalFailed(input:{folderId:string;relativePath:string}):Promise<import('./workspace/model').RetryResult>;
  checkUpdate():Promise<string>;
  removeRecord(kind:'notice'|'document',id:string):Promise<void>;
  retryDocument(input:{folderId:string;documentId:string}):Promise<import('./workspace/model').RetryResult>;
  documentDetail(documentId:string):Promise<unknown>;
  notifications(input:{limit:number;offset:number;unreadOnly:boolean}):Promise<import('./workspace/model').NoticePage>;
  notificationDetail(notificationId:string):Promise<import('./workspace/model').NoticeDetail>;
  notificationRead(notificationId:string):Promise<unknown>;
  notificationSourceLocation(input:{documentId:string;version:number;sourceDeviceId?:string|null}):Promise<{path:string|null;reason?:string}>;
  canOpenRelatedDocument(input:{documentId:string;version:number;sourceDeviceId?:string|null}):Promise<{available:boolean;reason?:string|null}>;
  onNotificationsChanged(cb:()=>void):()=>void;
  semanticSearch(input:{query:string;topK:number}):Promise<import('./workspace/model').SearchResponse>;
  syncStatus():Promise<import('./workspace/model').SyncResponse>;
  syncRescan(folderId:string):Promise<unknown>;
  syncStop(folderId:string):Promise<{stopped?:boolean;cancelled?:boolean}>;
  openLocalDocument(relative:string):Promise<{error:string}>;
  onSyncState(cb:(status:unknown)=>void):()=>void;
  onDocumentProgress(cb:(event:import('./workspace/model').ProgressEvent)=>void):()=>void;
  onOpenNotification(cb:(id:string)=>void):()=>void;
  minimizeWorkspace():Promise<unknown>;
  toggleMaximizeWorkspace():Promise<boolean>;
  isWorkspaceMaximized():Promise<boolean>;
  onWorkspaceMaximizedChanged(callback:(maximized:boolean)=>void):()=>void;
  closeWorkspace():Promise<unknown>;
  openAuth():Promise<unknown>;
  openNotificationDocument(input:{documentId:string;version:number}):Promise<{opened:boolean;reason?:string|null}>;
  openWorkspace(): Promise<unknown>;
  minimizeAuth(): Promise<unknown>;
  closeAuth(): Promise<unknown>;
}
declare global {
  interface Window {
    koko: KokoBridge;
    kokoTheme?: {apply:(theme:Theme)=>Theme;setTheme:(theme:Theme)=>Promise<void>};
  }
}
