const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const entorno=require('./navegador-local.cjs');
const raiz='http://127.0.0.1:3456/fanfiction.html';
let page,browser;
async function run(){
 browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 const ctx=await entorno(browser,1,process.argv[2]==='movil'?390:1280);
 page=ctx.page;
 const errores=[];page.on('pageerror',e=>errores.push(e.message));
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 const text=s=>page.getByText(s,{exact:true}).first().waitFor();
 const papel=page.locator('#papel .ql-editor');
 const estado=async re=>page.locator('#estadoCap').filter({hasText:re}).waitFor({timeout:15000});
 const open=async()=>{
   await page.goto(raiz);
   await text('Lista actualizada.');
   await page.locator('article summary').first().click();
   await click('Editar capítulo');
 };
 const save=async()=>{await page.check('#yuriCap');await click('Guardar borrador');await page.locator('#taller').waitFor({state:'hidden'});};
 const suite=process.argv[2];
 if(!suite || suite==='crear'){
   await page.goto(raiz);await click('Agregar capítulo');
   await page.fill('#tituloCap','El último concierto');
   await page.click('#organizarCap summary');
   await page.selectOption('#tipoCap','Prólogo');
   await page.fill('#volumenCap','Volumen I');
   await page.fill('#parteCap','Parte 1');
   await page.fill('#inicioCap','Una historia al final del verano.');
   await page.fill('#finCap','Gracias por leer.');
   await page.click('#organizarCap summary');
   await papel.click();await page.keyboard.insertText('La melodía del mar');
   await page.keyboard.press('Control+a');await click('Negrita');
   assert(await papel.locator('strong').count());
   await click('Deshacer');assert.equal(await papel.locator('strong').count(),0);
   await click('Rehacer');assert(await papel.locator('strong').count());
   await page.keyboard.press('Control+End');
   await page.keyboard.press('Enter');await page.keyboard.press('Control+b');
   await page.keyboard.insertText('Las últimas luces del puerto se reflejaban en el violín de Michiru. Haruka reconoció los primeros acordes antes de llegar al muelle.');
   await click('Buscar y reemplazar');await page.fill('#consultaCap','puerto');await page.fill('#cambioCap','faro');
   await click('Reemplazar todo');assert((await papel.innerText()).includes('faro'));
   await click('Buscar y reemplazar');
   await page.check('#yuriCap');await estado(/^Guardado/);
   await page.fill('#tituloCap','La melodía del mar');await save();
   console.log('OK formato, deshacer, rehacer, reemplazo, metadatos, autoguardado y renombrado');
 }
 if(!suite || suite==='imagen'){
   await open();
   await papel.click();await page.keyboard.press('Control+End');
   await page.keyboard.press('Enter');
   const first=page.waitForEvent('filechooser');await click('Insertar imagen');await (await first).setFiles('favicon.png');await page.fill('#modalCap input','Ilustración del capítulo');
   await page.locator('#modalCap').getByText('Insertar imagen').click();assert.equal(await papel.locator('img').count(),1);
   await papel.locator('img').click();
   const chooser=page.waitForEvent('filechooser');await click('Reemplazar imagen');
   await (await chooser).setFiles('icon-192.png');await click('Actualizar imagen');
   await save();await open();assert.equal(await papel.locator('img').count(),1);
   await papel.locator('img').click();await click('Eliminar imagen');assert.equal(await papel.locator('img').count(),0);
   await save();
   console.log('OK insertar, reemplazar, persistir y eliminar imagen');
 }
 if(!suite || suite==='importar'){
   await open();
   const archivo=(name,body)=>page.setInputFiles('#archivoCap',{name,mimeType:'application/octet-stream',buffer:Buffer.from(body)});
   await archivo('roto.docx','dañado');await estado(/No se pudo importar/);
   await archivo('texto.txt','<script>alert(1)</script>');await click('Reemplazar contenido');
   assert.equal(await papel.locator('script').count(),0);
   assert((await papel.innerText()).includes('<script>'));
   await page.setInputFiles('#archivoCap',process.env.DOCX);
   await click('Reemplazar contenido');assert.equal(await papel.locator('strong').innerText(),'La carta azul');
   await click('Sin distracciones');assert(await page.isVisible('#taller.enfoque'));await click('Sin distracciones');
   await click('← Historias');
   console.log('OK DOCX, TXT, formato, XSS, archivo dañado y enfoque');
 }
 if(!suite || suite==='vistas'){
   await open();
   const foto=async(label)=>{
     const dim=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth,...[...document.querySelectorAll('#barraCap button,#taller input,#modalCap[open]')].filter(x=>x.offsetWidth&&x.getBoundingClientRect().right>innerWidth+1).map(x=>x.id||x.innerText)]);
     assert(dim[0]<=dim[1] && dim.length===2,JSON.stringify(dim));
     if(process.env.CAPTURAS)await page.screenshot({path:process.env.CAPTURAS+'/'+label+'.jpg',quality:80,fullPage:label.endsWith('editor')});
   };
   for(const width of [1280,360,390,430]){
    await page.setViewportSize({width,height:880});
    for(const theme of ['light','dark']){
     if(await page.locator('html').getAttribute('data-theme')!==theme)await page.click('#btn-tema');
     const pref=width+'-'+theme+'-';
     await foto(pref+'editor');
     await click('Vista previa');await page.locator('#modalCap').getByText('Gracias por leer.').waitFor();await foto(pref+'previa');await click('Cerrar');
     await click('Historial');await page.getByText('Comparar',{exact:true}).first().click();
     await text('Comparación');await foto(pref+'historial');await click('Cerrar');
    }
   }
   console.log('OK 24 vistas en 4 anchos y ambos temas');
 }
 if(!suite || suite==='red'){
   await open();await page.waitForResponse(r=>r.url().endsWith('/fanfic_clave'),{timeout:1000}).catch(()=>{});
   ctx.offline(true);
   await page.fill('#tituloCap','Copia privada sin conexión');
   await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('yw:cap:')));
   assert(!await page.evaluate(()=>JSON.stringify(localStorage).includes('Copia privada')));
   await page.check('#yuriCap');await click('Guardar borrador');await estado(/conexión/);
   ctx.offline(false);await open();
   await page.waitForFunction(()=>document.querySelector('#tituloCap').value==='Copia privada sin conexión');
   await save();await open();
   await click('Historial');await page.getByText('Comparar',{exact:true}).first().click();await click('Restaurar versión');
   await page.waitForSelector('#taller',{state:'hidden'});
   console.log('OK error de red, recuperación cifrada y restauración');
 }
 if(!suite || suite==='orden'){
   await open();await click('← Historias');
   await page.locator('article summary').first().click();await click('Duplicar capítulo');
   await page.locator('article summary').nth(1).click();await click('Subir capítulo');
   await page.locator('article summary').first().filter({hasText:'Copia'}).click();
   await click('Siguiente →');await click('← Anterior');await click('Eliminar capítulo');
   await page.waitForFunction(()=>document.querySelectorAll('article summary').length===1);
   await open();ctx.expired(true);await page.fill('#tituloCap','Sesión caducada');await page.check('#yuriCap');
   await click('Guardar borrador');await text('Sesión finalizada. Volvé a iniciar sesión y recargá la página.');
   assert(await page.isHidden('#taller'));
   console.log('OK duplicar, numerar, mover, navegar, eliminar y sesión caducada');
 }
 if(suite==='marcas'){
   await page.goto(raiz);await click('Agregar capítulo');await page.fill('#tituloCap','Especial');
   await papel.click();await page.keyboard.insertText('Música');
   await page.keyboard.press('Control+a');
   for(const [label,selector] of [['Cursiva','em'],['Subrayado','u'],['Tachado','s'],['Título','h2'],['Subtítulo','h3'],['Cita','blockquote'],['Lista numerada','li[data-list=ordered]'],['Viñetas','li[data-list=bullet]']]){
     await click(label);assert(await papel.locator(selector).count(),label);
   }
   await page.getByLabel('Alineación').selectOption('center');
   assert(await papel.locator('.ql-align-center').count());
   await page.keyboard.press('Control+End');await click('Separador de escena');
   assert(await papel.locator('hr').count());
   page.removeAllListeners('dialog');
   let url='javascript:alert(1)';page.on('dialog',d=>d.accept(url));
   await click('Enlace');assert.equal(await papel.locator('a').count(),0);
   url='https://www.yuriworld.org';await click('Enlace');assert.equal(await papel.locator('a').count(),1);
   await save();await open();
   assert(await papel.locator('hr').count());
   assert.equal(await papel.locator('a').count(),1);
   await papel.click();await page.keyboard.press('Control+End');await page.keyboard.insertText(' final');
   await page.check('#yuriCap');await page.keyboard.press('Control+s');
   await page.locator('#taller').waitFor({state:'hidden'});
   console.log('OK cursiva, subrayado, tachado, títulos, cita, listas, alineación, separador, enlaces y Ctrl+S');
 }
 if(suite==='movil'){
   await open();
   const tap=name=>page.getByRole('button',{name,exact:true}).tap();
   if(await page.evaluate(()=>document.fullscreenEnabled)){
     await tap('Pantalla completa');
     await page.waitForFunction(()=>!!document.fullscreenElement);
     await tap('Pantalla completa');
     await page.waitForFunction(()=>!document.fullscreenElement);
     console.log('OK pantalla completa');
   }
   await page.getByLabel('Tamaño del texto').selectOption('22');
   await page.setViewportSize({width:360,height:460});
   await papel.tap();await page.keyboard.insertText('Prueba táctil ');
   assert.equal(await papel.evaluate(el=>getComputedStyle(el).fontSize),'22px');
   await tap('Vista previa');
   assert((await page.locator('#modalCap').innerText()).includes('Prueba táctil'));
   await page.locator('#cerrarCap').tap();
   assert((await papel.innerText()).includes('Prueba táctil'));
   await tap('← Historias');
   console.log('OK táctil, altura reducida, zoom de texto y retorno al editor');
 }
 assert.deepEqual(errores,[]);
}
run().catch(async e=>{console.error(e.message.slice(0,380),e.stack.split('\n').filter(x=>x.includes('.cjs')).slice(-2));
 if(page)console.log(await page.locator("#estadoCap").innerText(),(await page.locator('body').innerText()).slice(-500));process.exitCode=1;
}).finally(()=>browser?.close());
