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
 await q(`alter table respuestas add publicacion_id uuid references publicaciones,add respuesta_a uuid references respuestas,add texto text;
 create table seguidores(seguidor_id uuid references profiles,seguido_id uuid references profiles,primary key(seguidor_id,seguido_id));
 create table me_gusta(user_id uuid references profiles,publicacion_id uuid references publicaciones,primary key(user_id,publicacion_id));`)
 const shared=async()=> (await q(`select c.relname,c.relacl,c.relrowsecurity,
 array(select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid=c.oid order by t.tgname) as triggers,
 array(select policyname||coalesce(qual,'')||coalesce(with_check,'') from pg_policies where schemaname='public' and tablename=c.relname order by policyname) as rules
 from pg_class c where relnamespace='public'::regnamespace and relname in('profiles','administradores','publicaciones','respuestas','notificaciones','denuncias','bloqueos','recomendaciones','biblioteca','seguidores','me_gusta') order by relname`)).rows
 const before=await shared()
 await q(fs.readFileSync('supabase/migrations/20261224010000_fanfic_colaboraciones.sql','utf8'))
 const after=await shared();const pf=after.find(x=>x.relname==="profiles");const prior=before.find(x=>x.relname==="profiles");const added=pf.triggers.filter(t=>!prior.triggers.includes(t));assert.equal(added.length,20);assert.ok(added.every(t=>t.includes("RI_ConstraintTrigger")&&t.includes("FROM fanfic_")));pf.triggers=pf.triggers.filter(t=>!added.includes(t));assert.deepEqual(after,before);assert.equal(before.length,11)
 await q(`savepoint general;
 insert into publicaciones values('${id(51)}');
 insert into respuestas values('${id(52)}','${id(51)}',null,'Comentario'),('${id(53)}','${id(51)}','${id(52)}','Respuesta');
 insert into seguidores values('${id(2)}','${id(1)}');
 insert into me_gusta values('${id(2)}','${id(51)}');
 insert into bloqueos(bloqueador_id,bloqueado_id) values('${id(2)}','${id(1)}');
 insert into notificaciones(destinatario_id,actor_id,tipo,publicacion_id) values('${id(2)}','${id(1)}','me_gusta','${id(51)}');
 insert into denuncias(denunciante_id,tipo,objeto_id,motivo) values('${id(2)}','publicacion','${id(51)}','spam');
 `)
 assert.equal((await q("select * from push_local where tipo='me_gusta'")).rowCount,1)
 assert.equal((await q("select 1 from respuestas r join respuestas p on r.respuesta_a=p.id join me_gusta m on m.publicacion_id=p.publicacion_id join seguidores s on s.seguidor_id=m.user_id where fanfic_social_bloqueo(s.seguido_id,s.seguidor_id)")).rowCount,1)
 await q("rollback to general")
 console.log("ACL, disparadores y políticas de once objetos, publicaciones, respuestas, avisos y denuncias OK")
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
