// Solo lecturas anónimas, sin reutilizar sesiones.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try {
  const page=await browser.newPage();
  page.setDefaultTimeout(9000);
  page.on("requestfailed",r=>{if(r.url().includes("supabase.co/rest")) console.log(r.method(),r.failure().errorText)});
  await page.route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url());
    if(u.hostname==='cdn.jsdelivr.net' && u.pathname.startsWith('/npm/@supabase/supabase-js@2'))
      return route.fulfill({path:process.env.SDK_FILE,contentType:'application/javascript'});
    if(u.hostname==='ifgattjcckprijvpfypw.supabase.co' && ['GET','OPTIONS','HEAD'].includes(r.method())) return route.continue();
    if(u.origin!=='http://localhost:8080') return route.abort();
    const file='.'+u.pathname;
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()) return route.fulfill({status:404});
    return route.fulfill({path:file});
  });
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:850});
    await page.goto('http://localhost:8080/fanfiction.html');
    await page.getByText('Iniciá sesión para continuar.').waitFor();
    assert(await page.locator('#editor').isHidden());
    console.log('sin sesión',width);
  }
  for(const name of ['fanfic_escritores','fanfic_historias','fanfic_capitulos']){
    const result=await page.evaluate(async n=>{
      const {status,error}=await supabaseClient.from(n).select('*').limit(0).retry(false);
      return [status,error?.code];
    },name);
    console.log(name,result);
    assert.deepEqual(result,[401,"42501"]);
  }
  for(const file of ['iniciar-sesion','perfil','biblioteca','publicacion','foro','recomendacion','notificaciones','admin']){
    const errors=[];
    const record=e=>errors.push(e.name);
    page.on('pageerror',record);
    await page.goto('http://localhost:8080/'+file+'.html');
    await page.waitForTimeout(400);
    assert.equal(await page.locator('[data-fanfiction],script[src*="fanfiction-piloto"]').count(),0);
    console.log(file,new URL(page.url()).pathname,errors);
    page.off('pageerror',record);
  }
 } finally{await browser.close();}
})();
