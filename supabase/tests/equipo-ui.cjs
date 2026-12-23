const {chromium}=require('playwright'),ctx=require('./navegador-local.cjs'),a=require('node:assert/strict')
module.exports=async q=>{
 await q(`reset role;create or replace function auth.uid() returns uuid stable language sql as $$
 select (current_setting('request.jwt.claims',true)::json->>'sub')::uuid$$;notify pgrst,'reload schema'`)
 const b=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']})
 try{
 const errs=[]
 for(const w of [360,390,430,1280]){
  const env=await ctx(b,1,w),p=env.page
  p.on('pageerror',e=>errs.push(e.message))
  await p.goto('http://127.0.0.1:3456/fanfiction.html#estudio?v=equipo')
  const ver=async t=>p.getByText(t,{exact:true}).first().waitFor({state:'attached'})
  const ir=async t=>p.getByRole('link',{name:t,exact:true}).first().click()
  await ver('Escribir en equipo')
  for(const mode of ['light','dark']){
   await p.evaluate(m=>document.documentElement.dataset.theme=m,mode)
   a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(w))
   await p.screenshot({path:'capturas-equipo/'+w+'-'+mode+'.png',fullPage:true})
  }
  await ir('Abrir equipo');await ver('Permisos del equipo')
  await ir('Capítulos');await ir('Luz');await ver('Guardar capítulo')
  a.match(await p.locator('.ff10-papel').innerText(),/Luz y Ana/)
  if(w===1280){
   await p.getByLabel('Confirmo contenido Yuri/GL').check()
   env.offline(true);await p.getByText('Guardar capítulo',{exact:true}).click()
   await p.getByText(/Sin conexión/).first().waitFor()
   env.offline(false);await p.getByText('Guardar capítulo',{exact:true}).click()
   await ver('Operación confirmada.')
   await ir('Comentarios privados');await ver('Una escena')
   await ir('Directorio');await ver('Nube <img onerror=alert(1)>')
   a.equal(await p.locator('.ff9 img').count(),0)
   const cd=await p.context().newCDPSession(p)
   for(let i=0;i<=200;i++){
    if(i%100===0){await cd.send('HeapProfiler.collectGarbage');console.log('ciclos',i,await cd.send('Runtime.getHeapUsage'))}
    if(i===200)break
    await ir(i%2?'Directorio':'Mis equipos');await ver(i%2?'Buscar perfiles':'Escribir en equipo')
   }
   env.expired(true);await ir('Mis equipos');await p.locator('.ff9').waitFor({state:'detached'})
  }
  await p.close()
 }
 for(const mode of ['logout','cambio']){
  const {page:p}=await ctx(b,2,390)
  await p.goto('http://127.0.0.1:3456/fanfiction.html#estudio?v=equipo')
  await p.getByRole('link',{name:'Abrir equipo'}).click()
  await p.getByRole('link',{name:'Capítulos',exact:true}).click()
  await p.getByRole('link',{name:'Luz',exact:true}).click()
  await p.locator('.ff10-papel .ql-editor').fill('Ficticia-sin-guardar')
  a.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('Ficticia-sin-guardar')),false)
  if(mode==='logout'){
   await p.route('**/auth/v1/logout*',r=>r.fulfill({status:204}))
   await p.evaluate(()=>supabaseClient.auth.signOut({scope:'local'}))
  }else{
   const next=await ctx(b,1,390)
   await p.route('**/auth/v1/user',r=>r.fulfill({json:next.sessionData.user}))
   await p.evaluate(s=>supabaseClient.auth.setSession(s),next.sessionData);await next.page.close()
  }
  await p.getByText(/Sesión finalizada/).waitFor()
  a.equal(await p.locator('.ff9').count(),0);await p.close()
 }
 a.deepEqual(errs,[]);console.log('UI OK')
 }finally{await b.close()}
}
