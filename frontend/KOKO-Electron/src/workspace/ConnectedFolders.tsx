import {useEffect,useMemo,useState} from 'react';
import type {ChangeEvent} from 'react';
import type {FolderSummary} from './model';
import {filterAndSortFolders,folderPageNumbers,formatFolderAddedDate,paginateFolders} from './connected-folders';
import type {FolderSort} from './connected-folders';

interface Props {folders:FolderSummary[];loading?:boolean;error?:string|null;selectedName?:string|null}

/** Fully React-driven sidebar: search, order and pagination never mutate server data. */
export function ConnectedFolders({folders,loading=false,error=null,selectedName=null}:Props){
  const [sort,setSort]=useState<FolderSort>('latest');
  const [search,setSearch]=useState('');
  const [folderPage,setFolderPage]=useState(1);
  const ordered=useMemo(()=>filterAndSortFolders(folders,search,sort),[folders,search,sort]);
  const pagination=useMemo(()=>paginateFolders(ordered,folderPage),[ordered,folderPage]);
  useEffect(()=>{if(folderPage>pagination.totalPages)setFolderPage(pagination.totalPages);},[folderPage,pagination.totalPages]);
  const changeSort=(e:ChangeEvent<HTMLSelectElement>)=>{setSort(e.target.value as FolderSort);setFolderPage(1);};
  const changeSearch=(e:ChangeEvent<HTMLInputElement>)=>{setSearch(e.target.value);setFolderPage(1);};
  const pageNumbers=folderPageNumbers(pagination.page,pagination.totalPages);
  return <section className="connected-folders-section" aria-label="연결한 폴더 목록">
    <div className="connected-folder-header">
      <h2 className="nav-head space-top">연결한 폴더</h2>
      <label className="connected-sort-label">
        <span className="sr-only">폴더 정렬 기준</span>
        <select aria-label="폴더 정렬 기준" value={sort} onChange={changeSort}>
          <option value="name">이름순</option>
          <option value="latest">최신순</option>
          <option value="oldest">과거순</option>
        </select>
      </label>
    </div>
    <div className="connected-folder-search">
      <span aria-hidden="true">⌕</span>
      <input type="search" aria-label="폴더 이름 검색" placeholder="폴더 검색" value={search} onChange={changeSearch}/>
    </div>
    {loading&&folders.length===0?<p className="connected-folder-message" role="status">연결된 폴더 확인 중…</p>:
      error&&folders.length===0?<p className="connected-folder-message" role="status">폴더 목록을 불러오지 못했어요.</p>:
      pagination.total===0?<p className="connected-folder-message" role="status">{search.trim()?'검색된 폴더가 없어요.':'연결된 폴더가 없어요.'}</p>:
      <>
        <div className="connected-folder-list" role="list" aria-label="등록된 폴더">
          {pagination.rows.map((folder,index)=><div role="listitem" className="connected-folder-row" key={folder.id||`${folder.name}-${index}`} title={folder.name}>
            <span aria-hidden="true" className="connected-folder-icon">▱</span>
            <div className="connected-folder-copy"><span className="connected-folder-name">{folder.name}</span>
              <time className="connected-folder-date" dateTime={folder.created_at||undefined} aria-label={`폴더 등록일 ${formatFolderAddedDate(folder.created_at)}`}>추가일 {formatFolderAddedDate(folder.created_at)}</time>
            </div>
          </div>)}
        </div>
        <div className="connected-folder-count">{pagination.start+1}–{pagination.start+pagination.rows.length} / {pagination.total}개</div>
        {pagination.totalPages>1&&<nav className="connected-folder-pages" aria-label="연결된 폴더 페이지 이동">
          <button type="button" aria-label="이전 페이지" disabled={pagination.page===1} onClick={()=>setFolderPage(p=>Math.max(1,p-1))}>‹</button>
          {pageNumbers.map(page=><button type="button" key={page} aria-label={`${page}페이지`} aria-current={page===pagination.page?'page':undefined} className={page===pagination.page?'active':''} onClick={()=>setFolderPage(page)}>{page}</button>)}
          <button type="button" aria-label="다음 페이지" disabled={pagination.page===pagination.totalPages} onClick={()=>setFolderPage(p=>Math.min(pagination.totalPages,p+1))}>›</button>
        </nav>}
      </>}
    {selectedName&&!folders.some(f=>f.name===selectedName)&&<p className="connected-folder-pending" title={selectedName}>선택 중: {selectedName} <small>(업로드 전)</small></p>}
  </section>;
}
