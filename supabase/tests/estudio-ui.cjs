// Sólo sobre el clúster sin TCP de estudio-local.sh. Todos los perfiles y JWT son ficticios.
const {setup,db,q,id}=require('./social.cjs');
const {chromium}=require('playwright'),entorno=require('./navegador-local.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const url='http://127.0.0.1:3456/fanfiction.html',uuid=i=>'00000000-0000-0000-0000-'+String(i).padStart(12,'0');
const h=uuid(11),otro=uuid(12),borrador=uuid(13),cap=uuid(23);
const errores=[],dir='capturas-estudio',solicitudes=[];
let browser,actual;
const root=p=>p.locator('.ff9');
const btn=(p,t)=>root(p).getByRole('button',{name:t,exact:true}).first();
const click=(p,t)=>btn(p,t).click();
const campo=(p,t)=>root(p).getByLabel(t,{exact:true}).first();
const ver=(p,t)=>root(p).getByText(t,{exact:true}).first().waitFor();
async function listo(p){
 await p.locator('.ff9 .e9-panel > [role=status]:empty').waitFor({state:"attached"});
}
async function ir(p,v,historia='',s=''){
 actual=p;
 const hash='#estudio?v='+v+(historia?'&h='+historia:'')+s;
 await p.goto(url+hash);
 await p.waitForFunction(hash=>location.hash===hash&&document.querySelector('.ff9 h2'),hash);
 await listo(p);
}
async function sesion(n,width=1280){
 const ctx=await entorno(browser,n,width),p=ctx.page;
 actual=p;p.setDefaultTimeout(6000);
 p.on('pageerror',e=>errores.push(e.message));
 p.on('request',r=>{if(r.url().includes('/rest/v1/'))solicitudes.push(r.url().split('/').pop().split('?')[0])});
 p.on('response',r=>{if(r.status()>=400&&r.url().includes('/rest/'))console.log(r.status(),r.url().split('/').pop().split('?')[0])});
 return ctx;
}
async function foto(p,name){
 await p.evaluate(()=>{document.activeElement.blur();scrollTo({top:0,behavior:"instant"});return document.fonts.ready});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
 await p.screenshot({path:dir+'/'+name+'.png',fullPage:true});
}
async function fixture(){
 await setup();
 for(const f of ['20261218100000_fanfic_biblioteca','20261219210000_fanfic_estudio'])
   await q(fs.readFileSync('supabase/migrations/'+f+'.sql','utf8'));
 await q(`insert into fanfic_escritores(user_id) values('${id(2)}');
 insert into fanfic_historias(id,autor_id,titulo) values('${otro}','${id(2)}','Solo para Iris'),('${borrador}','${id(1)}','Las olas de abril');
 insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido) values('${uuid(24)}','${otro}','Privado',1,'Texto ajeno'),('${uuid(25)}','${borrador}','La playa',1,'El mar');
 update fanfic_capitulos set contenido='Ana <script>alert(1)</script> y **Eva**' where id='${uuid(21)}';
 insert into fanfic_objetivos(autor_id,unidad,meta,valor_inicial,fin) values('${id(1)}','palabras',500,50,current_date+1);
 insert into fanfic_comentarios(historia_id,usuario_id,texto) values('${h}','${id(2)}','Me encantó el encuentro en la estación.');
 create or replace function auth.uid() returns uuid stable language sql as $$
 select (current_setting('request.jwt.claims',true)::json->>'sub')::uuid$$;
 notify pgrst,'reload schema';commit`);
}
async function visual(){
 for(const w of [360,390,430,1280]){
  const {page:p}=await sesion(1,w);
  for(const theme of ['light','dark']){
   await p.goto(url+'#estudio');
   await ver(p,'Continuá escribiendo');await listo(p);
   await p.evaluate(t=>{document.documentElement.dataset.theme=t;localStorage.setItem('tema',t);scrollTo(0,0)},theme);
   await foto(p,'panel-'+w+'-'+theme);
   if(w===1280){
    await root(p).getByRole('link',{name:'Mis obras',exact:true}).focus();
    await p.keyboard.press('Enter');
   }else await campo(p,'Herramienta').selectOption('obras');
   await ver(p,'Las olas de abril');
   await campo(p,'Buscar por título').fill('olas');await click(p,'Buscar');
   await p.waitForFunction(()=>location.hash.includes('q=olas')&&document.querySelector('.ff9 .e9-card h3')?.textContent==='Las olas de abril');
   assert.equal(await root(p).locator('.e9-card').count(),1);
   if(w===390||w===1280)await foto(p,'obras-'+w+'-'+theme);
  }
  await p.close();
 }
 console.log('E09 E64–68 navegación, teclado, temas y desbordamiento de panel OK');
}
async function acceso(){
 const no=await sesion(3);
 await no.page.goto(url+'#estudio');await no.page.getByText('Acceso reservado a administradores.').waitFor();
 assert.equal(await root(no.page).count(),0);
 const {page:p}=await sesion(2);
 await ir(p,'obras');await ver(p,'Solo para Iris');
 assert(!(await root(p).innerText()).includes('última carta'));
 const descargas=[];p.on('download',d=>descargas.push(d));
 await p.goto(url+'#estudio?v=exportar&h='+h);
 await root(p).getByText('Reintentar').waitFor();
 assert.equal(await btn(p,'Descargar').count(),0);assert.equal(descargas.length,0);
 await p.close();await no.page.close();
 const {page:a}=await sesion(1);
 const n=solicitudes.length;
 await a.goto(url+'#historias');await a.locator('#obra-'+h).waitFor();
 assert(!solicitudes.slice(n).some(x=>x.startsWith('fanfic_estudio')));
 const i=solicitudes.length;await a.locator('#rutasFF a[href="#estudio"]').click();await ver(a,'Continuá escribiendo');
 assert(!solicitudes.slice(i).some(x=>/apuntes|estadisticas|objetivos/.test(x)));
 await a.close();
 console.log('E46 E61 dos escritores, usuario común, acceso y carga diferida OK');
}
async function run(){
 await fixture();fs.mkdirSync(dir,{recursive:true});
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 if(process.env.ESTUDIO_D)return require("./estudio-d-ui.cjs")({sesion,url,h,otro,q,errores,assert});
 await acceso();await visual();await fichas();await descargas();await integracion();await vinculados();await interrupciones();
 assert.deepEqual(errores,[]);
}

const guardado=p=>ver(p,'Cambios guardados.');
const form=p=>root(p).locator('.e9-edit');
async function fichas(){
 const A=await sesion(1,390),B=await sesion(1),a=A.page,b=B.page;
 const xss='<img src=x onerror=window.inyectado=1>';
 const abrir=async(p,n=0)=>{
  await root(p).getByRole('button',{name:'Editar ficha'}).nth(n).click();
  await form(p).waitFor();
 };
 const plan=p=>ir(p,'plan',h,'&tipo=nota');
 await plan(a);
 for(const titulo of [xss,'Faro']){
  await click(a,'Crear ficha');await campo(a,'Nombre o título').fill(titulo);
  await campo(a,'Descripción o texto privado').fill('Una idea <script>privada</script>');
  await campo(a,'Orden').fill(titulo==='Faro'?'10':'1');
  await campo(a,'Capítulo asociado').selectOption(cap);
  await click(a,'Guardar');await guardado(a);
 }
 await ver(a,xss);
 assert.equal(await root(a).locator('img,script').count(),0);
 assert(!await a.evaluate(()=>window.inyectado||JSON.stringify(localStorage).includes('Una idea')));
 await plan(b);
 await abrir(a);await abrir(b);
 await campo(a,'Nombre o título').fill('Carta');
 await campo(b,'Nombre o título').fill('Mi versión');
 const sinCap=p=>campo(p,'Capítulo asociado').selectOption({label:'Sin capítulo asociado'});
 await sinCap(b);
 await click(a,'Guardar');await guardado(a);
 await click(b,'Guardar');
 await btn(b,'Conservar mi edición sobre la versión 2').waitFor();
 assert.equal(await campo(b,'Nombre o título').inputValue(),'Mi versión');
 assert.equal(await campo(b,'Capítulo asociado').inputValue(),'');
 assert((await form(b).locator('pre').innerText()).includes('Carta'));
 assert.equal((await q("select version from fanfic_apuntes where titulo='Carta'")).rows[0].version,'2');
 await foto(b,'conflicto-1280');
 await click(b,'Conservar mi edición sobre la versión 2');
 await campo(b,'Orden').fill('20');await click(b,'Guardar');await guardado(b);
 await ver(b,'Mi versión');
 assert.equal((await q("select capitulo_id from fanfic_apuntes where titulo='Mi versión'")).rows[0].capitulo_id,null);
 await abrir(a,0);await abrir(b,0);
 await campo(a,'Nombre o título').fill('Carta final');await campo(b,'Nombre o título').fill('Faro final');
 await Promise.all([click(a,'Guardar'),click(b,'Guardar')]);await guardado(a);await guardado(b);
 await abrir(a,0);await abrir(b,0);
 await click(a,'Eliminar');await ver(a,'Registro eliminado.');
 await campo(b,'Nombre o título').fill('Faro cambiado');await click(b,'Guardar');
 await form(b).getByText(/inexistente/).waitFor();
 assert.equal(await campo(b,'Nombre o título').inputValue(),'Faro cambiado');
 await click(b,'Cancelar');
 await abrir(a);
 await campo(a,'Nombre o título').fill('Recuerdo');
 await campo(a,'Capítulo asociado').selectOption(cap);
 A.offline(true);await click(a,'Guardar');await form(a).getByText(/Sin conexión/).waitFor();
 assert.equal(await campo(a,'Nombre o título').inputValue(),'Recuerdo');
 A.offline(false);await click(a,'Guardar');await guardado(a);
 await campo(a,'Buscar por nombre o título').fill('Recue');await ver(a,'Recuerdo');
 await foto(a,'notas-390');
 for(const tipo of ['personaje','lugar','hito']){
  await campo(a,'Herramienta narrativa').selectOption(tipo);
  await a.waitForFunction(t=>location.hash.includes('tipo='+t)&&document.querySelector('.ff9 select[aria-label="Herramienta narrativa"]')?.value===t,tipo);
  await listo(a);await click(a,'Crear ficha');await campo(a,'Nombre o título').fill(tipo);
  await campo(a,{personaje:'Motivaciones',lugar:'Contexto',hito:'Fecha narrativa'}[tipo]).fill('Primavera');
  if(tipo==='personaje')await foto(a,'personaje-390');
  await campo(a,'Capítulo asociado').selectOption(cap);
  await click(a,'Guardar');await guardado(a);await ver(a,tipo);
  await abrir(a);await campo(a,'Nombre o título').waitFor();
  assert.equal(await campo(a,'Capítulo asociado').inputValue(),cap);
  await sinCap(a);
  if(tipo==='personaje'){
   await foto(a,'desvincular-390');
   A.offline(true);await click(a,'Guardar');await form(a).getByText(/Sin conexión/).waitFor();
   assert.equal(await campo(a,'Capítulo asociado').inputValue(),'');A.offline(false);
  }
  await click(a,'Guardar');await guardado(a);
  const fila=(await q('select capitulo_id,datos,version from fanfic_apuntes where titulo=$1',[tipo])).rows[0];
  assert.equal(fila.capitulo_id,null);assert.equal(fila.version,'2');
  assert(Object.values(fila.datos).includes('Primavera'));
 }
 console.log('E57 XSS, notas, dos sesiones, versiones, orden, pérdida de conexión, eliminación y tipos OK');
 await ir(a,'objetivos',h);await click(a,'Nuevo objetivo');
 await campo(a,'Meta').fill('1500');await campo(a,'Fecha final').fill(new Date(Date.now()+86400000).toISOString().slice(0,10));
 await click(a,'Guardar');await guardado(a);await foto(a,'objetivos-390');
 await ir(b,'objetivos',h);
 for(const p of [a,b]){await click(p,'Editar objetivo');await campo(p,'Meta').fill(p===a?'1200':'2100');}
 await click(a,'Guardar');await guardado(a);await click(b,'Guardar');
 await btn(b,'Conservar mi edición sobre la versión 2').waitFor();assert.equal(await campo(b,'Meta').inputValue(),'2100');
 await click(b,'Cancelar');
 await click(a,'Editar objetivo');await campo(a,'Estado').selectOption('archivado');await click(a,'Guardar');await guardado(a);
 await click(a,'Editar objetivo');await click(a,'Eliminar');await ver(a,'Registro eliminado.');
 await a.close();await b.close();
 console.log('Metas, conflicto, archivado y eliminación OK');
}
async function descargas(){
 const {page:p}=await sesion(1);
 await ir(p,'exportar',h);
 const checks=root(p).getByRole('checkbox');
 assert.equal(await checks.count(),3);await checks.nth(1).uncheck();
 const downloads=[];p.on('download',d=>downloads.push(d));
 for(const tipo of ['txt','md']){
  await campo(p,'Formato').selectOption(tipo);
  const [d]=await Promise.all([p.waitForEvent('download'),click(p,'Descargar')]);
  assert.equal(d.suggestedFilename(),'YuriWorld-La última carta.'+tipo);
  const body=fs.readFileSync(await d.path(),'utf8');
  assert(!body.includes('Andén 22')&&!body.includes('Texto ajeno'));
  assert(body.includes('Andén 21')&&body.indexOf('Andén 21')<body.indexOf('Andén 23'));
  if(tipo==='txt')assert(body.includes('Ana <script>alert(1)</script> y **Eva**'));
  else assert(!body.includes('<script>')&&body.includes('## Andén 23')&&!body.includes('**Eva**'));
 }
 await q("update fanfic_historias set version=version+1 where id=$1",[h]);
 await click(p,'Descargar');await ver(p,'La obra cambió. Actualizá antes de descargar.');
 assert.equal(downloads.length,2);
 await p.close();console.log('E45 E47 E48 TXT y Markdown, selección, contenido, orden y cambio concurrente OK');
}

async function integracion(){
 const {page:p}=await sesion(1,360);
 await ir(p,'estadisticas',h);await ver(p,'Palabras');await foto(p,'estadisticas-360');
 await ir(p,'calendario');await foto(p,'calendario-360');await click(p,'Vista de agenda');await ver(p,'Vista mensual');
 await ir(p,'actividad');await ver(p,'Me encantó el encuentro en la estación.');
 await campo(p,'Tipo de actividad').selectOption('resena');await ver(p,'Sin actividad disponible.');
 await campo(p,'Tipo de actividad').selectOption('version');await ver(p,'Hasta ocho versiones por capítulo. Para recuperar una, abrí el historial del editor.');
 await ir(p,'ajustes');await campo(p,'Tema del Estudio').selectOption('dark');await campo(p,'Espaciado').selectOption('si');
 await click(p,'Guardar preferencias');await ver(p,'Preferencias guardadas en este dispositivo.');
 await p.reload();await listo(p);
 assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
 assert(await p.locator('.ff9.compacta').isVisible());
 await ir(p,'capitulos',h);
 await root(p).getByRole('link',{name:'Abrir en Mis historias'}).click();
 await p.locator('#cap-'+cap).getByText('Editar capítulo',{exact:true}).waitFor();
 await p.goto(url+'#leer/'+h+'/'+uuid(21));
 const lector=p.locator('#lector');
 await lector.getByRole('button',{name:'Ajustes'}).click();
 await lector.getByRole('combobox',{name:/^Tema/}).selectOption('Sepia');
 await lector.getByRole('button',{name:'Ajustes'}).click();
 assert.equal(await lector.getAttribute('data-papel'),'Sepia');await foto(p,'lector-sepia-360');
 await p.close();
 console.log('Agenda, estadísticas, actividad, preferencias, gestión de capítulos y sepia OK');
}
async function vinculados(){
 const {page:p}=await sesion(1);
 await ir(p,'plan',borrador,'&tipo=nota');await click(p,'Crear ficha');
 await campo(p,'Nombre o título').fill('Diario');await campo(p,'Capítulo asociado').selectOption(uuid(25));
 await click(p,'Guardar');await guardado(p);
 const obra=p.locator('#obra-'+borrador);
 await p.goto(url+'#historias?estudio='+borrador);
 await obra.getByText('Eliminar borrador').click();
 await p.getByRole('link',{name:'Revisar dependencias'}).click();await ver(p,'Notas privadas · 1');
 await p.goto(url+'#historias?estudio='+borrador+'&cap='+uuid(25));
 await obra.getByText('Eliminar capítulo').click();
 await p.locator('#aviso').filter({hasText:'Cambios guardados.'}).waitFor();
 await ir(p,'plan',borrador,'&tipo=nota');await click(p,'Editar ficha');
 assert.equal(await campo(p,'Capítulo asociado').inputValue(),'');
 await ver(p,'Notas privadas · versión 2');await p.close();
 console.log('Bloqueo de borrado, dependencias, desvinculación y cambio de versión OK');
}
async function interrupciones(){
 const A=await sesion(1),a=A.page;
 await ir(a,'obras');
 A.offline(true);
 await a.goto(url+'#estudio?v=estadisticas');
 await btn(a,'Reintentar').waitFor();
 A.offline(false);await click(a,'Reintentar');await ver(a,'Palabras');
 async function pausar(){
  let soltar,notificar;
  const espera=new Promise(r=>soltar=r),llegada=new Promise(r=>notificar=r);
  await a.route('**/rpc/fanfic_estudio_resumen',async route=>{
    const res=await route.fetch({url:route.request().url().replace('/rest/v1/','/')});
    notificar();await espera;await route.fulfill({response:res}).catch(()=>{});
  },{times:1});
  await a.goto(url+'#estudio');
  await ver(a,'Cargando…');await llegada;return soltar;
 }
 let soltar=await pausar();
 await a.goto(url+'#estudio?v=obras');await ver(a,'Las olas de abril');soltar();
 await a.waitForLoadState('networkidle');assert.equal(await root(a).locator('h2').innerText(),'Mis obras');
 soltar=await pausar();
 await a.route('**/auth/v1/logout*',r=>r.fulfill({status:204}));
 await a.evaluate(()=>supabaseClient.auth.signOut({scope:'local'}));soltar();
 await a.getByText(/Sesión finalizada/).waitFor();
 assert.equal(await root(a).count(),0);await a.close();
 const B=await sesion(1),b=B.page,C=await sesion(2);
 await ir(b,'plan',borrador,'&tipo=nota');await click(b,'Editar ficha');await form(b).waitFor();
 await b.route('**/auth/v1/user',r=>r.fulfill({json:C.sessionData.user}));
 await b.evaluate(async s=>{const {error}=await supabaseClient.auth.setSession(s);if(error)throw error;},C.sessionData);
 await b.getByText(/Sesión finalizada/).waitFor();assert.equal(await root(b).count(),0);
 await b.close();await C.page.close();
 console.log('E10 fallo de lectura, navegación y salida con respuesta pendiente, cambio de cuenta OK');
}
run().catch(async e=>{
 console.error(e,errores);
 if(actual&&!actual.isClosed())console.error(actual.url(),(await actual.locator('body').innerText()).slice(0,850));
 process.exitCode=1;
}).finally(async()=>{await browser?.close();await db.end()});
