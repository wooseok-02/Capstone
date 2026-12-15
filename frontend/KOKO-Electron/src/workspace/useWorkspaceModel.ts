import {createContext,useContext,useEffect,useMemo,useRef,useState,useCallback} from 'react';
import {useKokoTheme} from '../useKokoTheme';
import {mergeResults,overlaps,recommendations,DEMO_DOCUMENTS,DEMO_NOTICES,counts,isExcluded,nodePaths,rowVersion,statStatus,stringifyError} from './model';
import type {Page,TreeNode,ScanResponse,DocumentRow,UploadSession,Overview,Notice,NoticeDetail,SearchHit,SyncFolder,LocalAvailability} from './model';
import {NOTICE_PAGE_SIZE,noticeTotalPages} from '../../lib/notification-pagination.ts';

/** Electron Main stays the source of truth for active uploads and sync; this hook owns
 * ONLY renderer state. No imperative renderer element manipulation. */
export function useWorkspaceModel(){
  const api=window.koko;
  const [page,setPage]=useState<Page>('home');
  const [demo,setDemo]=useState(false);
  const [initializing,setInitializing]=useState(true);
  const [scans,setScans]=useState<ScanResponse[]>([])
  const scan=scans[0]
  const [scanning,setScanning]=useState(false)
  const [exclusions,setExclusions]=useState<Record<string,Set<string>>>({})
  const [expanded,setExpanded]=useState<Set<string>>(new Set())
  const [onlyExcluded,setOnlyExcluded]=useState(false);
  const [deviceName,setDeviceName]=useState('내 Windows PC');
  const [overview,setOverview]=useState<Overview|null>(null);
  const [overviewError,setOverviewError]=useState<string|null>(null);
  const [session,setSession]=useState<UploadSession>({running:false,progress:null,result:null,error:null});
  const [documents,setDocuments]=useState<DocumentRow[]>([]);
  const [statusError,setStatusError]=useState<string|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  const [syncFolders,setSyncFolders]=useState<SyncFolder[]>([]);
  const [syncError,setSyncError]=useState<string|null>(null);
  const [notices,setNotices]=useState<Notice[]>([]);
  const [noticeTotal,setNoticeTotal]=useState(0);
  const [unread,setUnread]=useState(0);
  const [noticeOffset,setNoticeOffset]=useState(0);
  const [noticeFilter,setNoticeFilter]=useState<'all'|'unread'>('all');
  const [noticeError,setNoticeError]=useState<string|null>(null);
  const [noticeLoading,setNoticeLoading]=useState(false);
  const [chosenNotice,setChosenNotice]=useState<string|null>(null);
  const [noticeDetail,setNoticeDetail]=useState<NoticeDetail|null>(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [sourceLocation,setSourceLocation]=useState<string|null>(null);
  const [sourceLocationNote,setSourceLocationNote]=useState<string|null>(null);
  const [searchTerm,setSearchTerm]=useState('');
  const [searchSubmitted,setSearchSubmitted]=useState('');
  const [searchResults,setSearchResults]=useState<SearchHit[]>([]);
  const [searchLoading,setSearchLoading]=useState(false);
  const [searchError,setSearchError]=useState<string|null>(null);
  const [localFiles,setLocalFiles]=useState<Record<string,LocalAvailability>>({});
  const [fileCheckBusy,setFileCheckBusy]=useState(false);
  const [resultFilter,setResultFilter]=useState<'all'|'ready'|'pending'|'failed'|'excluded'>('all');
  const [resultExpanded,setResultExpanded]=useState(true);
  const [documentDetail,setDocumentDetail]=useState<string|null>(null);
  const [toast,setToast]=useState('');
  const [focus,setFocusValue]=useState(false);
  const setFocus=useCallback((enabled:boolean)=>{
    setFocusValue(enabled);
    void api.setAppSettings({focusEnabled:enabled}).catch((e)=>{setFocusValue(!enabled);setToast('집중 모드 저장 실패: '+String(e));});
  },[api]);
  useEffect(()=>{
    let active=true;
    void api.getAppSettings().then(p=>{if(active)setFocusValue(p.focusEnabled);}).catch(()=>{});
    const off=api.onAppSettingsChanged(p=>{if(active)setFocusValue(p.focusEnabled);});
    return()=>{active=false;off?.();};
  },[api]);
  const {theme,toggleTheme}=useKokoTheme();
  const noticeEpoch=useRef(0),detailEpoch=useRef(0),searchEpoch=useRef(0),uploadEpoch=useRef(0),alive=useRef(true);
  const forcedNotice=useRef(false);
  const demoReadIds=useRef(new Set<string>());

  const inform=useCallback((message:string)=>setToast(message),[]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3900);return ()=>clearTimeout(t);},[toast]);
  const [folder,setFolder]=useState('');
  const hidden=useRef(new Set<string>());
  const demoNotices=()=>DEMO_NOTICES.map(n=>({...n,is_read:n.is_read||demoReadIds.current.has(n.notification_id)})).filter(n=>!hidden.current.has(n.notification_id));
  const navigate=useCallback((next:Page)=>setPage(next==='related'?'history':next),[]);
  const run=useCallback(async<T,>(label:string,fn:()=>Promise<T>):Promise<T|undefined>=>{
    setBusy(label);
    try{return await fn();}catch(e){inform(label+': '+stringifyError(e));return undefined;}finally{setBusy(null);}
  },[inform]);

  const refreshOverview=useCallback(async()=>{
    if(demo)return;
    try{const value=await api.workspaceOverview();if(!alive.current)return;setOverview(value);setOverviewError(value.documentError||null);}
    catch(e){if(alive.current)setOverviewError(stringifyError(e));}
  },[api,demo]);
  const statusSeq=useRef(0)
  const refreshStatus=useCallback(async()=>{
    if(demo)return
    const seq=++statusSeq.current
    try{const result=await api.workspaceStatus();if(!alive.current||seq!==statusSeq.current)return
      setOverview(result);setOverviewError(result.documentError||null);setDocuments(result.documents||[]);setStatusError(result.documentError||null)}
    catch(e){if(alive.current&&seq===statusSeq.current)setStatusError(stringifyError(e))}
  },[api,demo])
  const refreshUpload=useCallback(async()=>{
    const result=await api.uploadSession();if(alive.current)setSession(result);return result;
  },[api]);
  const refreshSync=useCallback(async()=>{
    if(demo){setSyncFolders([]);return;}
    try{const result=await api.syncStatus();if(alive.current){setSyncFolders(result.folders||[]);setSyncError(null);}}
    catch(e){if(alive.current)setSyncError(stringifyError(e));}
  },[api,demo]);

  const loadNotices=useCallback(async(offset=noticeOffset,filter=noticeFilter)=>{
    const seq=++noticeEpoch.current;
    const target=Math.max(0,Math.floor(offset/NOTICE_PAGE_SIZE)*NOTICE_PAGE_SIZE);
    setNoticeLoading(true);setNoticeError(null);
    if(demo){const allRows=demoNotices().map(n=>({...n,is_read:n.is_read||demoReadIds.current.has(n.notification_id)}));
      const demoRows=filter==='unread'?allRows.filter(n=>!n.is_read):allRows;
      const max=Math.max(0,Math.ceil(demoRows.length/NOTICE_PAGE_SIZE)-1)*NOTICE_PAGE_SIZE;
      const safeOffset=Math.min(target,max);
      setNotices(demoRows.slice(safeOffset,safeOffset+NOTICE_PAGE_SIZE));setNoticeTotal(demoNotices().length);
      setUnread(allRows.filter(n=>!n.is_read).length);setNoticeOffset(safeOffset);setNoticeLoading(false);return;}
    try{
      let result=await api.notifications({limit:NOTICE_PAGE_SIZE,offset:target,unreadOnly:filter==='unread'});
      if(seq!==noticeEpoch.current||!alive.current)return;
      const pages=noticeTotalPages(result.total_count,result.unread_count,filter);
      const safeOffset=pages?Math.min(target,(pages-1)*NOTICE_PAGE_SIZE):0;
      if(target!==safeOffset){result=await api.notifications({limit:NOTICE_PAGE_SIZE,offset:safeOffset,unreadOnly:filter==='unread'});}
      if(seq!==noticeEpoch.current||!alive.current)return;
      setNotices(result.notifications);setNoticeTotal(result.total_count);setUnread(result.unread_count);setNoticeOffset(safeOffset);
    }catch(e){if(seq===noticeEpoch.current){setNoticeError(stringifyError(e));}}
    finally{if(seq===noticeEpoch.current)setNoticeLoading(false);}
  },[api,demo,noticeOffset,noticeFilter]);
  const setNoticeView=useCallback((filter:'all'|'unread')=>{setNoticeFilter(filter);void loadNotices(0,filter);},[loadNotices]);
  const openNotice=useCallback(async(id:string)=>{
    const switching=chosenNotice!==id;
    setChosenNotice(id);setPage('detail');setDetailLoading(true);setSourceLocation(null);setSourceLocationNote(null);
    if(switching)setNoticeDetail(null);
    const seq=++detailEpoch.current;
    if(demo){const n=DEMO_NOTICES.find(n=>n.notification_id===id);
      if(n){setNoticeDetail({...n,source_document:{document_id:'',file_name:'요구사항 정의서.md',version:1},related_documents:[{document_id:'',file_name:'3차 기획 회의록.md',version:1,connection_reason:'두 문서에서 알림 전달 방식에 대한 요구사항이 일치합니다.',source_excerpt:'관련 기록 발견 시 알림을 제공한다.',related_excerpt:'코코 말풍선을 통해 관련 기록을 안내한다.'},{document_id:'',file_name:'사용자 설문 결과.txt',version:1,connection_reason:'사용자의 작업 방해를 최소화하는 요구사항과 연결됩니다.',source_excerpt:'사용자의 작업 방해를 최소화한다.',related_excerpt:'사용자는 조용한 알림 방식을 선호한다.'}]});setSourceLocation('D:\\캡스톤\\기획 (시연용)');}
      if(n&&!n.is_read&&!demoReadIds.current.has(id)){demoReadIds.current.add(id);setNoticeDetail(d=>d?{...d,is_read:true}:d);setUnread(value=>Math.max(0,value-1));setNotices(prev=>prev.map(item=>item.notification_id===id?{...item,is_read:true}:item));}
      setDetailLoading(false);return;
    }
    try{
      const detail=await api.notificationDetail(id);
      if(seq!==detailEpoch.current||!alive.current)return;
      setNoticeDetail(detail);
      void api.notificationSourceLocation({documentId:detail.source_document.document_id,version:detail.source_document.version,sourceDeviceId:detail.source_device_id})
        .then(result=>{if(seq===detailEpoch.current&&alive.current){setSourceLocation(result.path);setSourceLocationNote(result.reason||null);}})
        .catch(()=>{if(seq===detailEpoch.current)setSourceLocationNote('현재 기기에서 위치를 확인할 수 없습니다.');});
      if(!detail.is_read){
        try{
          const read=await api.notificationRead(id);
          if(seq===detailEpoch.current&&alive.current&&read){
            setNoticeDetail({...detail,is_read:true});
            setNotices(prev=>prev.map(n=>n.notification_id===id?{...n,is_read:true}:n));
            setUnread(n=>Math.max(0,n-1));
            if(noticeFilter==='unread')void loadNotices(noticeOffset,noticeFilter);
          }
        }catch(e){inform('읽음 처리 실패: '+stringifyError(e));}
      }
    }catch(e){if(seq===detailEpoch.current)inform('알림 상세 조회 실패: '+stringifyError(e));}
    finally{if(seq===detailEpoch.current)setDetailLoading(false);}
  },[api,demo,inform,chosenNotice,noticeFilter,noticeOffset,loadNotices]);
  const currentOpenNotice=useRef(openNotice);currentOpenNotice.current=openNotice;
  const currentLoadNotices=useRef(loadNotices);currentLoadNotices.current=loadNotices;
  const currentNoticeView=useRef({noticeOffset,noticeFilter});currentNoticeView.current={noticeOffset,noticeFilter};
  const markAllRead=useCallback(async()=>{
    if(demo){for(const n of notices)demoReadIds.current.add(n.notification_id);void loadNotices(noticeOffset,noticeFilter);return;}
    await run('읽음 처리',async()=>{
      for(const n of notices.filter(n=>!n.is_read))await api.notificationRead(n.notification_id);
      await loadNotices(noticeOffset,noticeFilter);
      inform('현재 페이지의 읽지 않은 알림을 처리했어요.');
    });
  },[api,demo,inform,loadNotices,noticeFilter,noticeOffset,notices,run]);

  const append=async(request:()=>Promise<ScanResponse[]|null>)=>{
 if(scanning||session.running)return
 setScanning(true)
 try{
 const result=await request()
 if(!result?.length)return
 const next=[...scans],warnings:string[]=[]
 for(const item of result){
 if(item.warning)warnings.push(item.warning)
 if(next.some(a=>overlaps(a,item))){void api.releaseSelection(item.token);warnings.push('이미 선택했거나 상하위 경로가 겹쳐요 · '+item.path);continue}
 next.push(item)
 }
 setScans(next);setOnlyExcluded(false);setPage('folders')
 if(warnings.length)inform(warnings.join(' / '))
 }catch(e){inform(stringifyError(e))}finally{setScanning(false)}
 }
 const chooseFolder=(files=false)=>append(()=>api.chooseWorkspaceFolder(files))
 const dropFolder=(files:File[])=>append(()=>api.dropWorkspaceFolder(api.resolveDroppedFolderPaths(files)))
 const remove=(token:string)=>{void api.releaseSelection(token);setScans(prev=>prev.filter(x=>x.token!==token))}
 const locked=(s:ScanResponse)=>new Set(s.excludedPaths||[])
 const excluded=(s:ScanResponse)=>new Set([...locked(s),...(exclusions[s.token]||[])])
 const toggleExcluded=(s:ScanResponse,relative:string)=>setExclusions(prev=>{
 const next=new Set(prev[s.token])
 if(next.has(relative))next.delete(relative);else next.add(relative)
 return {...prev,[s.token]:next}
 })
 const toggleExpanded=(k:string)=>setExpanded(prev=>{const n=new Set(prev);if(n.has(k))n.delete(k);else n.add(k);return n})
 const resetExclusions=()=>setExclusions({})
 const treeRows=useMemo(()=>scans.flatMap(item=>nodePaths(item.tree).map(row=>({...row,item}))),[scans])
 const filePaths=treeRows.filter(r=>r.node.kind==='file')
 const excludedCount=filePaths.filter(r=>isExcluded(r.relative,excluded(r.item))).length
 const beginUpload=async()=>{
 if(!scan||demo||session.running||scanning)return
 const seq=++uploadEpoch.current
 setBusy('파일 업로드');setPage('progress')
 try{
 const result=await api.workspaceUpload({items:scans.map(s=>({token:s.token,exclusions:[...excluded(s)]})),deviceName:deviceName.trim()||'내 Windows PC'})
 if(seq!==uploadEpoch.current)return
 if('cancelled' in result&&result.cancelled){setPage('folders');return}
 setScans([]);resetExclusions();setExpanded(new Set());setOnlyExcluded(false)
 setPage(p=>p==='progress'||p==='folders'?'result':p)
 await refreshUpload();await refreshStatus();await refreshSync()
 }catch(e){inform(stringifyError(e));await refreshUpload();setPage('folders')}
 finally{setBusy(null)}
 }
  const retryAll=async()=>run('실패 파일 전체 재시도',async()=>{
 const ids=new Set(derivedRows.filter(r=>r.retryable!==false&&['upload_failed','processing_failed'].includes(statStatus(r))).map(r=>r.folder_id))
 for(const id of ids)if(id)await api.retryAllFailed(id)
 await refreshUpload();await refreshStatus()
 })
  const retryOne=useCallback(async(row:DocumentRow)=>{
    if(demo){setDocuments(rows=>rows.map(r=>r.document_id===row.document_id?{...r,status:'ready'}:r));return;}
    const folderId=row.folder_id||session.result?.folderId||session.failedFolderId||overview?.folderId;
    if(!folderId)return inform('폴더 정보가 없습니다.');
    await run('파일 재시도',async()=>{
      if(row.document_id)await api.retryDocument({folderId,documentId:row.document_id});
      else await api.retryLocalFailed({folderId,relativePath:row.relative_path});
      await refreshUpload();await refreshStatus();inform('재시도를 요청했어요.');
    });
  },[demo,api,session,overview,inform,run,refreshUpload,refreshStatus]);

  const doSearch=useCallback(async(query=searchTerm)=>{
    const term=query.trim();setSearchTerm(query);setSearchSubmitted(term);const seq=++searchEpoch.current;
    setSearchError(null);setLocalFiles({});setSearchResults([]);
    if(!term){setSearchLoading(false);return;}
    setSearchLoading(true);
    if(demo){setSearchResults(documents.filter(d=>d.relative_path.toLowerCase().includes(term.toLowerCase())).map(d=>({document_id:'',file_name:d.file_name||'',relative_path:d.relative_path,version:1,snippet:'예시 문서 · 실제 검색 결과가 아닙니다.'})));setSearchLoading(false);return;}
    try{const data=await api.semanticSearch({query:term,topK:10});if(seq!==searchEpoch.current||!alive.current)return;setSearchResults(recommendations(data.results));}
    catch(e){if(seq===searchEpoch.current)setSearchError(/503|AI_NOT_CONFIGURED/.test(stringifyError(e))?'검색 서버가 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.':stringifyError(e));}
    finally{if(seq===searchEpoch.current)setSearchLoading(false);}
  },[api,demo,searchTerm,documents]);
  useEffect(()=>{
    // Async per-hit availability (path, version, SHA-256) stays inside Electron Main.
    if(demo||searchResults.length===0){setFileCheckBusy(false);return;}
    let cancelled=false;const seq=searchEpoch.current;setLocalFiles({});setFileCheckBusy(true);
    void (async()=>{
      const entries=await Promise.all(searchResults.map(async hit=>{
        const key=hit.document_id+'|'+hit.version;
        if(!hit.document_id||!Number.isInteger(hit.version))return [key,{available:false,reason:'문서 버전 없음'}] as const;
        try{return [key,await api.canOpenNotificationDocument({documentId:hit.document_id,version:hit.version})] as const;}
        catch(e){return [key,{available:false,reason:stringifyError(e)}] as const;}
      }));
      if(cancelled||seq!==searchEpoch.current)return;
      setLocalFiles(Object.fromEntries(entries));setFileCheckBusy(false);
    })();
    return()=>{cancelled=true;};
  },[api,demo,searchResults]);

  const download=useCallback(async(documentId:string,fileName:string,version:number)=>{
    await run('원본 다운로드',async()=>{const result=await api.downloadDocument({documentId,fileName,version});if(result.saved)inform('원본 다운로드 완료: '+(result.fileName||fileName));});
  },[api,inform,run]);
  const reveal=useCallback(async(documentId:string,version:number)=>{
    await run('파일 위치 열기',async()=>{const result=await api.revealNotificationDocument({documentId,version});if(!result.opened)inform(result.reason||'현재 PC에서 검증된 원본을 찾지 못했어요.');});
  },[api,inform,run]);
  const openLocal=useCallback(async(documentId:string,version:number)=>{
    await run('로컬 파일 열기',async()=>{const result=await api.openNotificationDocument({documentId,version});if(!result.opened)inform(result.reason||'검증된 로컬 파일이 없어요.');});
  },[api,inform,run]);
  const showDocument=useCallback(async(row:DocumentRow)=>{
    if(!row.document_id)return;
    setDocumentDetail('문서 상태를 불러오는 중...');
    try{const response=await api.documentDetail(row.document_id);
      const value=response&&typeof response==='object' ?response as Record<string,unknown>:{};
      const versions=Array.isArray(value.versions)?value.versions:[];
      const latest=versions[0]&&typeof versions[0]==='object'?versions[0] as Record<string,unknown>:{};
      setDocumentDetail(`파일: ${row.relative_path}\n상태: ${statStatus(row)}\n버전: ${String(value.latest_version||rowVersion(row)||'—')}\n오류: ${String(latest.error_code||row.error||'없음')}\n\nAI 분석 상태는 서버에서 확인한 값입니다.`);
    }catch(e){setDocumentDetail('문서 상세 조회 실패: '+stringifyError(e));}
  },[api]);
  const rescanSync=useCallback(async(folderId:string)=>{await run('동기화 재검사',async()=>{await api.syncRescan(folderId);await refreshSync();inform('재검사 요청을 완료했어요.');});},[api,run,refreshSync,inform]);
  const stopSync=useCallback(async(folderId:string)=>{await run('동기화 중지',async()=>{const result=await api.syncStop(folderId);if(result.stopped){await refreshSync();inform('해당 폴더의 동기화를 중지했어요.');}});},[api,run,refreshSync,inform]);

  useEffect(()=>{
    alive.current=true;
    let disposed=false;
    const offProgress=api.onDocumentProgress(progress=>setSession(prev=>({...prev,running:prev.running||progress.stage!=='analysis',progress})));
    const offSync=api.onSyncState(()=>{void api.syncStatus().then(result=>{if(!disposed)setSyncFolders(result.folders||[]);}).catch(()=>{});});
    const offOpen=api.onOpenNotification(id=>{forcedNotice.current=true;setNoticeFilter('all');void currentLoadNotices.current(0,'all');void currentOpenNotice.current(id);});
    const offNotices=api.onNotificationsChanged(()=>{const state=currentNoticeView.current;void currentLoadNotices.current(state.noticeOffset,state.noticeFilter);});
    void (async()=>{
      try{const mode=await api.getAppMode();if(disposed)return;setDemo(mode.demoMode);if(mode.notificationPreview&&!forcedNotice.current)setPage('history');
        const upload=await api.uploadSession();if(disposed)return;setSession(upload);
        if(!forcedNotice.current){if(upload.running)setPage('progress');
        else if(upload.result||upload.error)setPage('result');}
        if(!mode.demoMode){
          const [overviewResult,statusResult,syncResult,noticeResult]=await Promise.allSettled([
            api.workspaceOverview(),api.workspaceStatus(),api.syncStatus(),api.notifications({limit:NOTICE_PAGE_SIZE,offset:0,unreadOnly:false})]);
          if(disposed)return;
          if(overviewResult.status==='fulfilled'){setOverview(overviewResult.value);if(overviewResult.value.documents?.length)setDocuments(overviewResult.value.documents);}
          else setOverviewError(stringifyError(overviewResult.reason));
          if(statusResult.status==='fulfilled'){setDocuments(statusResult.value.documents||[]);setStatusError(statusResult.value.documentError||null)}else setStatusError(stringifyError(statusResult.reason));
          if(syncResult.status==='fulfilled')setSyncFolders(syncResult.value.folders||[]);
          if(noticeResult.status==='fulfilled'){setNotices(noticeResult.value.notifications);setNoticeTotal(noticeResult.value.total_count);setUnread(noticeResult.value.unread_count);}
          else setNoticeError(stringifyError(noticeResult.reason));
         }else{
          const folders=['강의자료','프로젝트','개인 기록'].map((name,i)=>({name,id:'demo'+i}));
          setOverview({folders});
          setDocuments(folders.flatMap((f,i)=>[
            ['운영체제 정리.txt','프로세스 스케줄링.pdf','스레드와 동기화.docx','운영체제 발표자료.pptx'],
            ['기획/요구사항.md','설계/화면 흐름.pdf','개발 일지.md','회의록.txt','테스트 결과.txt','배포 안내.pdf'],
            ['주간 회고.md','학습 노트.txt']
          ][i].map((path,j)=>({folder_id:f.id,document_id:f.id+'-'+j,relative_path:path,file_name:path.split('/').pop(),status:i===0&&j===3?'processing_failed':i===0&&j===2?'processing':'ready'}))));
          setNotices(DEMO_NOTICES.slice(0,NOTICE_PAGE_SIZE));setNoticeTotal(demoNotices().length);setUnread(DEMO_NOTICES.filter(n=>!n.is_read).length);}
      }catch(e){if(!disposed)inform('작업실 초기화 오류: '+stringifyError(e));}finally{if(!disposed)setInitializing(false);}
    })();
    return()=>{disposed=true;alive.current=false;offProgress?.();offSync?.();offOpen?.();offNotices?.();};
    // Main owns long-running upload; one-time subscriptions must not be recreated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  const derivedRows=useMemo(()=>mergeResults(documents,session),[documents,session])
  const shouldPoll=session.running||!!statusError||derivedRows.some(r=>['upload_pending','uploaded','processing','pending'].includes(statStatus(r)))
  useEffect(()=>{
    if(demo||initializing)return
    let cancelled=false,timer:ReturnType<typeof setTimeout>
    const schedule=()=>{if(!cancelled)timer=setTimeout(async()=>{
      await Promise.allSettled([refreshStatus(),refreshUpload()]);schedule()
    },shouldPoll?5000:60000)}
    schedule()
    return()=>{cancelled=true;clearTimeout(timer)}
  },[shouldPoll,demo,initializing,refreshStatus,refreshUpload])
  useEffect(()=>{if(!initializing&&!demo&&['manage','result'].includes(page))void refreshStatus()},[page,initializing,demo,refreshStatus])
  useEffect(()=>{
    if(demo||initializing)return;
    const poll=setInterval(()=>{
      // Avoid replacing a user-selected page of notices with background results.
      if(page==='home'||page==='related'||page==='history'||page==='detail')void loadNotices(noticeOffset,noticeFilter);
    },60_000);
    return()=>clearInterval(poll);
  },[demo,initializing,page,loadNotices,noticeOffset,noticeFilter]);

  const metrics=useMemo(()=>counts(derivedRows),[derivedRows]);

  async function removeRecords(kind:'notice'|'document',ids:string[]){
    const ok=new Set<string>();let error='';
    for(const id of new Set(ids)){
      try{if(!demo)await api.removeRecord(kind,id);ok.add(id)}
      catch(e){error=stringifyError(e);if(/401|405|로그인|계정/.test(error))break}
    }
    if(kind==='notice'){
      if(demo)ok.forEach(id=>hidden.current.add(id));
      setNotices(rows=>rows.filter(n=>!ok.has(n.notification_id)));
    }else{
      setDocuments(rows=>rows.filter(d=>!ok.has(d.document_id||d.id||'')));
      setSearchResults([]);setDocumentDetail(null);
      if(!demo)await Promise.allSettled([refreshStatus(),refreshUpload()]);
    }
    const v=currentNoticeView.current;
    await loadNotices(v.noticeOffset,v.noticeFilter);
    return {ok,error};
  }
  return {removeRecords,folder,setFolder,demoNotices,api,page,navigate,demo,initializing,scan,scans,remove,locked,excluded,scanning,exclusions,expanded,onlyExcluded,setOnlyExcluded,deviceName,setDeviceName,
    treeRows,filePaths,excludedCount,chooseFolder,dropFolder,toggleExcluded,toggleExpanded,resetExclusions,
    overview,overviewError,refreshOverview,session,refreshUpload,refreshStatus,documents,derivedRows,metrics,statusError,busy,beginUpload,retryAll,retryOne,resultFilter,setResultFilter,resultExpanded,setResultExpanded,showDocument,documentDetail,setDocumentDetail,
    syncFolders,syncError,refreshSync,rescanSync,stopSync,
    notices,noticeTotal,unread,noticeOffset,noticeFilter,noticeError,noticeLoading,loadNotices,setNoticeView,openNotice,markAllRead,chosenNotice,noticeDetail,detailLoading,sourceLocation,sourceLocationNote,
    searchTerm,setSearchTerm,searchSubmitted,searchResults,searchLoading,searchError,doSearch,localFiles,fileCheckBusy,
    download,reveal,openLocal,inform,toast,focus,setFocus,theme,toggleTheme};
}
export type WorkspaceModel=ReturnType<typeof useWorkspaceModel>;
export const WorkspaceContext=createContext<WorkspaceModel|null>(null);
export function useWorkspace():WorkspaceModel{const data=useContext(WorkspaceContext);if(!data)throw Error('Workspace context not initialized');return data;}
