const {execFileSync}=require('node:child_process');
const path=require('node:path');
module.exports=async ({appOutDir})=>{
  const app=path.resolve(appOutDir,'KOKO.app');
  execFileSync('codesign',['--deep','--force','--sign','-',app],{stdio:'inherit'});
  execFileSync('codesign',['--verify','--deep','--strict',app],{stdio:'inherit'});
};
