const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const entorno=require('./navegador-local.cjs');
async function check(browser,n,width){
  const ctx=await entorno(browser,n,width);
  const {page,sessionData,calls}=ctx;
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const wait=text=>page.getByText(text,{exact:true}).first().waitFor();
  const save=async(title,body)=>{
    if(await page.isVisible('#taller')){
      await page.fill('#tituloCap',title);
      await page.locator('#papel .ql-editor').fill(body);
      await page.check('#yuriCap');
      await click('Guardar borrador');
      await page.waitForSelector('#taller',{state:'hidden'});
      return;
    }
    await page.fill('[name=titulo]',title);
    await page.fill('[name=texto]',body);
    await page.check('[name=yuri]');
    await click('Guardar borrador');
    await page.waitForSelector('#borrador',{state:'hidden'});
  };
  try {
    await page.goto('http://127.0.0.1:3456/fanfiction.html');
    if(n===3){
      await wait('Acceso reservado a administradores.');
      assert(await page.locator('#editor').isHidden());
      const res=await page.evaluate(async()=>{
        const reads=await Promise.all(['fanfic_escritores','fanfic_historias','fanfic_capitulos']
          .map(async t=>(await supabaseClient.from(t).select('*')).data?.length));
        const denied=await supabaseClient.rpc('fanfic_operar',{p_accion:'crear',p_titulo:'GL',p_yuri:true});
        return [...reads,denied.error?.message];
      });
      assert.deepEqual(res,[0,0,0,'Acceso denegado']);
      console.log('RLS sin acceso',width);
      return;
    }
    const campo=(k,v)=>page.fill('[name='+k+']',v);
    const confirmar=async()=>{
      await page.check('[name=derivada]');
      await page.check('[name=yuri]');
      await click('Guardar borrador');
      await wait('Cambios guardados.');
    };
    const subir=async color=>{
      const png=await page.evaluate(color=>{
        const c=document.createElement('canvas'); c.width=480;c.height=720;
        const x=c.getContext('2d'),g=x.createLinearGradient(0,0,480,720);
        g.addColorStop(0,color);g.addColorStop(1,'#251945'); x.fillStyle=g;x.fillRect(0,0,480,720);
        x.fillStyle='#fff4da';x.beginPath();x.arc(308,224,87,0,7);x.fill();
        for(let i=0;i<80;i++) x.fillRect(i*131%480,i*i*37%520,3,3);
        for(let i=0;i<4;i++){x.fillStyle='rgba(32,14,65,.42)';x.beginPath();x.moveTo(0,720);
          x.lineTo(0,300+i*80);x.quadraticCurveTo(280,600-i*40,480,330+i*75);x.lineTo(480,720);x.fill();}
        return c.toDataURL().split(',')[1];
      },color);
      await page.setInputFiles('#archivo',{name:'luna.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
      await wait('Portada lista para guardar.');
    };
    const shot=async nombre=>{
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        [...document.querySelectorAll('.ff button,.ff input,.ff select,.ff article,.ff dialog,.ff textarea')]
          .every(el=>!el.offsetWidth || (el.getBoundingClientRect().right<=innerWidth && el.getBoundingClientRect().left>=0))));
      if(process.env.CAPTURAS) await page.screenshot({path:process.env.CAPTURAS+'/'+nombre+'.jpg',quality:83,fullPage:!nombre.includes('vista')});
    };
    await wait('Lista actualizada.');
    await page.click('#boton-menu');
    await page.waitForSelector('[data-biblioteca] + [data-fanfiction] + [data-admin]');
    await page.click('#cerrar-menu');
    if(process.env.SOLO_CAPITULOS){
      await page.locator('article summary').click();
      await wait('Texto GL');
      await click('Agregar capítulo'); await save('Acto II','Continuación');
      await page.getByText('2. Acto II · borrador').click();
      await click('Editar capítulo');await save('Acto II','Continuación editada');
      await page.click('#gestion summary');
      const autor=page.locator('#autores p').filter({hasText:sessionData.user.id});
      await autor.getByText('Sancionar escritor').click();
      await autor.getByText('Revocar sanción').waitFor();
      await page.getByText('2. Acto II · borrador').click();
      await page.getByText('Publicar capítulo').waitFor();
      assert(await page.getByText('Publicar capítulo').isDisabled());
      await autor.getByText('Revocar sanción').click();
      await autor.getByText('Sancionar escritor').waitFor();
      await page.getByText('2. Acto II · borrador').click();
      await click('Publicar capítulo');
      await page.getByText('2. Acto II · publicado').click();
      await wait('Continuación editada');
      await click('Nueva historia');
      for(const [k,v] of Object.entries({titulo:'Río',texto:'Historia',fandom:'Sailor Moon',personajes:'Michiru, Haruka',generos:'Drama',relacion:'Romance'}))await campo(k,v);
      await confirmar();
      await page.fill('#buscar','Río');
      await click('Agregar capítulo');await save('Verano','Texto');
      await click('Publicar historia');await click('Retirar historia');
      await page.locator('article .sello').filter({hasText:'Retirada'}).waitFor();
      console.log('OK capítulos, sanción, revocación, publicación directa y retirada');
      return;
    }
    if (!process.env.SOLO_SESION) {
    for(const [titulo,fandom,personajes,generos,color] of [
      ['Entre dos mareas','Sailor Moon','Haruka, Michiru','Romance, Fantasía','#fb7796'],
      ['Bajo la misma luna','Bloom Into You','Yuu, Touko','Drama, Romance','#7964d2']]){
      await click('Nueva historia');
      await click('Guardar borrador');
      assert(await page.locator('form#borrador:invalid').count());
      for(const [k,v] of Object.entries({titulo,fandom,personajes,generos,relacion:'Romántica',parejas:personajes.replace(', ',' × '),etiquetas:'Reencuentro, Verano',
        texto:color==='#fb7796'?'Una carta, un concierto junto al mar y una promesa que Michiru nunca olvidó.':'Al terminar el ensayo, Yuu descubre una dedicatoria entre las páginas del guion.'}))await campo(k,v);
      await page.check('[name=au]');
      await page.setInputFiles('#archivo',{name:'falso.png',mimeType:'image/png',buffer:Buffer.from('no')});
      await wait('Archivo inválido.');
      await subir(color);
      await confirmar();
    }
    await page.reload();await wait('Lista actualizada.');
    assert.equal(await page.locator('article img').count(),2);
    await page.fill('#buscar','mareas');
    await click('Editar historia');
    assert.equal(await page.inputValue('[name=fandom]'),'Sailor Moon');
    await page.selectOption('[name=estado]','completada');
    await subir('#e26b93');
    await confirmar();
    await wait('Completada · One-shot');
    await page.fill('#buscar','');
    await page.click('#filtros summary');
    await page.fill('#generoFiltro','Drama');
    assert.equal(await page.locator('article').count(),1);
    await page.fill('#fandomFiltro','Sailor');assert.equal(await page.locator('article').count(),0);
    await page.fill('#generoFiltro','');await page.selectOption('#obra','completada');
    assert.equal(await page.locator('article').count(),1);
    await page.fill('#fandomFiltro','');await page.selectOption('#obra','');
    await page.selectOption('#orden','titulo');
    assert.equal(await page.locator('article h3').first().innerText(),'Bajo la misma luna');
    await page.selectOption('#orden','created_at');
    assert.equal(await page.locator('article h3').first().innerText(),'Bajo la misma luna');
    await page.selectOption('#orden','updated_at');
    assert.equal(await page.locator('article h3').first().innerText(),'Entre dos mareas');
    await page.click('#filtros summary');
    for (const w of [1280,360,390,430]){
      await page.setViewportSize({width:w,height:860});
      for(const theme of ['light','dark']){
        if(await page.locator('html').getAttribute('data-theme')!==theme) await page.click('#btn-tema');
        await page.reload();await wait('Lista actualizada.');
        assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
        await shot(w+'-'+theme);
        await page.locator('article').first().getByText('Editar historia').click();
        await shot(w+'-'+theme+'-form');
        await click('Vista previa'); await page.locator('#vista').waitFor();
        await shot(w+'-'+theme+'-vista');await click('Cerrar');await click('Cancelar');
      }
    }
    await page.locator('article').first().getByText('Editar historia').click();
    await click('Quitar portada');await confirmar();
    assert.equal(await page.locator('article img').count(),1);
    ctx.aceptar(false);
    await page.locator('article').first().getByText('Eliminar borrador').click();
    assert.equal(await page.locator('article').count(),2);
    ctx.aceptar(true);
    await page.locator('article').first().getByText('Eliminar borrador').click();
    await page.waitForFunction(()=>document.querySelectorAll('article').length===1);
    await click('Agregar capítulo');await save('Primer acto','Texto GL');
    await click('Enviar a revisión');await click('Confirmar · Enviar a revisión');
    await click('Aprobar primera historia');await click('Confirmar · Aprobar primera historia');await page.locator("article .sello").filter({hasText:"Publicada"}).waitFor();
    assert.equal(await page.locator('article').getByText('Eliminar borrador').count(),0);
    console.log('Fichas, imágenes, filtros, navegación, temas, aprobación y 24 vistas OK');
    await click('Nueva historia');
    await campo('titulo','Sin guardar');
    ctx.aceptar(false); await click('Cancelar');
    assert.equal(await page.inputValue('[name=titulo]'),'Sin guardar');
    assert(await page.isVisible('#borrador'));
    ctx.aceptar(true);await click('Cancelar');
    }
    ctx.offline(true);await click('Actualizar lista');
    await page.waitForFunction(()=>/conexión/i.test(document.querySelector('#aviso').textContent),null,{timeout:20000});
    ctx.offline(false);
    console.log('Error de red controlado');
    ctx.expired(true);await click('Actualizar lista');await wait('Sesión finalizada. Volvé a iniciar sesión y recargá la página.');
    assert(await page.isHidden("#editor")); console.log("Sesión vencida OK");
  } catch(e){
    console.error(await page.locator('body').innerText().then(x=>x.slice(-480)));
    throw e;
  } finally {await page.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{await check(browser,1,1280);if(!process.env.SOLO_CAPITULOS)await check(browser,3,1280);}
 finally{await browser.close();}
})();
