import {test,before,after} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomBytes,randomUUID,createSecretKey} from 'node:crypto'
import pg from 'pg'
import {exclusive} from '../baja-pg.cjs'
import {vault} from '../baja-cifrado.cjs'
import {recuperar} from '../baja.cjs'
import {providers} from '../baja-proveedores.cjs'
import {crearWorker} from './subir-img.mjs'
import {inventariar} from './inventario.mjs'
import {dobles,uid,otro,token,solicitud,key,hash,img} from './dobles.mjs'

globalThis.fetch=async()=>{throw Error('Red deshabilitada')}
a.match(process.env.PGHOST||'',/^\/tmp\/ff9\.[a-zA-Z0-9]{8}$/)
a.equal(process.env.PGDATABASE,'etapa45')
for(const k of ['PGHOSTADDR','DATABASE_URL','PGSERVICE','PGOPTIONS'])a.ok(!process.env[k])
const cfg={host:process.env.PGHOST,user:'postgres',port:5432,database:'etapa45'}
const db=new pg.Client(cfg)
const q=(s,args)=>db.query(s,args)
const read=f=>readFileSync(new URL(f,import.meta.url),'utf8')
const assertLocal=async c=>a.equal((await c.query("select inet_server_addr() is null and current_setting('listen_addresses')='' ok")).rows[0].ok,true)
const active=async()=>Number((await q('select count(*) n from laboratorio.en_vuelo')).rows[0].n)
before(async()=>{
  const root=new pg.Client({...cfg,database:'postgres'})
  await root.connect()
  try {await assertLocal(root); await root.query('create database etapa45')} finally {await root.end()}
  await db.connect()
  await assertLocal(db)
  console.log('PostgreSQL', (await q('show server_version')).rows[0].server_version)
  await q(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$select null::uuid$$;
    create table auth.users_ficticios(id uuid primary key);
    create table profiles(id uuid primary key,avatar_url text,banner_url text);
    create table administradores(user_id uuid);
    create table fanfic_escritores(user_id uuid);
    create table fanfic_historias(autor_id uuid,portada_url text);
    create table fanfic_apuntes(autor_id uuid);
    create table fanfic_objetivos(autor_id uuid);
    create table publicaciones(user_id uuid,imagen_url text,rec_portada_url text,imagenes text[]);
    create table respuestas(user_id uuid,gif_url text);
    create table recomendaciones(user_id uuid,portada_url text);
    insert into auth.users_ficticios values('${uid}'),('${otro}');
    insert into profiles(id) select id from auth.users_ficticios;
    ${read('../baja-fixture.sql')}
    alter table laboratorio.en_vuelo add column clave text, add column digest text, add column tamano integer;
    create table laboratorio.cargas (id uuid primary key, uid uuid, clave text, digest text, resultado text, version text);
    revoke all on laboratorio.cargas from public,anon,authenticated;
    alter table laboratorio.cargas enable row level security;
    set statement_timeout='4s';
    set lock_timeout='1s';`)
})
after(async()=>{await db.end()})

// La sesión ficticia es verificada por este adaptador interno, nunca a partir de un header de titular.
function conPG(l) {
 const coordinador={
   async abrir({op,uid:subject,key:target,sha256,size,bearer}){
     if(bearer!==token || subject!==uid || !target.startsWith('muro/'+subject+'/'))return null
     try{
       const result=await q(`insert into laboratorio.en_vuelo(id,uid,canal,clave,digest,tamano)
         select $1,user_id,'r2',$2,$3,$4 from auth.sesiones_ficticias
         where user_id=$5 and id=$6 and vence>clock_timestamp() and not mfa returning id`,
         [op,target,sha256,size,subject,uid])
       return result.rowCount===1 ? {op,uid:subject,key:target,active:true}:null
     }catch(e){if(e.message==='Cuenta reservada')return null; throw e}
   },
   async cerrar({op,uid:subject,key:target,result,version}){
     if(!['stored','collision'].includes(result) || (result==='stored' && !version))return false
     const saved=await q(`with operacion as (
        delete from laboratorio.en_vuelo where id=$1 and uid=$2 and clave=$3 and canal='r2' returning *
      ) insert into laboratorio.cargas(id,uid,clave,digest,resultado,version)
        select id,uid,clave,digest,$4,$5 from operacion`,[op,subject,target,result,version])
     return saved.rowCount===1
   }}
 return crearWorker({coordinador,verificar:l.verificar,bucket:l.bucket})
}
test('P01 · tráfico HTTP sin privilegios sobre la reserva o el recibo, baja desactivada',async()=>{
 for (const role of ['anon','authenticated']) for (const tab of ['en_vuelo','bajas','cargas']){
   const r=await q("select has_table_privilege($1,$2,'select,insert,update,delete,truncate') p",[role,'laboratorio.'+tab])
   a.equal(r.rows[0].p,false)
 }
 a.equal((await q('select laboratorio.disponible() ok')).rows[0].ok,false)
})
test('P02 · carga en curso bloquea la baja en otra conexión y deja un recibo',async()=>{
 const l=dobles(),w=conPG(l)
 const started=Promise.withResolvers(),release=Promise.withResolvers()
 l.before=async()=>{started.resolve();await release.promise}
 const pending=w.fetch(solicitud())
 await Promise.race([started.promise,pending.then(()=>{throw Error('No alcanzó R2')})])
 try{
   a.equal(await active(),1)
   await a.rejects(()=>exclusive(uid,s=>s.validate()),/EN_CURSO/)
 }finally{release.resolve()}
 a.equal((await pending).status,200);a.equal(await active(),0)
 const x=(await q('select * from laboratorio.cargas')).rows[0]
 a.equal(x.version,l.files.get(key).version);a.equal(x.digest,hash(img('jpg')))
 a.equal((await w.fetch(solicitud())).status,409)
 a.equal((await q("select * from laboratorio.cargas where resultado='stored'")).rowCount,1)
})
test('P03 · bloqueo en otra conexión y reserva duradera impiden toda carga',async()=>{
 const l=dobles(),w=conPG(l),op=randomUUID()
 await exclusive(uid,async s=>{
   await s.validate()
   a.equal((await w.fetch(solicitud())).status,423)
   await s.reserve(op)
 })
 a.equal((await w.fetch(solicitud())).status,423)
 a.equal(l.puts.length,0)
 await exclusive(uid,s=>s.cancel(op))
 a.equal((await w.fetch(solicitud())).status,200)
})
test('P04 · sesión ficticia vencida pese a identidad verificada',async()=>{
 const l=dobles(),w=conPG(l)
 await q("update auth.sesiones_ficticias set vence=now()-interval '1 second' where id=$1",[uid])
 a.equal((await w.fetch(solicitud())).status,423);a.equal(l.files.size,0)
 await q("update auth.sesiones_ficticias set vence=now()+interval '1 hour' where id=$1",[uid])
})
test('P05 · el corte SQL conserva arrays y actores distintos, sin incluir URLs externas',async()=>{
 const link='https://img.yuriworld.org/'+key
 const directo='https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev/'+key
 await q('insert into publicaciones values($1,$2,null,array[$2::text,$3::text])',[uid,link,link+'?v=1'])
 await q('insert into recomendaciones values($1,$2),($1,$3)',[otro,directo+'#vista','https://externo.invalid/foto'])
 await q('insert into respuestas values ($1,$2)',[otro,directo.replace('.dev/','.dev.ejemplo.invalid/')])
 const cut=await q(read('corte.sql')), pg=cut.rows[0].corte
 a.equal(pg.total,1);a.equal(pg.huella,hash(hash(key)))
 a.equal(pg.rutas[0].actores,2)
 const result=await inventariar(async()=>({success:true,errors:[],result_info:{count:1},
   result:[{key,etag:'ab',last_modified:new Date(0).toISOString(),size:5}]}),async()=>pg)
 a.equal(result.cruce.compartidasPresentes,1)
 a.equal(result.sinTitularDeclarado,1)
})
test('P06 · restauración E.3 tras pérdida simulada, cifrado, sesión separada y metadatos',async()=>{
 const op=randomUUID(),l=dobles(),w=conPG(l)
 a.equal((await w.fetch(solicitud())).status,200)
 const item=l.files.get(key),bytes=item.bytes
 const file={provider:'r2',bucket:'muro',name:key.slice(5),version:item.version,
  owner:uid,sha:hash(bytes),size:bytes.length,mime:'image/jpeg',bytes,
  attributes:{http:item.httpMetadata,custom:item.customMetadata}}
 const keys=new Map([['demo',createSecretKey(randomBytes(32))]])
 const cipher=vault('demo',keys)
 await exclusive(uid,async s=>{
   await s.validate()
   const r=await s.reserve(op)
   const box=cipher.encrypt(uid,op,[file],r.until)
   await s.prepare(op,box)
   const saved=await s.pending()
   a.ok(!saved.files.includes(bytes))
   const persisted={...saved,box:saved.files}
   a.deepEqual(cipher.decrypt(uid,op,persisted)[0].bytes,bytes)
   const corrupt=Buffer.from(saved.files);corrupt[88]^=1
   a.throws(()=>cipher.decrypt(uid,op,{...persisted,box:corrupt}),/COPIA_INVALIDA/)
 })
 // Sólo un Map descartable. Ninguna capacidad de borrado del proveedor.
 l.files.delete(key)
 const r2={
  list:async()=>({objects:[...l.files.values()].map(x=>({...x,etag:'fake'})),truncated:false}),
  head:async k=>l.files.get(k)??null,
  get:async k=>({...l.files.get(k),arrayBuffer:async()=>l.files.get(k).bytes}),
  put:async(k,data,opts)=>{
   a.equal(opts.onlyIf.get('If-None-Match'),'*')
   if(l.files.has(k))return null
   const restored={key:k,version:randomUUID(),size:data.length,bytes:Buffer.from(data),
     httpMetadata:opts.httpMetadata,customMetadata:opts.customMetadata}
   l.files.set(k,restored);return restored
  }}
 let shared=true
 const store=providers({r2,
   origins:new Map([['https://img.yuriworld.org','/'],['https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev','/']]),
   inspect:{storagePage:async()=>[],references:async()=>shared?[{user_id:otro,link:'https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev/'+key+'?v=1'}]:[]},
   guard:async(u,o,fn)=>fn({drained:true,storage:true,r2:true,references:true,current:async()=>u===uid && o===op})})
 const recover=()=>recuperar({db:{exclusive},uid,operation:op,store,vault:vault('demo',keys)})
 // Aun ausente, la ruta puede seguir referenciada por un tercero.
 await a.rejects(recover,/OBJETO_NO_VERIFICADO/)
 a.equal(l.files.has(key),false,'El tercero no debe recuperar acceso a la imagen')
 // Una copia distinta ocupa la ruta. Nunca debe sobrescribirse.
 const newer={...item,version:randomUUID(),bytes:Buffer.from('otro contenido'),size:14}
 l.files.set(key,newer)
 await a.rejects(recover,/OBJETO_NO_VERIFICADO/)
 shared=false
 await a.rejects(recover,/CAMBIO_EXTERNO/)
 a.strictEqual(l.files.get(key),newer)
 a.equal((await q("select 1 from laboratorio.bajas where operation=$1 and files is not null",[op])).rowCount,1)
 l.files.delete(key)
 a.equal(await recover(),'RESTAURADA')
 const back=l.files.get(key)
 a.deepEqual(back.bytes,bytes);a.deepEqual(back.customMetadata,item.customMetadata)
 a.deepEqual(back.httpMetadata,item.httpMetadata);a.notEqual(back.version,item.version)
})
test('P07 · interrupción después de PUT conserva intención y bloquea la baja tras reconexión',async()=>{
 const l=dobles();l.ambiguous=true
 a.equal((await conPG(l).fetch(solicitud())).status,503)
 a.equal(await active(),1)
 const row=(await q('select * from laboratorio.en_vuelo')).rows[0]
 a.equal(row.id,l.files.get(key).customMetadata.operation);a.equal(row.digest,hash(img('jpg')))
 await a.rejects(()=>exclusive(uid,s=>s.validate()),/EN_CURSO/)
 a.equal((await q('select count(*) n from auth.users_ficticios')).rows[0].n,'2')
 a.equal((await q('select laboratorio.disponible() ok')).rows[0].ok,false)
})
test('P08 · los dos campos adicionales cuentan aunque la RPC antigua los omita',async()=>{
 await q('begin')
 try{
   const base=(await q(read('corte.sql'))).rows[0].corte
   const ext='https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev/'
   const uno='muro/'+uid+'/1700000000011.gif'
   const dos='portadas/'+otro+'/1700000000012.png'
   await q('insert into respuestas values($1,$2)',[otro,ext+uno])
   await q('insert into fanfic_historias values($1,$2)',[otro,ext+dos])
   const pg=(await q(read('corte.sql'))).rows[0].corte
   a.equal(pg.total,base.total+2);a.equal(pg.soloFuentesAdicionales,base.soloFuentesAdicionales+2)
   a.equal(pg.directasR2,base.directasR2+2);a.equal(pg.sinActorDeCarpeta,base.sinActorDeCarpeta+1)
   a.equal(pg.referencias,base.referencias+2);a.equal(pg.dudosas,0)
   a.equal(JSON.stringify(pg).includes(uid),false)
   a.equal(JSON.stringify(pg).includes(otro),false)
   await q('insert into publicaciones values($1,$2,null,null)',[uid,'https://img.yuriworld.org/'+uno])
   const nuevo=(await q(read('corte.sql'))).rows[0].corte
   a.equal(nuevo.compartidas,pg.compartidas+1)
   a.equal(nuevo.soloFuentesAdicionales,pg.soloFuentesAdicionales-1)
   a.equal(nuevo.sinActorDeCarpeta,base.sinActorDeCarpeta);a.equal(nuevo.huella,pg.huella)
 }finally{await q('rollback')}
})
