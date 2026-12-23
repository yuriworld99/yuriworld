// Se invoca desde estudio-ui.cjs con el clúster efímero de estudio-local.sh.
module.exports=async function({sesion,url,h,otro,q,errores,assert}){
 const ctx=await sesion(1),p=ctx.page;
 const cdp=await p.context().newCDPSession(p);
 const pending=new Set(),logs=[];
 let solicitudes=0,max=0;
 p.on('console',m=>logs.push(m.text()));
 p.on('request',r=>{if(r.url().includes('/rest/v1/')){pending.add(r);solicitudes++;max=Math.max(max,pending.size)}});
 for(const evt of ['requestfinished','requestfailed'])p.on(evt,r=>pending.delete(r));
 await p.addInitScript(()=>{
  const timers=new Set();
  window.activos=()=>timers.size;
  for(const name of ['Timeout','Interval']){
   const set=window['set'+name],clear=window['clear'+name];
   window['set'+name]=(fn,ms,...args)=>{
    const id=set(typeof fn!=='function'||name==='Interval'?fn:function(...xs){timers.delete(id);return fn.apply(this,xs)},ms,...args);
    timers.add(id);return id;
   };
   window['clear'+name]=id=>{timers.delete(id);return clear(id)};
  }
 });
 const home='#estudio?v=resumen';
 await p.goto(url+home);
 const ready=()=>p.locator('.ff9 .e9-panel > [role=status]:empty').waitFor({state:'attached'});
 await ready();
 async function medir(i){
  await p.waitForLoadState('networkidle');
  await cdp.send('HeapProfiler.collectGarbage');
  const {nodes,jsEventListeners,documents}=await cdp.send('Memory.getDOMCounters');
  const {usedSize}=await cdp.send('Runtime.getHeapUsage');
  const out={i,usedSize,nodes,jsEventListeners,documents,dom:await p.locator('*').count(),timers:await p.evaluate(()=>window.activos()),solicitudes,max,pendientes:pending.size};
  console.log('E62/63',JSON.stringify(out));assert.equal(pending.size,0);return out;
 }
 async function ir(hash){
  const old=await p.locator('.ff9').elementHandle();
  await p.evaluate(h=>location.hash=h,hash);
  await old.waitForElementState('hidden');await old.dispose();await ready();
 }
 if(process.env.ESTUDIO_D==='export'){
  const fs=require('node:fs'),marca='PRIVADO_D9';
  await q("update fanfic_historias set titulo=$1 where id=$2",['../Eva\u202E.exe:<>',h]);
  await q("update fanfic_capitulos set contenido=$1 where historia_id=$2 and orden=21",['<svg onload=alert(1)>\n[link](javascript:alert(1))\n    <script>',h]);
  await q("insert into fanfic_apuntes(autor_id,historia_id,titulo,tipo,contenido) select autor_id,id,'Idea','nota',$1 from fanfic_historias where id=$2",[marca,h]);
  for(let i=1;i<=21;i++)await q("insert into fanfic_capitulos(historia_id,orden,titulo,contenido) values($1,$2,'Texto',$3)",[h,i+23,require('crypto').randomBytes(150000).toString('base64')]);
  await ir('#estudio?v=exportar&h='+h);
  const panel=p.locator('.ff9'),btn=panel.getByRole('button',{name:'Descargar',exact:true});
  await panel.getByLabel('Formato',{exact:true}).selectOption('md');
  assert.equal(await panel.getByRole("checkbox").count(),24);
  const start=Date.now(),downloads=[];
  p.on('download',d=>downloads.push(d));
  const [file]=await Promise.all([p.waitForEvent('download'),btn.click()]);
  const body=fs.readFileSync(await file.path(),'utf8');
  console.log('Exportación',Date.now()-start,Buffer.byteLength(body));
  assert.equal(file.suggestedFilename(),'YuriWorld-Evaexe.md');
  assert(body.length>4200000 && !/(?<!\\)<svg|(?<!\\)<script|\]\(javascript|PRIVADO_D9|Texto ajeno/.test(body));
  ctx.expired(true);
  await btn.click();await p.getByText(/Sesión finalizada/).first().waitFor();
  assert.equal(downloads.length,1);
  assert(!logs.join('').includes(marca));
  assert(!(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).includes(marca));
  assert.deepEqual(errores,[]);return p.close();
 }
 const rutas=['obras','estadisticas','calendario','plan','actividad','objetivos','capitulos','ajustes','exportar'];
 let base,fin;
 for(let i=-9;i<=200;i++){
  await ir('#estudio?v='+rutas[(i+9)%rutas.length]+'&h='+h);
  await ir(home);
  if(i%50===0){fin=await medir(i);if(!i)base=fin;}
 }
 assert.equal(fin.dom,base.dom);assert(fin.timers<=base.timers+2);
 assert(fin.usedSize-base.usedSize<5*1024*1024 && fin.nodes-base.nodes<200 && fin.jsEventListeners-base.jsEventListeners<30);
 for(let i=0;i<20;i++){
  let liberar,recibida;
  const espera=new Promise(r=>liberar=r),enVuelo=new Promise(r=>recibida=r);
  await p.route('**/rpc/fanfic_estudio_estadisticas',async route=>{
   recibida();await espera;await route.abort().catch(()=>{});
  },{times:1});
  await p.evaluate(()=>location.hash='#estudio?v=estadisticas');
  await enVuelo;await ir(home);liberar();
 }
 await medir(220);
 assert.equal(await p.locator('.ff9 h2').innerText(),'Resumen');
 assert.deepEqual(errores,[]);
 await p.close();
};
