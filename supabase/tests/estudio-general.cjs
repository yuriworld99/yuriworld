// Sólo en el clúster privado generado por estudio-local.sh.
const {setup,db,q,id}=require('./social.cjs');
const {chromium}=require('playwright'),entorno=require('./navegador-local.cjs');
const assert=require('node:assert/strict'),fs=require('fs');
const url='http://127.0.0.1:3456/fanfiction.html',h='00000000-0000-0000-0000-000000000011',c=h.slice(0,-2)+'21';
const ruta=url+'#leer/'+h+'/'+c;
const errores=[];
async function run(){
 await setup();
 await q(`create table recomendaciones(id uuid primary key,titulo text,autor text,portada_url text);
 create table biblioteca(user_id uuid references profiles,recomendacion_id uuid references recomendaciones,estado text,updated_at timestamptz default now(),primary key(user_id,recomendacion_id));
 insert into recomendaciones values('${id(11)}','Luna ficticia','Autora',null);
 insert into biblioteca(user_id,recomendacion_id,estado) values('${id(2)}','${id(11)}','leyendo');
 grant select on recomendaciones,biblioteca to authenticated;`);
 await q(fs.readFileSync('supabase/migrations/20261218100000_fanfic_biblioteca.sql','utf8'));
 await q(fs.readFileSync('supabase/migrations/20261219210000_fanfic_estudio.sql','utf8'));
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
 await ir(a);
 await a.locator('#boton-menu').click();
 await a.locator('#drawer').getByRole('link',{name:'Comunidad'}).first().waitFor();
 console.log('Menú OK');
 await a.goto('http://127.0.0.1:3456/biblioteca.html');
 await ver(a,'Luna ficticia');
 await a.getByRole('button',{name:/Leyendo/}).first().click();
 await ver(a,'Luna ficticia');
 assert.equal(await a.locator('#bib-lista').getByText('La última carta').count(),0);
 assert.equal(await a.locator('#bib-titulo').textContent(),'Biblioteca de @iris');
 assert.deepEqual(errores,[]);
 console.log('Perfil y biblioteca general con recomendación OK');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.end());
