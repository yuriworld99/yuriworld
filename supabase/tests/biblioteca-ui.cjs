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
 await ir(b);await guardar(b,'★ Favorita');
 await click(a,'Marcar como no leído');await ver(a,'Enviar pendiente');await click(a,'Enviar pendiente');
 await esperar(async()=>await valor()===false);
 A.offline(true);await click(a,'Marcar como leído');await ver(a,'Revisar conexión');A.offline(false);
 await a.reload();await click(a,'Enviar pendiente');await esperar(async()=>await valor()===true);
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
   await a.screenshot({path:'capturas-biblioteca/'+width+'-'+tema+'.png'});
  }
 }
 await a.getByRole('textbox',{name:'Buscar por título'}).focus();await a.keyboard.press('Tab');
 assert(await a.getByLabel('Estado',{exact:true}).first().evaluate(e=>document.activeElement===e));
 A.offline(true);await click(a,'Buscar');await ver(a,'Reintentar');A.offline(false);await click(a,'Reintentar');await ver(a,'Página 1');
 assert.deepEqual(errores,[]);console.log('Paginación, teclado, recuperación y 8 capturas OK');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.end());
