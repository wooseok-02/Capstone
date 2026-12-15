import { createHash } from 'node:crypto';
import { createWriteStream, promises as fs } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const repo = 'wooseok-02/Capstone';
const api = 'https://api.github.com/repos/' + repo + '/releases?per_page=100';
export const revision = 5;
function numbers(tag: string) {
  const match = /^v(\d+)\.(\d+)\.(\d+)(?:-r(\d+))?$/.exec(tag);
  return match ? match.slice(1).map(x=>Number(x||0)) : null;
}
function compare(a:number[],b:number[]){
  for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]-b[i];
  return 0;
}
export function chooseRelease(rows:any[], current:string, os:string, arch:string) {
  const floor=numbers(current);
  if(!floor || !(os==='win32'&&arch==='x64'||os==='darwin'&&['arm64','x64'].includes(arch)))
    throw Error('지원하지 않는 버전 또는 운영체제입니다.');
  let best=floor, result=null;
  for(const r of rows){
    const v=numbers(r.tag_name);
    if(!v||r.draft||compare(v,best)<=0)continue;
    const version=v.slice(0,3).join('.');
    const name=os==='win32'?'KOKO-Setup-'+version+'-x64.exe':'KOKO-'+version+'-universal.dmg';
    const url='https://github.com/'+repo+'/releases/download/'+r.tag_name+'/'+name;
    const file=r.assets?.find(x=>x.name===name&&x.browser_download_url===url);
    if(!file)continue;
    best=v;
    result={tag:r.tag_name,name,url,digest:file.digest,size:file.size,preview:!!r.prerelease};
  }
  return result;
}
export async function latest(version:string){
  const response=await fetch(api,{signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error('GitHub 조회 실패 ('+response.status+')');
  return chooseRelease(await response.json(),'v'+version+'-r'+revision,process.platform,process.arch);
}
export async function downloadRelease(file:Awaited<ReturnType<typeof latest>>,temp:string){
  if(!/^sha256:[a-f0-9]{64}$/.test(file.digest)||!Number.isSafeInteger(file.size)||file.size<1||file.size>1e9)
    throw Error('릴리즈 검증 정보가 없습니다.');
  const dir=await fs.mkdtemp(join(temp,'koko-update-'));
  const target=join(dir,file.name);
  try{
    const res=await fetch(file.url,{signal:AbortSignal.timeout(600000)});
    if(!res.ok||!res.body||!['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(new URL(res.url).hostname)||!res.url.startsWith('https://'))throw Error('설치 파일 다운로드 실패');
    const hash=createHash('sha256');
    let size=0;
    await pipeline(res.body as any,new Transform({transform(chunk,_,done){
      size+=chunk.length;
      if(size>file.size)return done(Error('파일 크기 오류'));
      hash.update(chunk);done(null,chunk);
    }}),createWriteStream(target,{flags:'wx',mode:0o600}));
    if(size!==file.size||'sha256:'+hash.digest('hex')!==file.digest)throw Error('설치 파일 무결성 확인 실패');
    return target;
  }catch(e){await fs.rm(dir,{recursive:true,force:true});throw e}
}
