// Ejecutar solo con un PostgREST local y una clave JWT efímera.
const {chromium}=require('playwright');
const fs=require('node:fs');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const secret=process.env.PGRST_JWT_SECRET;
assert(secret && process.env.PGRST_SERVER_HOST==='127.0.0.1');
function session(n,lifetime=3600){
  const sub='00000000-0000-0000-0000-00000000000'+n;
  const exp=Math.floor(Date.now()/1000)+lifetime;
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const msg=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub,exp,role:'authenticated'});
  const jwt=msg+'.'+crypto.createHmac('sha256',secret).update(msg).digest('base64url');
  return {access_token:jwt,refresh_token:'local',expires_at:exp,user:{id:sub}};
}
module.exports=async function entorno(browser,n,width){
  const page=await browser.newPage({viewport:{width,height:850},isMobile:width<600,hasTouch:width<600});
  page.setDefaultTimeout(4500);
  let aceptar=true; page.on('dialog',d=>aceptar?d.accept():d.dismiss());
  page.on('pageerror',e=>console.log('JS',e.name,e.message.slice(0,70)));
  const sessionData=session(n);
  await page.addInitScript(s=>{if(!sessionStorage.getItem('init')){
    localStorage.setItem('sb-localtest-auth-token',JSON.stringify(s));
    sessionStorage.setItem('init','1');
  }},sessionData);
  const calls=[];
  let offline=false,expired=false;
  await page.route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url());
    if(u.hostname==='cdn.jsdelivr.net') return route.fulfill({path:process.env.SDK_FILE,contentType:'application/javascript'});
    if(u.origin!=='http://127.0.0.1:3456') return route.abort();
    if(u.pathname.startsWith('/rest/v1/')){
      if(offline) return route.abort();
      if(u.pathname.endsWith('/fanfic_operar')) calls.push(r.postDataJSON().p_accion);
      const headers={...r.headers()};
      if(expired) headers.authorization='Bearer '+session(n,-120).access_token;
      return route.continue({headers,url:u.origin+u.pathname.slice(8)+u.search});
    }
    if(u.pathname==='/auth/v1/user') return route.fulfill({json:sessionData.user});
    const file='.'+u.pathname;
    if(file==='./js/supabase.js'){
      const body=fs.readFileSync(file,'utf8')
        .replace(/const SUPABASE_URL = .*;/,'const SUPABASE_URL = "http://127.0.0.1:3456";')
        .replace(/const SUPABASE_KEY = .*;/,'const SUPABASE_KEY = "local";')
        .replace('SUPABASE_KEY);','SUPABASE_KEY,{auth:{storageKey:"sb-localtest-auth-token"}});');
      return route.fulfill({body,contentType:'application/javascript'});
    }
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()) return route.fulfill({status:404});
    return route.fulfill({path:file});
  });
  return {page,calls,sessionData,aceptar:v=>aceptar=v,offline:v=>offline=v,expired:v=>expired=v};
};
