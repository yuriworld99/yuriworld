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
async function check(browser,n,width){
  const page=await browser.newPage({viewport:{width,height:850},isMobile:width<600});
  page.setDefaultTimeout(15000);
  page.on('dialog',d=>d.accept());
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
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const wait=text=>page.getByText(text,{exact:true}).first().waitFor();
  const save=async(title,body)=>{
    await page.fill('[name=titulo]',title);
    await page.fill('[name=texto]',body);
    await page.check('#borrador input[type=checkbox]');
    await click('Guardar borrador');
    await page.waitForSelector('#borrador',{state:'hidden'});
  };
  try {
    await page.goto('http://127.0.0.1:3456/fanfiction.html');
    if(n===3){
      await wait('Acceso reservado a administradores.');
      assert(await page.locator('#editor').isHidden());
      const res=await page.evaluate(async()=>{
        const reads=await Promise.all(['fanfic_escritores','fanfic_historias','fanfic_capitulos']
          .map(async t=>(await supabaseClient.from(t).select('*')).data?.length));
        const denied=await supabaseClient.rpc('fanfic_operar',{p_accion:'crear',p_titulo:'GL',p_yuri:true});
        return [...reads,denied.error?.message];
      });
      assert.deepEqual(res,[0,0,0,'Acceso denegado']);
      console.log('RLS sin acceso',width);
      return;
    }
    await click('Nueva historia');
    await save('GL'+n,'Texto');
    if(n===2){
      assert.equal(await page.getByText('Otra1 · retirada').count(),0);
      assert.equal(await page.getByText('Yuri1 · publicada').count(),1);
    }
    await click('Editar historia');
    await save('Yuri'+n,'Editada');
    await click('Agregar capítulo');
    await save('Inicio','GL');
    await click('Enviar a revisión');
    await click('Aprobar primera historia');
    await wait('Yuri'+n+' · publicada');
    await click('Nueva historia');
    await save('Otra'+n,'GL');
    await page.locator('article').filter({hasText:'Otra'+n}).getByText('Agregar capítulo').click();
    await save('Primero','GL');
    await click('Publicar historia');
    const story=page.locator('article').filter({hasText:'Otra'+n});
    await story.getByText('Agregar capítulo').click();
    await save('Segundo','Texto');
    const sanction=page.locator('#lista p').filter({hasText:sessionData.user.id});
    await sanction.locator('button').click();
    await sanction.getByText('Revocar sanción').waitFor();
    await story.getByText(/2\. Segundo/).click();
    assert(await story.getByText('Publicar capítulo').isDisabled());
    await click('Editar capítulo');
    await save('Segundo','GL editado');
    await sanction.getByText('Revocar sanción').click();
    await sanction.getByText('Sancionar escritor').waitFor();
    await story.getByText(/2\. Segundo/).click();
    await click('Publicar capítulo');
    await wait('2. Segundo · publicado');
    await page.click('#btn-tema');
    await page.reload();
    await wait('2. Segundo · publicado');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.click('#btn-tema');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await story.getByText('Retirar historia').click();
    await wait('Otra'+n+' · retirada');
    offline=true;
    await click('Actualizar lista');
    await page.waitForFunction(()=>/fetch|network/i.test(document.querySelector('#aviso').textContent));
    offline=false;
    expired=true;
    await click('Actualizar lista');
    await wait('Sesión finalizada. Volvé a iniciar sesión y recargá la página.');
    assert(await page.locator('#editor').isHidden());
    await page.evaluate(()=>localStorage.clear());
    await page.reload();
    await wait('Iniciá sesión para continuar.');
    console.log(width,calls.join(','));
  } catch(e){
    console.error(await page.locator('body').innerText().then(x=>x.slice(0,450)));
    throw e;
  } finally {await page.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{await check(browser,1,1280);await check(browser,2,390);await check(browser,3,1280);await check(browser,3,390);}
 finally{await browser.close();}
})();
