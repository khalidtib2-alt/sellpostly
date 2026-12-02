const os=require('node:os');
const lookup=os.userInfo;
os.userInfo=(...args)=>{try{return lookup(...args);}catch(error){
 if(error.info?.syscall!=='uv_os_get_passwd')throw error;
 return {uid:-1,gid:-1,username:process.env.USERNAME||'sandbox',homedir:os.homedir(),shell:null};
}};
require('node:module').syncBuiltinESMExports();
