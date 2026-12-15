'use strict';
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { KokoBridge } from './src/types';
// Electron may send the selected notice before React's first useEffect runs.
// Buffer only opaque notification IDs, never tokens, file paths or signed URLs.
const pendingNotificationIds = [];
const notificationSubscribers = new Set<(id: string) => void>();
ipcRenderer.on('koko:open-notification', (_event, id) => {
  if (typeof id !== 'string') return;
  if (notificationSubscribers.size === 0) { if (pendingNotificationIds.length < 10) pendingNotificationIds.push(id); }
  else for (const fn of notificationSubscribers) fn(id);
});
const bridge: KokoBridge = Object.freeze({
  openEntry: () => ipcRenderer.invoke('koko:open-entry'),
  petRenderReady: () => ipcRenderer.send('koko:pet-render-ready'),
  getAppMode: () => ipcRenderer.invoke('koko:get-app-mode'),
  getTheme: () => ipcRenderer.invoke('koko:theme-get'),
  setTheme: (theme) => ipcRenderer.invoke('koko:theme-set', theme),
  onThemeChanged: (callback) => { const handler = (_event, theme) => callback(theme); ipcRenderer.on('koko:theme-updated', handler); return () => ipcRenderer.removeListener('koko:theme-updated', handler); },
  openWorkspace: () => ipcRenderer.invoke('koko:open-workspace'),
  closeWorkspace: () => ipcRenderer.invoke('koko:close-workspace'),
  minimizeWorkspace: () => ipcRenderer.invoke('koko:minimize-workspace'),
  toggleMaximizeWorkspace: () => ipcRenderer.invoke('koko:toggle-maximize-workspace'),
  isWorkspaceMaximized: () => ipcRenderer.invoke('koko:is-workspace-maximized'),
  onWorkspaceMaximizedChanged: (callback) => {
    const handler = (_event, maximized) => { if (typeof maximized === 'boolean') callback(maximized); };
    ipcRenderer.on('koko:workspace-maximized-changed', handler);
    return () => ipcRenderer.removeListener('koko:workspace-maximized-changed', handler);
  },
  resolveDroppedFolderPaths: (files) => files.map(file => {try{return webUtils.getPathForFile(file)}catch{return ''}}),
  dropWorkspaceFolder: (paths) => ipcRenderer.invoke('koko:workspace-drop-folder', paths),
  uploadSession: () => ipcRenderer.invoke('koko:workspace-upload-state'),
  retryAllFailed: (folderId) => ipcRenderer.invoke('koko:workspace-retry-all',folderId),
  retryLocalFailed: (input) => ipcRenderer.invoke('koko:workspace-retry-local',input),
  releaseSelection: (token:string)=>ipcRenderer.invoke('koko:release-selection',token),
  chooseWorkspaceFolder: (files=false) => ipcRenderer.invoke('koko:choose-workspace-folder',files),
  workspaceConnection: () => ipcRenderer.invoke('koko:workspace-connection'),
  workspaceOverview: () => ipcRenderer.invoke('koko:workspace-overview'),
  openLocalDocument: (relative) => ipcRenderer.invoke('koko:workspace-open-local', relative),
  downloadDocument: (payload) => ipcRenderer.invoke('koko:workspace-download',payload),
  workspaceUpload: (payload) => ipcRenderer.invoke('koko:workspace-upload', payload),
  workspaceStatus: () => ipcRenderer.invoke('koko:workspace-status'),
  notifications: (options) => ipcRenderer.invoke('koko:workspace-notifications',options),
  notificationDetail: (notificationId) => ipcRenderer.invoke('koko:workspace-notification-detail',notificationId),
  notificationRead: (notificationId) => ipcRenderer.invoke('koko:workspace-notification-read',notificationId),
  notificationSourceLocation: (input) => ipcRenderer.invoke('koko:workspace-notification-source-location',input),
  canOpenRelatedDocument: (input) => ipcRenderer.invoke('koko:workspace-can-open-related-document',input),
  onNotificationsChanged: (callback) => {const handler=()=>callback();ipcRenderer.on('koko:notifications-changed',handler);return ()=>ipcRenderer.removeListener('koko:notifications-changed',handler);},
  semanticSearch: (options) => ipcRenderer.invoke('koko:workspace-semantic-search',options),
  revealNotificationDocument: (options) => ipcRenderer.invoke('koko:workspace-reveal-notification-document',options),
  canOpenNotificationDocument: (options) => ipcRenderer.invoke('koko:workspace-can-open-notification-document',options),
  openNotificationDocument: (options) => ipcRenderer.invoke('koko:workspace-open-notification-document',options),
  syncStatus: () => ipcRenderer.invoke('koko:workspace-sync-status'),
  syncRescan: (folderId) => ipcRenderer.invoke('koko:workspace-sync-rescan',folderId),
  syncStop: (folderId) => ipcRenderer.invoke('koko:workspace-sync-stop',folderId),
  documentDetail: (documentId) => ipcRenderer.invoke('koko:workspace-document-detail',documentId),
  checkUpdate:()=>ipcRenderer.invoke('koko:check-update'),
  removeRecord:(kind,id)=>ipcRenderer.invoke('koko:remove-record',kind,id),
  retryDocument: (input) => ipcRenderer.invoke('koko:workspace-retry-document',input),
  onSyncState: (callback) => {const h=(_event,state)=>callback(state);ipcRenderer.on('koko:sync-state',h);return ()=>ipcRenderer.removeListener('koko:sync-state',h);},
  onDocumentProgress: (callback) => {const handler = (_event,state) => callback(state);ipcRenderer.on('koko:document-progress',handler);return () => ipcRenderer.removeListener('koko:document-progress',handler);},
  getState: () => ipcRenderer.invoke('koko:get-state'),
  getAppSettings: () => ipcRenderer.invoke('koko:app-settings-get'),
  setAppSettings: (patch) => ipcRenderer.invoke('koko:app-settings-set',patch),
  onAppSettingsChanged: (callback) => {const handler=(_event,settings)=>callback(settings);ipcRenderer.on('koko:app-settings-updated',handler);return ()=>ipcRenderer.removeListener('koko:app-settings-updated',handler);},
  openAuth: () => ipcRenderer.invoke('koko:open-auth'),
  closeAuth: () => ipcRenderer.invoke('koko:close-auth'),
  minimizeAuth: () => ipcRenderer.invoke('koko:minimize-auth'),
  setApiBase: (url) => ipcRenderer.invoke('koko:set-api-base', url),
  startLogin: (provider) => ipcRenderer.invoke('koko:start-login', provider),
  cancelLogin: () => ipcRenderer.invoke('koko:cancel-login'),
  logout: () => ipcRenderer.invoke('koko:logout'),
  refreshProfile: () => ipcRenderer.invoke('koko:refresh-profile'),
  movePet: (x, y) => ipcRenderer.send('koko:move-pet', { x, y }),
  showPetMenu: () => ipcRenderer.send('koko:pet-menu'),
  onAuthState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('koko:auth-state', handler);
    return () => ipcRenderer.removeListener('koko:auth-state', handler);
  },
  petNotificationOpen: (id) => ipcRenderer.invoke('koko:pet-notice-open',id),
  petNotificationDismiss: (id) => ipcRenderer.send('koko:pet-notice-dismiss',id),
  onPetNotification: (callback) => {const listener=(_event,item)=>callback(item);ipcRenderer.on('koko:pet-notification',listener);return ()=>ipcRenderer.removeListener('koko:pet-notification',listener);},
  onPetNotificationClear: (callback) => {const handler=()=>callback();ipcRenderer.on('koko:pet-notification-clear',handler);return ()=>ipcRenderer.removeListener('koko:pet-notification-clear',handler);},
  onOpenNotification: (callback) => {
    notificationSubscribers.add(callback);
    for (const id of pendingNotificationIds.splice(0)) callback(id);
    return () => notificationSubscribers.delete(callback);
  },
  onPetMessage: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('koko:pet-message', listener);
    return () => ipcRenderer.removeListener('koko:pet-message', listener);
  }
});
contextBridge.exposeInMainWorld('koko', bridge);

export {};
