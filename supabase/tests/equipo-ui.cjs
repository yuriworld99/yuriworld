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
  if(w===1280)await p.addInitScript(()=>{
   const create=window.setInterval,clear=window.clearInterval,active=new Set()
   window.setInterval=(...args)=>{const h=create(...args);active.add(h);return h}
   window.clearInterval=h=>{active.delete(h);clear(h)}
   window.countIntervals=()=>active.size
  })
  await p.goto('http://127.0.0.1:3456/fanfiction.html#estudio?v=equipo')
  const ver=async t=>p.getByText(t,{exact:true}).first().waitFor({state:'attached'})
  const ir=async t=>p.getByRole('link',{name:t,exact:true}).first().click()
  await ver('Escribir en equipo')
  if(w===390){
   await ir('Mi perfil literario');await p.getByLabel('Alias',{exact:true}).fill('Autora local');await p.getByText('Guardar perfil',{exact:true}).click();await ver('Operación confirmada.');await ir('Mis equipos');await ver('Escribir en equipo')
  }
  for(const mode of ['light','dark']){
   await p.evaluate(m=>document.documentElement.dataset.theme=m,mode)
   a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(w))
   await p.screenshot({path:'capturas-equipo/'+w+'-'+mode+'.png',fullPage:true})
  }
  if(w===1280){
   await p.getByRole('link',{name:'Abrir equipo'}).first().focus()
   await p.keyboard.press('Enter')
   await p.locator('.ff9 h2:focus').waitFor()
   a.equal(await p.locator('.ff9 button:not([aria-label]):empty').count(),0)
  }else await ir('Abrir equipo');
  await ver('Permisos del equipo')
  await ir('Capítulos');await ir('Luz');await ver('Guardar capítulo')
  a.match(await p.locator('.ff10-papel').innerText(),/Luz y Ana/)
  if(w===1280){
   await p.getByLabel('Confirmo contenido Yuri/GL').check()
   env.offline(true);await p.getByText('Guardar capítulo',{exact:true}).click()
   await p.getByText(/Sin conexión/).first().waitFor()
   env.offline(false);await p.getByText('Guardar capítulo',{exact:true}).click()
   await ver('Operación confirmada.')
   await ir('Versiones compartidas');await p.locator('.ff9 details').first().waitFor();await ir('Capítulos');await ir('Luz')
   await ir('Propuestas')
   await p.getByLabel(/Fragmento de la versión/).first().selectOption('0')
   await p.getByLabel('Texto sugerido').fill('Nueva versión')
   await p.getByRole('button',{name:'Enviar',exact:true}).click()
   await ver('Reemplazo propuesto')
   await p.getByRole('button',{name:'Aceptar cambio Yuri/GL'}).first().click()
   await ver('Operación confirmada.')
   await ir('Tareas y calendario');await ver('Agenda compartida')
   await ir('Capítulos');await ir('Luz');await ver('Guardar capítulo')
   a.match(await p.locator('.ff10-papel').innerText(),/Nueva versión/)
   await ir('Comentarios privados');await ver('Una escena')
   await ir('Directorio');await ver('Nube <img onerror=alert(1)>')
   a.equal(await p.locator('.ff9 img').count(),0)
   let requests=0;p.on('request',r=>{if(r.url().includes('/rpc/fanfic_'))requests++})
   const cd=await p.context().newCDPSession(p)
   const timers=await p.evaluate(()=>countIntervals()),heap=[]
   for(let i=0;i<=200;i++){
    if(i%100===0){await cd.send('HeapProfiler.collectGarbage');const snap=await cd.send('Runtime.getHeapUsage');heap.push(snap.usedSize);console.log('ciclos',i,snap)}
    if(i===200)break
    await ir(i%2?'Directorio':'Mis equipos');await ver(i%2?'Nube <img onerror=alert(1)>':'Escribir en equipo')
   }
   a.equal(requests,200)
   a.ok(heap[2]-heap[1]<2*1024*1024)
   a.equal(await p.evaluate(()=>countIntervals()),timers)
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
  if(mode==='logout')await p.locator('.ff10-papel').first().waitFor()
  if(mode==='logout'){
   let release,notify
   const stop=new Promise(resolve=>release=resolve),arrived=new Promise(resolve=>notify=resolve)
   await p.route('**/rpc/fanfic_equipo_consultar',async r=>{
    const response=await r.fetch({url:r.request().url().replace('/rest/v1/','/')})
    notify();await stop;await r.fulfill({response}).catch(()=>{})
   },{times:1})
   await p.getByRole('link',{name:'Mis equipos',exact:true}).click()
   await arrived
   await p.route('**/auth/v1/logout*',r=>r.fulfill({status:204}))
   await p.evaluate(()=>supabaseClient.auth.signOut({scope:'local'}))
   release()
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
