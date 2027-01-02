'use strict'
// Se invoca sólo en el árbol temporal creado por cruce.sh.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {Client,Pool}=require('pg')
const {randomUUID:uuid}=require('node:crypto')
const {preparar}=require('./privado.cjs')
const {hash}=require('../baja-cifrado.cjs')
const {exclusive}=require('../baja-pg.cjs')
a.match(process.env.PGHOST||'',/^\/tmp\/ff9\.[a-zA-Z0-9]{8}$/)
a.equal(process.cwd(),process.env.PGHOST+'/src')
a.equal(process.env.PGDATABASE,'etapa45')
globalThis.fetch=async()=>{throw Error('SIN_RED')}
const read=p=>fs.readFileSync(p,'utf8')
const lab=p=>read('supabase/laboratorio/'+p+'.sql')
const include=p=>read(p).replace(/^\\set.*$/gm,'').replace(/^\\ir (.*)$/gm,(_,f)=>include(path.resolve(path.dirname(p),f)))
const {setup,q,db,id}=require('../../tests/social.cjs')
const pool=new Pool({max:4})
const uid=i=>'00000000-0000-0000-0000-'+String(i).padStart(12,'0')
const sha=s=>hash(Buffer.from(s))
async function base(){
 const c=new Client({database:'postgres'})
 await c.connect()
 try{
  a.equal((await c.query("select inet_server_addr() is null and current_setting('listen_addresses')='' ok")).rows[0].ok,true)
  await c.query('create database etapa45')
 }finally{await c.end()}
 await pool.query(include('supabase/tests/catalogo-ci.sql'))
 await setup()
 for(const n of ['biblioteca','estudio','colaboraciones']){
  const dir='supabase/migrations/'
  const files=fs.readdirSync(dir).filter(f=>f.endsWith('_fanfic_'+n+'.sql'))
  a.equal(files.length,1)
  await q(read(dir+files[0]))
 }
 // Reusar exclusivamente los controles de dependencias del laboratorio del PR 10.
 const src=read('supabase/tests/equipo-baja.cjs')
 const i=src.indexOf('create or replace function laboratorio.dependencias_adicionales'),j=src.indexOf(' insert into fanfic_equipos')
 a.ok(i>0 && j>i)
 await q(`create table auth.users_ficticios(id uuid primary key);
  insert into profiles(id) select lpad(i::text,32,'0')::uuid from generate_series(4,7)i;
  insert into auth.users_ficticios select id from profiles;
  alter table profiles add foreign key(id) references auth.users_ficticios on delete cascade;
  create role service_role nologin;
  create schema storage;
  create table storage.objects(id uuid primary key,bucket_id text not null,name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant select,insert,update,delete on storage.objects to authenticated;
  create policy antigua on storage.objects to authenticated using(true) with check(true);
  create function public.urls_en_uso() returns int language sql security definer as 'select 1';
  revoke all on function public.urls_en_uso() from public;
  grant execute on function public.urls_en_uso() to anon,authenticated,service_role;
  ${lab('baja-fixture')}
  ${src.slice(i,j)}
  insert into fanfic_equipos(obra,historia) values('${id(11)}','${id(11)}');
  insert into fanfic_integrantes values('${id(11)}','${id(5)}','editor',true);
  insert into fanfic_contribuciones(obra,actor,evento) values('${id(11)}','${id(5)}','Crédito de laboratorio');
  ${lab('e5/guard-fixture')}
  ${lab('e7/transicion')}
  commit`)
}
async function main(){
 await base()
 const ids=Array.from({length:51},(_,i)=>sha('sintetica-'+i)).sort()
 const ancla=sha(ids.join('\n'))
 const grupos={compartidas:ids.slice(0,5),discrepanciaStorage:ids.slice(5,19),discrepanciaRuta:ids.slice(19,20),
  historicas:ids.slice(20,29),sinReferencia:ids.slice(29)}
 await q('insert into laboratorio.transicion(id,ancla,asistencia) values(true,$1,true)',[ancla])
 await q('update laboratorio.control set activo=true')
 await a.rejects(q(lab('e7/barrera')),/SOLO_LAB/)
 await q('rollback')
 await q('update laboratorio.control set activo=false')
 await q(lab('e7/barrera'))
 await a.rejects(q('update laboratorio.control set activo=true'),{code:'23514'})
 console.log('C01 · interruptor de baja latente y reactivación posterior bloqueados')
 await q(lab('e7/corte'))
 await q('update laboratorio.transicion set retiro=true')
 await q('alter table storage.objects disable row level security')
 await a.rejects(q(lab('e7/retirar')),/CIERRE_INCOMPLETO/)
 await q('rollback')
 a.equal((await q("select has_function_privilege('anon','public.urls_en_uso()','execute') ok")).rows[0].ok,true)
 await q('alter table storage.objects enable row level security')
 await q(lab('e7/retirar'))
 console.log('C02 · RLS ausente interrumpe el retiro y revierte los permisos en la base ficticia')
 const issuer='https://cruce.invalid/auth/v1',bytes=Buffer.from('sintetico'),objects=new Map()
 const usuario=token=>({id:token.split('.')[0],role:'authenticated',aud:'authenticated',is_anonymous:false})
 const auth={getUser:async token=>({data:{user:usuario(token)}}),getClaims:async token=>{
  const {id,...meta}=usuario(token),now=Math.floor(Date.now()/1000)
  return {data:{claims:{...meta,sub:id,session_id:id,iss:issuer,iat:now,exp:now+600,aal:'aal1'}}}
 }}
 const config={pool,auth,issuer,excluir:async()=>{throw Error('SIN_OPERADOR')},r2:{get:async k=>objects.get(k)??null}}
 const {GUARD}=await preparar(config,{grupos,ancla})
 const m=i=>({op:uuid(),uid:uid(i),key:'muro/'+uid(i)+'/1700000000000.jpg',size:bytes.length,
  sha256:hash(bytes),bearer:'Bearer '+uid(i)+'.test.local'})
 await q('grant execute on function public.urls_en_uso() to authenticated')
 await a.rejects(GUARD.abrir(m(2)),/CIERRE_INCOMPLETO/)
 await q('revoke execute on function public.urls_en_uso() from authenticated')
 a.equal((await q('select from laboratorio.en_vuelo')).rowCount,0)
 console.log('C03 · deriva de permisos de lectura posterior al corte bloquea nuevas reservas')
 const propia=m(2)
 a.equal((await GUARD.abrir(propia)).active,true)
 await q("update laboratorio.transicion set modo='pausa'")
 await a.rejects(GUARD.abrir(m(5)),/PAUSA/)
 const version=uuid()
 objects.set(propia.key,{key:propia.key,version,size:bytes.length,arrayBuffer:async()=>bytes,
   customMetadata:{operation:propia.op,owner:propia.uid}})
 a.equal(await GUARD.cerrar({...propia,result:'stored',version}),true)
 a.equal((await q('select from laboratorio.en_vuelo')).rowCount,0)
 await q("update laboratorio.transicion set modo='cargas'")
 console.log('C04 · carga propia administrativa, pausa, acuse en pausa y retorno seguro')
 await a.rejects(exclusive(uid(5),j=>j.validate()),/DEPENDENCIAS/)
 const op=uuid()
 await exclusive(uid(6),async j=>{await j.validate();await j.reserve(op)})
 a.equal(await GUARD.abrir(m(6)),null)
 await a.rejects(q("insert into fanfic_integrantes values($1,$2,'editor',true)",[uid(11),uid(6)]),/Cuenta reservada/)
 a.equal((await q('select from fanfic_contribuciones where actor=$1',[uid(5)])).rowCount,1)
 a.equal((await q('select from fanfic_integrantes')).rowCount,1)
 console.log('C05 · reserva incompatible con colaboración en ambos órdenes, crédito conservado')
 const x=m(7)
 await q('begin')
 await q('select pg_advisory_xact_lock(hashtextextended($1,81))',[x.uid])
 try{a.equal(await GUARD.abrir(x),null)}finally{await q('rollback')}
 a.equal((await GUARD.abrir(x)).active,true)
 await a.rejects(exclusive(x.uid,j=>j.validate()),/EN_CURSO/)
 a.equal((await q('select from laboratorio.en_vuelo')).rowCount,1)
 a.equal((await q('select laboratorio.disponible() ok')).rows[0].ok,false)
 a.equal((await q('select from profiles')).rowCount,7)
 a.equal((await q('select from auth.users_ficticios')).rowCount,7)
 console.log('C06 · exclusión entre dos conexiones, reserva persistente, siete identidades intactas')
}
main().catch(e=>{console.error(e.message,e.code,e.where,e.stack?.split('\n').slice(1,5));process.exitCode=1})
 .finally(async()=>{await pool.end(); await db.end()})
