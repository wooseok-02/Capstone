import type {FolderSummary} from './model';

/** The list API provides each folder's registration time (not a file's mtime). */
export type FolderSort='name'|'latest'|'oldest';
export const CONNECTED_FOLDERS_PAGE_SIZE=5;

const koreanNameCollator=new Intl.Collator('ko',{sensitivity:'base',numeric:true});
function addedAt(folder:FolderSummary):number|null{
  if(typeof folder.created_at!=='string'||!folder.created_at.trim())return null;
  const value=Date.parse(folder.created_at);
  return Number.isFinite(value)?value:null;
}

export function filterAndSortFolders(folders:readonly FolderSummary[],term:string,sort:FolderSort):FolderSummary[]{
  const query=term.trim().normalize('NFC').toLocaleLowerCase('ko');
  const rows=folders.filter(folder=>!query||folder.name.normalize('NFC').toLocaleLowerCase('ko').includes(query));
  return rows.sort((a,b)=>{
    if(sort==='name')return koreanNameCollator.compare(a.name,b.name)||a.id.localeCompare(b.id);
    const aTime=addedAt(a),bTime=addedAt(b);
    // The server may omit a timestamp; never fabricate an insertion date.
    if(aTime===null||bTime===null){if(aTime===null&&bTime===null)return koreanNameCollator.compare(a.name,b.name);return aTime===null?1:-1;}
    const byDate=sort==='oldest'?aTime-bTime:bTime-aTime;
    return byDate||koreanNameCollator.compare(a.name,b.name);
  });
}

export function paginateFolders(folders:readonly FolderSummary[],requestedPage:number,pageSize=CONNECTED_FOLDERS_PAGE_SIZE){
  const safeSize=Number.isInteger(pageSize)&&pageSize>0?pageSize:CONNECTED_FOLDERS_PAGE_SIZE;
  const total=folders.length;
  const totalPages=Math.max(1,Math.ceil(total/safeSize));
  const page=Math.max(1,Math.min(totalPages,Number.isFinite(requestedPage)?Math.floor(requestedPage):1));
  const start=(page-1)*safeSize;
  return {page,total,totalPages,rows:folders.slice(start,start+safeSize),start};
}

/** Show a compact subset; previous/next buttons still permit reaching every page. */
export function folderPageNumbers(current:number,totalPages:number,visible=3):number[]{
  const size=Math.max(1,Math.min(totalPages,visible));
  const first=Math.min(Math.max(1,current-Math.floor(size/2)),Math.max(1,totalPages-size+1));
  return Array.from({length:size},(_,i)=>first+i);
}

/** Render Seoul dates from the server's folder created_at field. */
export function formatFolderAddedDate(createdAt:string|null|undefined):string{
  if(typeof createdAt!=='string'||!createdAt.trim())return '날짜 정보 없음';
  const date=new Date(createdAt);
  if(!Number.isFinite(date.getTime()))return '날짜 정보 없음';
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const get=(name:string)=>parts.find(part=>part.type===name)?.value;
  return `${get('year')}.${get('month')}.${get('day')}`;
}
