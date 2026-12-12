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
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
