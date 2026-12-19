// PostgREST local, base desechable de etapa 4 exclusivamente.
const {setup,db,q,login,rpc,id}=require('./social.cjs');
const {chromium}=require('playwright'),entorno=require('./navegador-local.cjs');
const assert=require('node:assert/strict');
async function run(){
 await setup();
 // El enlace desde notificaciones abre el lector actual, que consulta la etapa 8.
 await q(require("fs").readFileSync("supabase/migrations/20261218100000_fanfic_biblioteca.sql","utf8"));
 await q(`
 alter table profiles add avatar_url text,add publicacion_fijada uuid,add descripcion text;grant select on bloqueos to authenticated;
 insert into notificaciones(destinatario_id,actor_id,tipo) values ('${id(1)}','${id(2)}','seguidor');
 insert into denuncias(denunciante_id,tipo,objeto_id,motivo) values ('${id(2)}','perfil','${id(1)}','spam');
 `);
 await login(2);
 const h=id(11),c=id(21);
 const m=await rpc('comentar',h,c,null,'Comentario de prueba');
 await login(1);await rpc('denunciar',h,c,m.id,'spam');
 await q(`reset role;
 create or replace function auth.uid() returns uuid stable language sql as $$
 select coalesce(nullif(current_setting('test.uid',true),''),current_setting('request.jwt.claims',true)::json->>'sub')::uuid$$;
 notify pgrst,'reload schema';commit`);
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
 try{
 const {page}=await entorno(browser,1,390),url='http://127.0.0.1:3456/';
 const err=[]; page.on('pageerror',e=>err.push(e.message));
 const click=name=>page.getByRole('button',{name,exact:true}).first().click();
 page.on('response',r=>{if(r.status()>=400)err.push(r.status()+' '+r.url().split('?')[0])});
 await page.goto(url+'notificaciones.html');
 await page.locator('.nx-item').filter({hasText:'Recibiste un comentario'}).waitFor();
 assert.equal(await page.locator('.nx-item').count(),2);
 await page.locator('.nx-item').filter({hasText:'Recibiste un comentario'}).click();
 await page.getByText('Andén 21',{exact:true}).first().waitFor();
 await click('Comunidad');await click('Ver comentarios');
 await page.getByText('Comentario de prueba',{exact:true}).waitFor();
 await page.goto(url+'admin.html#admin-ff');
 await click('Denuncias sociales');
 await page.getByText('Comentario de prueba',{exact:true}).waitFor();
 await click('Retirar contenido');
 await page.getByText('Sin denuncias pendientes.').waitFor();
 assert.equal((await q("select * from denuncias where estado='pendiente' and tipo='perfil'")).rowCount,1);
 assert.equal((await q("select * from fanfic_comentarios where estado='moderado'")).rowCount,1);
 assert.equal((await q("select * from notificaciones where tipo='ff_social_comentario' and leida")).rowCount,1);
 assert.equal((await q("select * from push_local where tipo='seguidor'")).rowCount,1);
 assert.deepEqual(err,[]);
 console.log('Centro, enlace al lector, moderación, avisos y denuncias generales OK');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.end());
