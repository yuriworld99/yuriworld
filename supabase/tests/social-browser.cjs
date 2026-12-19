const {setup,db,q,login,rpc,id}=require('./social.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
(async()=>{
 await setup();
 const uuid=i=>id(i).replace(/(.{8})(....)(....)(....)(.*)/, '$1-$2-$3-$4-$5'),h=uuid(11),c=uuid(21),dir=process.env.CAPTURAS||'capturas-social';
 fs.mkdirSync(dir,{recursive:true});
 await q("update fanfic_capitulos set contenido=repeat('Ana miró a Eva. La estación estaba vacía. ',300)");
 await login(1);await rpc('comentar',h,c,null,'Gracias por acompañar a Ana y Eva en este viaje.');
 await login(2);
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 try{
 const page=await browser.newPage();
 page.setDefaultTimeout(4500);
 const errors=[],calls=[];
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 page.on('dialog',d=>d.accept());
 await page.exposeFunction('consultaLocal',async(k,a={})=>{
  calls.push(k);
  if(k==='fanfic_biblioteca_consultar')return {items:[{}],sincronizar:false,historial:false};
  if(k==='es_administrador')return true;
  if(k==='fanfic_social')return rpc(a.accion,a.h,a.c,a.objeto,a.valor,a.numero,a.revision,a.pagina);
  if(k==='fanfic_catalogo')return (await q('select fanfic_catalogo($1) r',[a.p])).rows[0].r;
  if(k==='fanfic_lector')return (await q('select fanfic_lector($1,$2,$3,$4) r',[a.p_historia,a.p_capitulo,a.p_pagina,a.p_ultimo])).rows[0].r;
  throw Error(k);
 });
 await page.route('**/*',route=>{
  const u=new URL(route.request().url()),path=u.pathname.slice(1);
  if(u.hostname!=='localhost')return route.abort();
  if(path==='js/supabase.js')return route.fulfill({contentType:'application/javascript',body:`
    const supabaseClient={auth:{getSession:async()=>({data:{session:{user:{id:'${id(2)}'}}}})},
      rpc:async(k,a)=>({data:await consultaLocal(k,a)})};`});
  if(!/^(fanfiction\.html|(?:js|css)\/[\w./-]+)$/.test(path)||!fs.existsSync(path))return route.abort();
  return route.fulfill({path});
 });
 const url='http://localhost/fanfiction.html';
 const click=name=>page.getByRole('button',{name,exact:true}).first().click();
 const wait=()=>page.locator('.ff7:not([aria-busy=true])').waitFor();
 const shot=async name=>{
  assert(await page.locator('.ff7').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await page.screenshot({path:dir+'/'+name+'.png'});
 };
 await page.goto(url+'#leer/'+h+'/'+c);
 await page.getByText('Andén 21',{exact:true}).first().waitFor();
 assert(!calls.includes('fanfic_social'));
 const sc=page.locator('.ff6-scroll');
 const before=await sc.evaluate(e=>{e.scrollTop=540;return [e.scrollTop,e.scrollHeight,e.clientHeight]});
 await click('Comunidad');await wait();
 await click('♡ 0 votos');await click('❤️ 0');await click('Seguir historia');await click('Seguir escritor');
 await click('Ver comentarios');await wait();
 await page.locator('.ff7-autor').waitFor();
 await page.locator('.ff7-item summary').click();
 await page.locator('.ff7-item').getByRole('button',{name:'😂 0'}).click();await wait();
 await page.getByText('😂 · 1',{exact:true}).waitFor();
 await click('Responder');
 await page.getByPlaceholder('Escribí una respuesta…').fill('<img src=x onerror=alert(1)>');
 await click('Enviar respuesta');await wait();
 assert.equal(await page.locator('.ff7 img').count(),0);
 await click('Editar');await page.locator('.ff7-hilo textarea').fill('Qué lindo final.');
 await click('Guardar cambios');await wait();
 await page.getByText('Qué lindo final.').waitFor();
 await click('Cerrar');assert.deepEqual(await sc.evaluate(e=>[e.scrollTop,e.scrollHeight,e.clientHeight]),before);
 for(const width of [360,390,430,1280]){
  await page.setViewportSize({width,height:width===1280?900:844});
  for(const theme of ['Claro','Oscuro','Sepia']){
   await click('Ajustes');await page.getByRole('combobox',{name:/^Tema/}).selectOption(theme);await click('Ajustes');
   await click('Comunidad');await wait();await click('Ver comentarios');await wait();
   await shot(width+'-'+theme);await click('Cerrar');
  }
 }
 await page.goto(url+'#catalogo?ficha='+h);
 await page.locator('.ff7-ficha:not(.ff7-comentarios) > summary').click();await wait();
 await page.getByLabel('Valoración',{exact:true}).selectOption('5');
 await page.locator('.ff7 textarea').fill('Una carta que cambia todo.');
 await click('Publicar reseña');await wait();await page.getByText('Una carta que cambia todo.').waitFor();
 for(const width of [360,1280]){
  await page.setViewportSize({width,height:850});
  for(const theme of ['light','dark']){
   await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
   await page.locator('.ff7').scrollIntoViewIfNeeded();await shot(width+'-ficha-'+theme);
  }
 }
 await page.locator('.ff7-ficha:not(.ff7-comentarios) > summary').click();
 await page.locator('.ff7-comentarios > summary').click();
 const ficha=page.locator('.ff7-comentarios');
 await ficha.locator('textarea').fill('Comentario en la ficha');
 await click('Comentar');await ficha.getByText('Comentario en la ficha',{exact:true}).waitFor();
 await click('Editar');await ficha.locator('.ff7-item textarea').fill('Editado desde ficha');
 await click('Guardar cambios');await ficha.getByText('Editado desde ficha',{exact:true}).waitFor();
 for(const width of [360,1280]){
   await page.setViewportSize({width,height:850});
   await ficha.scrollIntoViewIfNeeded();
   assert(await ficha.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   await page.screenshot({path:dir+'/'+width+'-historia.png'});
 }
 await click('Eliminar');await ficha.getByText('Todavía no hay comentarios.').waitFor();
 assert.deepEqual(errors,[]); console.log('7.8 Chromium OK',calls.length,'RPC');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await q('rollback');await db.end()});
