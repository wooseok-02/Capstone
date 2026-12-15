const test=require('node:test'),assert=require('node:assert/strict');
const {changeLogin,loginEnabled}=require('../lib/login-start');
for(const os of ['win32','darwin']){
 test(os+' login registration and removal',()=>{
   let state={openAtLogin:false};
   const host={isPackaged:true,getLoginItemSettings:()=>state,setLoginItemSettings:v=>state=v};
   changeLogin(host,os,true);assert.equal(loginEnabled(host,os),true);
   changeLogin(host,os,false);assert.equal(loginEnabled(host,os),false);
   host.isPackaged=false;assert.throws(()=>changeLogin(host,os,true));
 });
}
test('Mac approval pending never reports enabled',()=>{
 const host={isPackaged:true,getLoginItemSettings:()=>({openAtLogin:true,status:'requires-approval'}),setLoginItemSettings:()=>{}};
 assert.equal(loginEnabled(host,'darwin'),false);
 assert.throws(()=>changeLogin(host,'darwin',true),/허용/);
});
