/** Account-wide notifications, server pagination: not the upload watcher interval. */
export const NOTICE_PAGE_SIZE = 8;
export const NOTICE_PAGE_GROUP_SIZE = 5;
export function noticeTotalPages(total:number,unread:number,filter:'all'|'unread'):number{
  return Math.ceil(Math.max(0,filter==='unread'?unread:total)/NOTICE_PAGE_SIZE);
}
export function noticePageNumbers(page:number,totalPages:number):number[]{
  if(totalPages<1)return [];
  const start=Math.floor((Math.max(1,page)-1)/NOTICE_PAGE_GROUP_SIZE)*NOTICE_PAGE_GROUP_SIZE+1;
  return Array.from({length:Math.min(NOTICE_PAGE_GROUP_SIZE,totalPages-start+1)},(_,index)=>start+index);
}
export function noticePageOffset(page:number):number {return (Math.max(1,page)-1)*NOTICE_PAGE_SIZE;}
export function formatNoticeDate(value:string,short=false):string{
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return '날짜 정보 없음';
  if(short&&new Date().toDateString()===date.toDateString())return '오늘';
  return date.toLocaleString('ko-KR',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
}
