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
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
