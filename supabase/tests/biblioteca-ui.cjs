const {setup,db,q,id}=require('./social.cjs');
const {chromium}=require('playwright'),entorno=require('./navegador-local.cjs');
const assert=require('node:assert/strict'),fs=require('fs');
const url='http://127.0.0.1:3456/fanfiction.html',h='00000000-0000-0000-0000-000000000011',c=h.slice(0,-2)+'21';
const ruta=url+'#leer/'+h+'/'+c;
const errores=[];
async function run(){
 await setup();
 await q(fs.readFileSync('supabase/migrations/20261218100000_fanfic_biblioteca.sql','utf8'));
 await q(`update fanfic_capitulos set contenido=repeat('Ana miró a Eva junto al tren. ',500) where id='${c}';
 create or replace function auth.uid() returns uuid stable language sql as $$
 select (current_setting('request.jwt.claims',true)::json->>'sub')::uuid$$;
 notify pgrst,'reload schema';commit`);
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 try{
 async function sesion(n=2,width=390){
  const ctx=await entorno(browser,n,width),a=ctx.page;
  a.setDefaultTimeout(6000);
  a.on('pageerror',e=>errores.push(e.message));
  a.on('response',async r=>{if(r.status()>=400&&r.url().includes('/rpc/'))console.log(r.url().split('/').pop(),(await r.text().catch(()=>'' )).slice(0,140))});
  return ctx;
 }
 const A=await sesion(),a=A.page,B=await sesion(),b=B.page;
 const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first();
 const click=(p,name)=>btn(p,name).click();
 const ver=(p,name)=>p.getByText(name,{exact:true}).filter({visible:true}).first().waitFor();
 const seccion=async(p,v)=>{
  await p.getByLabel('Sección',{exact:true}).selectOption(v);
  await p.waitForFunction(x=>document.querySelector('.ff8 select')?.value===x&&!document.querySelector('.ff8 [inert]'),v);
 };
 const listo=p=>ver(p,'Cambio guardado.');
 const guardar=async(p,name)=>{await click(p,name);await listo(p)};
 const ir=async p=>{await p.goto(url+'#biblioteca');await p.getByLabel('Sección',{exact:true}).waitFor()};
 const priv=async p=>{await ir(p);await seccion(p,'privacidad')};
 const cap=async p=>{await p.goto(ruta);await p.locator('.ff6-texto').waitFor();await p.waitForLoadState('networkidle')};
 const no=await sesion(3);
 await no.page.goto(url+'#biblioteca');await ver(no.page,'Acceso reservado a administradores.');
 await ir(a);await ver(a,'No hay resultados en esta sección.');
 await a.goto(url+'#catalogo?ficha='+h);
 const modal=a.locator('#vista');
 await modal.locator('summary').filter({hasText:'Mi biblioteca'}).click();
 await guardar(modal,'Guardar historia');
 await a.keyboard.press('Escape');
 await ir(a);await guardar(a,'☆ Favorita');await guardar(a,'Leer más tarde');
 for(const estado of ['en_curso','completada','pausada','abandonada','pendiente']){
  await a.locator('#catalogoFF').getByLabel('Mi lectura').selectOption(estado);await listo(a);
  assert.equal(await a.locator('#catalogoFF').getByLabel('Mi lectura').inputValue(),estado);
 }
 for(const v of ['favoritas','tarde','pendientes']){await seccion(a,v);await ver(a,'La última carta')}
 await a.getByRole('textbox',{name:'Buscar por título'}).fill('ultima');await click(a,'Buscar');
 await ver(a,'La última carta');
 await seccion(a,'colecciones');
 for(const t of ['Olas','Luna']){
  await ver(a,'Crear colección');await a.getByText('Crear colección',{exact:true}).click();
  await a.getByLabel('Nombre',{exact:true}).first().fill(t);await guardar(a,'Crear');
 }
 await click(a,'Mover');await guardar(a,'Intercambiar aquí');
 await a.getByText('Editar colección',{exact:true}).first().click();
 await a.locator('details[open]').getByLabel('Nombre').fill('Mar');await guardar(a,'Guardar colección');
 await seccion(a,'biblioteca');await a.locator('#catalogoFF').getByText('Añadir a colección').click();await guardar(a,'Mar');
 await seccion(a,'colecciones');await click(a,'Abrir colección');await ver(a,'La última carta');
 await guardar(a,'Quitar de la colección');
 await seccion(a,'colecciones');await guardar(a,'Eliminar colección');
 console.log('Acceso, ficha, estados, filtros y colecciones OK');
 await seccion(a,'privacidad');await ver(a,'Activar historial');await guardar(a,'Activar sincronización');
 await a.evaluate(([h,c])=>localStorage.setItem('yw.ff6.00000000-0000-0000-0000-000000000002.'+h,JSON.stringify({[c]:{pos:.4},ultimo:c})),[h,c]);
 await a.getByText('Importar progreso local',{exact:true}).click();await click(a,'Revisar marcas locales');
 await a.getByRole('button',{name:/Revisar capítulo/}).click();await guardar(a,'Importar marca');
 await guardar(a,'Activar historial');await cap(a);
 await priv(a);await seccion(a,'historial');await guardar(a,'Borrar visita');
 await seccion(a,'privacidad');await guardar(a,'Desactivar historial');
 await cap(a);await cap(b);
 const pos=p=>p.locator('.ff6-scroll').evaluate(e=>e.scrollTop/(e.scrollHeight-e.clientHeight));
 assert(Math.abs(await pos(b)-.4)<.02);
 const valor=async()=> (await q('select completado from fanfic_progreso')).rows[0]?.completado;
 const esperar=async fn=>{for(let i=0;i<60;i++){if(await fn())return;await a.waitForTimeout(50)}throw Error('No se confirmó en PostgreSQL')};
 await Promise.all([click(a,'Marcar como leído'),click(b,'Marcar como leído')]);
 await esperar(async()=>await valor()===true);
 await esperar(async()=>await btn(a,'Usar cuenta').isVisible()||await btn(b,'Usar cuenta').isVisible());
 const perdedor=await btn(a,'Usar cuenta').isVisible()?a:b;
 await click(perdedor,'Usar cuenta');
 await esperar(async()=>!(await btn(perdedor,'Usar cuenta').isVisible()));
 // La navegación debe esperar la escritura real del lector, incluso con PostgREST lento.
 const versionCuenta=async()=>Number((await q('select version from fanfic_preferencias_lectura where usuario_id=$1',[id(2)])).rows[0].version);
 const inicialMarca=await versionCuenta();
 let soltar,retenida=false,lecturaPrematura=false;
 const barrera=new Promise(resolve=>soltar=resolve);
 const cambios=[];
 const observar=req=>{
  if(req.url().endsWith('/rpc/fanfic_biblioteca_consultar')&&retenida)lecturaPrematura=true;
  if(req.url().endsWith('/rpc/fanfic_biblioteca_gestionar'))cambios.push(req.postDataJSON().p_version);
 };
 b.on('request',observar);
 await b.route('**/rpc/fanfic_progreso_gestionar',async r=>{
  retenida=true;
  await barrera;
  retenida=false;
  await r.fallback();
 },{times:1});
 try{
  // Un desplazamiento tardío vuelve al mismo punto. Solo cambia la versión global.
  await b.locator('.ff6-scroll').evaluate(e=>{
   e.scrollTop=(e.scrollHeight-e.clientHeight)*.65;
   e.dispatchEvent(new Event('scroll'));
   e.scrollTop=e.scrollHeight;
   e.dispatchEvent(new Event('scroll'));
  });
  await b.goto(url+'#biblioteca');
  await esperar(async()=>retenida);
  await ver(b,'Cargando biblioteca…');
  assert.equal(await btn(b,'★ Favorita').isVisible(),false);
 }finally{soltar()}
 await ver(b,'★ Favorita');
 assert.equal(lecturaPrematura,false);
 const trasSalida=await versionCuenta();
 assert.equal(trasSalida,inicialMarca+1);
 await guardar(b,'★ Favorita');
 await ver(b,'☆ Favorita');
 b.off('request',observar);
 assert.deepEqual(cambios,[trasSalida]);
 assert.equal(await versionCuenta(),trasSalida+1);
 assert.deepEqual((await q('select favorita from fanfic_biblioteca where usuario_id=$1 and historia_id=$2',[id(2),h])).rows,[{favorita:false}]);
 console.log('F3 OK: salida, panel y favorita',inicialMarca,trasSalida,trasSalida+1);
 await click(a,'Marcar como no leído');await ver(a,'Enviar pendiente');await click(a,'Enviar pendiente');
 await esperar(async()=>await valor()===false);
 A.offline(true);await click(a,'Marcar como leído');await ver(a,'Revisar conexión');A.offline(false);
 await a.reload();await click(a,'Enviar pendiente');await esperar(async()=>await valor()===true);
 // No conservar acciones de reenvío después de reiniciar desde Ajustes.
 const C=await sesion(),z=C.page;
 await cap(z);
 C.offline(true);await click(z,'Marcar como no leído');await ver(z,'Revisar conexión');C.offline(false);
 await z.reload();await ver(z,'Enviar pendiente');
 await click(z,'Ajustes');await click(z,'Reiniciar progreso de esta historia');
 const envioAntiguo=await btn(z,'Enviar pendiente').isVisible();
 console.log('Reenvío antiguo visible después del reinicio',envioAntiguo);
 assert.equal(await valor(),true);
 await priv(z);
 await z.evaluate(()=>Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('bloqueado','SecurityError')}}));
 await click(z,'Borrar solo progreso local');
 const falsoOK=await z.getByText('Progreso local eliminado.',{exact:true}).isVisible();
 console.log('Éxito incorrecto con almacenamiento bloqueado',falsoOK);
 assert.deepEqual([envioAntiguo,falsoOK],[false,false]);
 await ver(z,'No se pudo completar la limpieza local.');
 await z.reload();await cap(z);
 await z.evaluate(()=>{
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
   if(k.startsWith('yw.ff'))throw new DOMException('lleno','QuotaExceededError');
   return set.call(this,k,v);
  };
 });
 C.offline(true);await click(z,'Marcar como no leído');await ver(z,'Revisar conexión');C.offline(false);
 assert.match(await z.locator('.ff8-aviso').innerText(),/Solo en memoria/);
 await click(z,'Revisar conexión');await click(z,'Usar cuenta');
 assert.equal(await valor(),true);
 // Dos cambios de posición cercanos solo deben generar una escritura automática.
 let escrituras=0;
 z.on('request',r=>{if(r.url().endsWith('fanfic_progreso_gestionar')&&r.postDataJSON()?.p_accion==='guardar')escrituras++});
 for(const pos of [.3,.6,.8]){
  await z.locator('.ff6-scroll').evaluate((e,n)=>e.scrollTop=n*(e.scrollHeight-e.clientHeight),pos);
  await z.waitForTimeout(550);
 }
 assert.equal(escrituras,1);
 console.log('3 posiciones, escrituras automáticas',escrituras);
 await z.close();
 console.log('Reinicio, almacenamiento bloqueado y cuota agotada OK');
 await q("update fanfic_capitulos set updated_at=updated_at+interval '1 minute' where id=$1",[c]);
 await cap(b);await ver(b,'Empezar de nuevo');
 await priv(b);await guardar(b,'Vaciar progreso');
 await click(a,'Marcar como no leído');await ver(a,'Usar estado actual');
 assert.equal(await valor(),undefined);
 console.log('Importación, posición, historial, dos sesiones, cambios independientes, red y borrado concurrente OK');
 await q("update fanfic_capitulos set moderado=true where id=$1",[c]);
 await a.reload();await ver(a,'Este capítulo no está disponible.');
 await q("update fanfic_capitulos set moderado=false where id=$1",[c]);
 await guardar(b,'Vaciar historial');await guardar(b,'Desactivar sincronización');
 await seccion(b,'biblioteca');await guardar(b,'Retirar de biblioteca');
 assert.equal((await q('select * from fanfic_biblioteca')).rowCount,0);
 await q(`insert into fanfic_historias(id,autor_id,titulo,visibilidad,publicada_el,ficha)
 select lpad(i::text,32,'0')::uuid,'${id(1)}','Cartas del verano '||i,'publicada',now(),'{"derivada":true}' from generate_series(101,121)i;
 insert into fanfic_capitulos(historia_id,titulo,orden,contenido,estado)
 select id,'Capítulo',1,'Prueba','publicado' from fanfic_historias where id<>'${h}';
 insert into fanfic_biblioteca(usuario_id,historia_id,version)
 select '${id(2)}',id,1 from fanfic_historias;`);
 await ir(a);assert.equal(await a.locator('#catalogoFF .ff8-card').count(),20);
 await a.locator('#catalogoFF').getByText('Añadir a colección').first().click();
 await guardar(a,'Olas');
 await a.locator('#catalogoFF').getByText('Añadir a colección').nth(1).click();
 await guardar(a,'Olas');
 await seccion(a,'colecciones');await click(a,'Abrir colección');
 const primera=await a.locator('#catalogoFF h3').first().textContent();
 await click(a,'Mover');await guardar(a,'Intercambiar aquí');
 assert.notEqual(await a.locator('#catalogoFF h3').first().textContent(),primera);
 await a.reload();await ver(a,"Página 1");
 await click(a,'Siguiente');await ver(a,'Página 2');assert.equal(await a.locator('#catalogoFF .ff8-card').count(),2);
 await click(a,'Anterior');await ver(a,'Página 1');
 fs.mkdirSync('capturas-biblioteca',{recursive:true});
 for(const width of [360,390,430,1280]){
  await a.setViewportSize({width,height:850});
  for(const tema of ['light','dark']){
   await a.evaluate(t=>{document.documentElement.dataset.theme=t;window.scrollTo({top:0,behavior:"instant"})},tema);
   await a.waitForTimeout(250);
   assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const archivo=width+'-'+tema+'.png';
   const imagen=await a.screenshot({path:'capturas-biblioteca/'+archivo});
   assert.equal(imagen.readUInt32BE(16),width);assert.equal(imagen.readUInt32BE(20),850);
   console.log('SHA256 PNG',archivo,require('node:crypto').createHash('sha256').update(imagen).digest('hex'));
  }
 }
 await a.getByRole('textbox',{name:'Buscar por título'}).focus();await a.keyboard.press('Tab');
 assert(await a.getByLabel('Estado',{exact:true}).first().evaluate(e=>document.activeElement===e));
 A.offline(true);await click(a,'Buscar');await ver(a,'Reintentar');A.offline(false);await click(a,'Reintentar');await ver(a,'Página 1');
 // Prueba de cambio de identidad ficticia en el mismo almacenamiento y origen.
 const D=await sesion(1),w=D.page;
 await ir(w);await ver(w,'No hay resultados en esta sección.');
 await seccion(w,'colecciones');
 await w.getByText('Crear colección',{exact:true}).click();
 const literal="<b>Prueba</b> ' &";
 await w.getByLabel('Nombre',{exact:true}).first().fill(literal);
 await guardar(w,'Crear');await ver(w,literal);
 assert.equal(await w.locator('.ff8 h3 b').count(),0);
 await w.evaluate(session=>{
  localStorage.setItem('yw.ff6.'+session.user.id+'.preferencias','{"letra":24}');
  localStorage.setItem('sb-localtest-auth-token',JSON.stringify(session));
 },A.sessionData);
 await w.reload();await seccion(w,'colecciones');await ver(w,'Olas');
 assert.equal(await w.getByText(literal).count(),0);
 await w.evaluate(h=>{
  localStorage.setItem('yw.ff6.00000000-0000-0000-0000-000000000001.'+h,'{}');
  localStorage.setItem('yw.ff6.00000000-0000-0000-0000-000000000002.'+h,'{}');
 },h);
 await seccion(w,'privacidad');await click(w,'Borrar solo progreso local');await ver(w,'Progreso local eliminado.');
 assert.deepEqual(await w.evaluate(h=>[localStorage.getItem('yw.ff6.00000000-0000-0000-0000-000000000001.'+h),
 localStorage.getItem('yw.ff6.00000000-0000-0000-0000-000000000002.'+h),
 localStorage.getItem('yw.ff6.00000000-0000-0000-0000-000000000002.preferencias')],h),['{}',null,'{"letra":24}']);
 console.log('Texto literal y cambio de cuenta con limpieza selectiva OK');
 // Ciclos de montaje y desmontaje. No confundir heap JS tras GC con RSS del navegador.
 const L=await sesion(),l=L.page;
 await ir(l);
 const cdp=await l.context().newCDPSession(l);
 async function muestra(){
  await cdp.send('HeapProfiler.collectGarbage');
  const {usedSize}=await cdp.send('Runtime.getHeapUsage');
  const {nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
  console.log('Heap JS',usedSize,'nodos',nodes,'listeners',jsEventListeners);
  return {usedSize,nodes,jsEventListeners};
 }
 const ciclos=Number(process.env.FF8_CICLOS||20);
 let inicial;
 for(let i=1;i<=ciclos;i++){
  await l.goto(ruta);await l.locator('.ff6-texto').waitFor();
  await l.goto(url+'#biblioteca');await l.locator('#lector').waitFor({state:'hidden'});await l.getByLabel('Sección',{exact:true}).waitFor();
  if(i===5)inicial=await muestra();
  if(i%50===0)await muestra();
 }
 const final=await muestra();
 assert(final.nodes<inicial.nodes+3000&&final.jsEventListeners<inicial.jsEventListeners+500);
 assert(final.usedSize<inicial.usedSize+12*1024*1024);
 console.log('Ciclos lector/biblioteca OK',ciclos);
 // Entregar una respuesta de lectura ya procesada en PostgREST solo después de cerrar sesión.
 let liberar,recibida;
 const espera=new Promise(r=>liberar=r),enVuelo=new Promise(r=>recibida=r);
 await l.route('**/auth/v1/logout*',r=>r.fulfill({status:204}));
 await l.route('**/rpc/fanfic_biblioteca_consultar',async route=>{
  const req=route.request();
  const res=await route.fetch({url:req.url().replace('/rest/v1/','/')});
  recibida();await espera;await route.fulfill({response:res});
 },{times:1});
 await click(l,'Buscar');
 await Promise.race([enVuelo,l.waitForTimeout(4000).then(()=>{throw Error('Sin solicitud')})]);
 await l.evaluate(()=>supabaseClient.auth.signOut({scope:'local'}));
 await ver(l,'Sesión finalizada. Volvé a iniciar sesión y recargá la página.');
 liberar();await l.waitForLoadState('networkidle');
 assert.equal(await l.locator('#catalogoFF .ff8-card').count(),0);
 assert(await l.locator('#rutasFF').isHidden());
 await l.close();console.log('Cierre con consulta pendiente OK');
 // Dejar un guardado agrupado pendiente y avanzar más de un minuto tras salir.
 const T=await sesion(),t=T.page;
 await priv(t);await guardar(t,'Activar sincronización');
 await t.clock.install();await cap(t);
 await t.route('**/auth/v1/logout*',r=>r.fulfill({status:204}));
 let enviados=0;
 t.on('request',r=>{if(r.url().endsWith('fanfic_progreso_gestionar'))enviados++});
 for(const fraccion of [.2,.5]){
  await t.locator('.ff6-scroll').evaluate((e,x)=>e.scrollTop=x*(e.scrollHeight-e.clientHeight),fraccion);
  await t.waitForTimeout(650);
 }
 assert.equal(enviados,1);
 assert(await t.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('yw.ff8.'))));
 await t.evaluate(()=>supabaseClient.auth.signOut({scope:'local'}));
 await ver(t,'Sesión finalizada. Volvé a iniciar sesión y recargá la página.');
 await t.clock.fastForward(65000);
 assert.equal(enviados,1);
 await t.close();console.log('Sin envíos tras cerrar sesión y avanzar 65 s OK');
 assert.deepEqual(errores,[]);console.log('Paginación, teclado, recuperación y 8 capturas OK');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.end());
