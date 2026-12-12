const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage();
 await page.route('**/*',route=>route.abort());
 await page.setContent('<div id="toast" hidden></div><div class="post-menu"></div><main></main>');
 await page.addScriptTag({path:'js/social-ui.js'});
 const result=await page.evaluate(async()=>{
 const ui=window.YW_SOCIAL_UI, toast=document.querySelector('#toast');
 ui.avisar('hola',toast,null);
 ui.cerrarMenus();
 const button=ui.crearBotonAccion('like',ui.icono('<path/>'),2,'Me gusta');
 document.querySelector('main').append(button);
 const calls=[];
 const client={from(){return {async insert(){calls.push('insert');return {error:null};},delete(){return {eq(){return this;},then(resolve){calls.push('delete');resolve({error:null});}};}};}};
 ui.configurarMeGusta(button,{id:1,me_gusta:2},{megusta:new Set()},()=>({user:{id:'u'}}),client,()=>{});
 return {toast:toast.textContent,menu:document.querySelector('.post-menu').hidden, color:ui.colorDe(''),date:ui.fechaRelativa(new Date().toISOString())};
 });
 assert.deepEqual(result,{toast:'hola',menu:true,color:'#e0529a',date:'ahora'});
 await page.getByRole('button',{name:'Me gusta'}).click();
 await page.waitForFunction(()=>document.querySelector('button').getAttribute('aria-pressed')==='true');
 assert.equal(await page.locator('.accion-num').textContent(),'3');
 await page.getByRole('button',{name:'Me gusta'}).click();
 await page.waitForFunction(()=>document.querySelector('button').getAttribute('aria-pressed')==='false');
 assert.equal(await page.locator('.accion-num').textContent(),'2');
 await page.waitForFunction(()=>document.querySelector('#toast').hidden);
 console.log('Chromium social UI smoke test passed');
 await page.addScriptTag({path:'js/biblioteca-core.js'});
 const library=await page.evaluate(async()=>{
   const b=window.YW_BIBLIOTECA, calls=[];
   const client={from(table){calls.push(table);return {async upsert(data,opts){calls.push(data.estado,opts.onConflict);return {error:null};},delete(){return {eq(k,v){calls.push(k,v);return this;},then(resolve){resolve({error:null});}};}};}};
   const saved=await b.cambiar(client,'u','r',null,'leyendo');
   const removed=await b.cambiar(client,'u','r',saved,'leyendo');
   return {saved,removed,count:b.filtrar([{estado:'leyendo'},{estado:'completada'}],'leyendo').length,states:b.estados.length,calls};
 });
 assert.deepEqual(library,{saved:'leyendo',removed:null,count:1,states:4,calls:['biblioteca','leyendo','user_id,recomendacion_id','biblioteca','recomendacion_id','r','user_id','u']});
 console.log('Chromium library core test passed');
 const bib=await browser.newPage();
 await bib.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<html></html>'}));
 await bib.goto('https://library.test/');
 await bib.setContent('<h1 id="bib-titulo"></h1><p id="bib-sub"></p><nav id="bib-estados"></nav><section id="bib-lista"></section><a id="bib-volver"></a>');
 await bib.evaluate(()=>{
  window.ranges=[];
  const rows=Array.from({length:521},(_,i)=>({recomendacion_id:i,estado:i%2?'leyendo':'completada',recomendaciones:{id:i,titulo:i===520?'Última obra':'Obra '+String(i).padStart(3,'0'),autor:i===520?'Ángela':'Autor',portada_url:'data:,'}}));
  window.supabaseClient={auth:{async getSession(){return {data:{session:{user:{id:'u'}}}};}},from(){return {select(){return this;},eq(){return this;},order(){return this;},async maybeSingle(){return {data:{username:'test'}};},async range(a,b){ranges.push([a,b]);return {data:rows.slice(a,b+1)};}};}};
 });
 await bib.addScriptTag({path:'js/biblioteca-core.js'});
 await bib.addScriptTag({path:'js/biblioteca.js'});
 await bib.locator('.ex-obra').first().waitFor();
 assert.equal(await bib.locator('.ex-obra').count(),50);
 assert.equal(await bib.evaluate(()=>ranges.length),6);
 await bib.getByRole('button',{name:'Siguiente',exact:true}).click();
 assert.equal(await bib.locator('.ex-obra-titulo').first().textContent(),'Obra 050');
 await bib.getByRole('searchbox').fill('ultima angela');
 assert.equal(await bib.locator('.ex-obra-titulo').textContent(),'Última obra');
 await bib.getByRole('button',{name:'Leyendo (0)',exact:true}).click();
 assert.equal(await bib.locator('.ex-obra').count(),0);
 await bib.getByRole('button',{name:'Todas (1)',exact:true}).click();
 await bib.getByRole('searchbox').fill('');
 await bib.getByLabel('Orden de obras').selectOption('za');
 assert.equal(await bib.locator('.ex-obra-titulo').first().textContent(),'Última obra');
 assert.equal(await bib.evaluate(()=>ranges.length),6);
 console.log('Library search, filters, sorting and pagination over 500 works passed');
 await bib.getByLabel('Vista de biblioteca').selectOption('cuadricula');
 assert.equal(await bib.locator('#bib-lista').evaluate(el=>el.classList.contains('bib-cuadricula')),true);
 await bib.getByLabel('Vista de biblioteca').selectOption('lista');
 assert.equal(await bib.locator('#bib-lista').evaluate(el=>el.classList.contains('bib-cuadricula')),false);
 await bib.getByRole('searchbox').fill('ultima angela');
 await bib.locator('.bib-personal summary').click();
 await bib.getByLabel('Nota de Última obra').fill('Nota de prueba');
 await bib.getByLabel('Puntuación de Última obra').selectOption('9');
 await bib.getByRole('button',{name:'Guardar datos personales'}).click();
 assert.deepEqual(await bib.evaluate(()=>JSON.parse(localStorage.getItem('yw_bib_personal_v1:u'))['520']),{nota:'Nota de prueba',puntuacion:9});
 await bib.getByRole('searchbox').fill('no existe');
 await bib.getByRole('searchbox').fill('ultima angela');
 await bib.locator('.bib-personal summary').click();
 assert.equal(await bib.getByLabel('Nota de Última obra').inputValue(),'Nota de prueba');
 assert.equal(await bib.getByLabel('Puntuación de Última obra').inputValue(),'9');
 const downloadPromise=bib.waitForEvent('download');
 await bib.getByRole('button',{name:'Exportar copia JSON'}).click();
 const download=await downloadPromise;
 const backup=JSON.parse(require('node:fs').readFileSync(await download.path(),'utf8'));
 assert.equal(backup.cuenta,'u');
 assert.deepEqual(backup.datos['520'],{nota:'Nota de prueba',puntuacion:9});
 const upload=async data=>bib.getByLabel('Archivo de copia JSON').setInputFiles({name:'copia.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
 await upload({...backup,cuenta:'otro'});
 await bib.getByRole('status').filter({hasText:'Copia rechazada'}).waitFor();
 await upload({...backup,datos:{'520':{nota:'x',puntuacion:11}}});
 await bib.getByRole('status').filter({hasText:'Datos personales inválidos'}).waitFor();
 assert.deepEqual(await bib.evaluate(()=>JSON.parse(localStorage.getItem('yw_bib_personal_v1:u'))['520']),backup.datos['520']);
 bib.once('dialog',d=>d.accept());
 await upload({...backup,datos:{'520':{nota:'Recuperada',puntuacion:8},'1':{nota:'Otra',puntuacion:7}}});
 await bib.getByRole('status').filter({hasText:'Copia recuperada: 2 registros'}).waitFor();
 await bib.locator('.bib-personal summary').click();
 assert.equal(await bib.getByLabel('Nota de Última obra').inputValue(),'Recuperada');
 bib.once('dialog',d=>d.accept());
 await upload(backup);
 await bib.getByRole('status').filter({hasText:'Copia recuperada: 1 registros'}).waitFor();
 assert.equal(await bib.evaluate(()=>JSON.parse(localStorage.getItem('yw_bib_personal_v1:u'))['1'].nota),'Otra');
 await bib.locator('.bib-personal summary').click();
 await bib.getByLabel('Estado local de Última obra').selectOption('en_pausa');
 await bib.getByRole('button',{name:'Guardar datos personales'}).click();
 assert.equal(await bib.locator('.bib-etiqueta').textContent(),'En pausa (local)');
 await bib.getByRole('button',{name:'En pausa (1)',exact:true}).click();
 assert.equal(await bib.locator('.ex-obra').count(),1);
 assert.equal(await bib.evaluate(()=>JSON.parse(localStorage.getItem('yw_bib_personal_v1:u'))['520'].estado),'en_pausa');
 const stateDownload=bib.waitForEvent('download');
 await bib.getByRole('button',{name:'Exportar copia JSON'}).click();
 const stateBackup=JSON.parse(require('node:fs').readFileSync(await (await stateDownload).path(),'utf8'));
 assert.equal(stateBackup.datos['520'].estado,'en_pausa');
 await bib.locator('.bib-personal summary').click();
 await bib.getByLabel('Estado local de Última obra').selectOption('');
 await bib.getByRole('button',{name:'Guardar datos personales'}).click();
 assert.equal(await bib.locator('.ex-obra').count(),0);
 bib.once('dialog',d=>d.accept());
 await upload(stateBackup);
 await bib.getByRole('status').filter({hasText:'Copia recuperada: 2 registros'}).waitFor();
 assert.equal(await bib.locator('.bib-etiqueta').textContent(),'En pausa (local)');
 await bib.goto('https://library.test/?id=otro');
 await bib.setContent('<h1 id="bib-titulo"></h1><p id="bib-sub"></p><nav id="bib-estados"></nav><section id="bib-lista"></section><a id="bib-volver"></a>');
 await bib.evaluate(()=>{window.supabaseClient={auth:{async getSession(){return {data:{session:{user:{id:'u'}}}};}},from(){return {select(){return this;},eq(){return this;},order(){return this;},async maybeSingle(){return {data:{username:'otro'}};},async range(){return {data:[{recomendacion_id:520,estado:'completada',recomendaciones:{id:520,titulo:'Última obra',autor:'Ángela',portada_url:'data:,'}}]};}};}};});
 await bib.addScriptTag({path:'js/biblioteca-core.js'});
 await bib.addScriptTag({path:'js/biblioteca.js'});
 await bib.locator('.ex-obra').waitFor();
 assert.equal(await bib.locator('.bib-personal').count(),0);
 assert.equal(await bib.getByRole('button',{name:'Exportar copia JSON'}).count(),0);
 console.log('Library personal data and view controls passed');
 const comments=await browser.newPage();
 await comments.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<div class="respuesta" data-id="r" data-nombre="Yuri"><div class="respuesta-acciones"><button class="respuesta-responder">Responder</button><button>Borrar</button></div></div>'}));
 await comments.goto('https://example.test/publicacion.html?id=p');
 await comments.evaluate(()=>{
   window.calls=[];
   window.supabaseClient={auth:{async getSession(){return {data:{session:{user:{id:'u'}}}};}},from(table){return {
     select(){return this;},eq(){return this;},async in(){return {data:table==='me_gusta_respuestas_conteo'?[{respuesta_id:'r',cantidad:2}]:[]};},
     async insert(data){calls.push(['insert',data]);return {error:null};},
     delete(){calls.push(['delete']);return this;},then(resolve){resolve({error:null});}
   };}};
 });
 await comments.addScriptTag({path:'js/comentarios-menu.js'});
 await comments.addScriptTag({path:'js/comentarios-reaccion.js'});
 await comments.addScriptTag({path:'js/comentarios-reaccion.js'});
 const like=comments.getByRole('button',{name:'Me gusta',exact:true});
 await like.waitFor();
 assert.equal(await like.count(),1);
 assert.equal(await like.textContent(),'2');
 await like.click();
 await comments.waitForFunction(()=>document.querySelector('[aria-label="Me gusta"]').getAttribute('aria-pressed')==='true');
 assert.equal(await like.textContent(),'3');
 await like.click();
 await comments.waitForFunction(()=>document.querySelector('[aria-label="Me gusta"]').getAttribute('aria-pressed')==='false');
 assert.equal(await like.textContent(),'2');
 const menu=comments.getByRole('button',{name:'Más opciones'});
 assert.equal(await menu.count(),1);
 await menu.click();
 await comments.getByRole('button',{name:'Borrar',exact:true}).waitFor({state:'visible'});
 await comments.getByRole('button',{name:'Responder',exact:true}).click();
 await comments.getByRole('button',{name:'Borrar',exact:true}).waitFor({state:'hidden'});
 assert.equal(await comments.evaluate(()=>calls.length),2);
 console.log('Chromium comment reactions and menu test passed');
 const visual=await browser.newPage();
 await visual.route('**/*',route=>route.abort());
 for(const width of [390,1280]){
  await visual.setViewportSize({width,height:800});
  for(const theme of ['light','dark']){
   for(const mode of ['comunidad','pagina-perfil']){
    await visual.setContent('<main class="muro perfil"><article class="post"><header class="post-cabecera">Yuri</header><div class="post-acciones"><button>Me gusta</button></div></article></main>');
    await visual.evaluate(({theme,mode})=>{document.documentElement.dataset.theme=theme;document.body.className=mode;},{theme,mode});
    for(const file of ['style','muro','comunidad',...(mode==='pagina-perfil'?['perfil-x','perfil-tabs']:[])]) await visual.addStyleTag({path:'css/'+file+'.css'});
    const computed=await visual.evaluate(()=>{const p=getComputedStyle(document.querySelector('.post')),h=getComputedStyle(document.querySelector('.post-cabecera')),a=getComputedStyle(document.querySelector('.post-acciones'));return {padding:p.padding,border:p.borderBottomWidth,radius:p.borderRadius,bg:p.backgroundColor,position:h.position,align:h.alignItems,justify:a.justifyContent,max:a.maxWidth,margin:a.margin,scheme:getComputedStyle(document.documentElement).colorScheme};});
    assert.deepEqual(computed,{padding:'12px 16px',border:'1px',radius:'0px',bg:'rgba(0, 0, 0, 0)',position:'relative',align:'center',justify:'space-between',max:'420px',margin:'6px 0px 0px -8px',scheme:theme});
   }
  }
 }
 console.log('Chromium shared CSS checks passed for light/dark and mobile/desktop');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
