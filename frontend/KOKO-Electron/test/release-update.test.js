const test=require('node:test'),assert=require('node:assert/strict');
const {chooseRelease,downloadRelease}=require('../lib/release-update');
const tag_name='v0.7.6';
const names=['KOKO-Setup-0.7.6-x64.exe','KOKO-0.7.6-universal.dmg','KOKO-0.7.6-x64.dmg'];
const release={tag_name,prerelease:true,assets:names.map(name=>({name,browser_download_url:'https://github.com/wooseok-02/Capstone/releases/download/v0.7.6/'+name}))};
for(const [i,os,arch] of [[0,'win32','x64'],[1,'darwin','arm64'],[1,'darwin','x64']]){
 test(os+arch+' selects correct installer',()=>assert.equal(chooseRelease([release],'v0.7.5-r2',os,arch).name,names[i]));
}
test('ignore older builds, drafts and unrelated URLs',()=>{
 for(const r of [{...release,draft:true},{...release,assets:[{name:names[0],browser_download_url:'https://example.org/'}]}])assert.equal(chooseRelease([r],'v0.7.5-r2','win32','x64'),null);
 assert.equal(chooseRelease([release],'v0.7.6-r2','win32','x64'),null);
});
test('no installation without digest',()=>assert.rejects(downloadRelease({},'.')));
test('hash mismatch rejected and matching payload retained',async t=>{
 const fs=require('node:fs/promises'),path=require('node:path');
 const root=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'koko-test-'));
 const original=global.fetch;
 t.after(async()=>{global.fetch=original;await fs.rm(root,{recursive:true,force:true})});
 global.fetch=async()=>({ok:true,url:'https://github.com/test',body:require('node:stream').Readable.from([Buffer.from('abc')])});
 const file={size:3,name:'test.bin',digest:'sha256:'+'0'.repeat(64)};
 await assert.rejects(downloadRelease(file,root),/무결성/);
 assert.equal((await fs.readdir(root)).length,0);
 file.digest='sha256:'+require('node:crypto').createHash('sha256').update('abc').digest('hex');
 assert.equal(await fs.readFile(await downloadRelease(file,root),'utf8'),'abc');
});
