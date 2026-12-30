'use strict'
// Exclusivo de respaldo.sh. Prueba de portabilidad y recuperación de un conjunto pequeño.
const a=require('node:assert/strict')
const fs=require('node:fs')
const {join,dirname}=require('node:path')
const {execFileSync}=require('node:child_process')
const {generateKeyPairSync,randomBytes,randomUUID,createPrivateKey,createSecretKey}=require('node:crypto')
const {Client}=require('pg')
const {hash,vault}=require('../baja-cifrado.cjs')
const {envolver,abrir}=require('../baja-custodia.cjs')
const guardar=process.argv[2]==='guardar'
const host=process.env.PGHOST
a.match(host||'',/^\/tmp\/ywe8\.[a-zA-Z0-9]{8}\/[ab]$/)
a.equal(host.endsWith('/a'),guardar)
a.equal(process.env.PGDATABASE,'postgres')
const root=dirname(host)
const cliente=new Client({host,database:'postgres',user:'postgres',port:5432})
const q=(s,p)=>cliente.query(s,p)
const write=(name,bytes)=>fs.writeFileSync(join(root,name),bytes,{flag:'wx',mode:0o600})
const read=name=>fs.readFileSync(join(root,name))
const hashJSON=value=>hash(Buffer.from(JSON.stringify(value)))
const kid='prueba-1'
const role='e8_lector'
async function contenido(){
 const rows=(await q('select * from archivo.objetos order by id')).rows
 a.equal(rows.length,51)
 const access=(await q(`select relrowsecurity,has_table_privilege('e8_lector',oid,'select') lectura,
   has_table_privilege('e8_lector',oid,'insert,update,delete,truncate') escritura
   from pg_class where oid='archivo.objetos'::regclass`)).rows
 a.deepEqual(access,[{relrowsecurity:true,lectura:true,escritura:false}])
 const rules=(await q("select policyname,roles,qual from pg_policies where schemaname='archivo' and tablename='objetos'")).rows
 a.equal(rules.length,1)
 await q("set role e8_lector")
 try{
  a.equal((await q('select from archivo.objetos')).rowCount,0)
  await q("select set_config('e8.actor',$1,false)",[rows[0].titular])
  a.equal((await q('select from archivo.objetos')).rowCount,26)
 }finally{await q('reset role')}
 return {rows,firma:hashJSON({rows,access,rules})}
}
async function guardarCaja(){
 const u=randomUUID(),otro=randomUUID(),op=randomUUID()
 const files=[]
 await q(`create schema archivo;
 create table archivo.objetos(id int primary key,titular uuid not null,proveedor text not null,
 ruta text unique not null,version uuid not null,metadatos jsonb not null,huella text not null);
 grant usage on schema archivo to e8_lector;
 grant select on archivo.objetos to e8_lector;
 alter table archivo.objetos enable row level security;
 create policy titular on archivo.objetos for select to e8_lector
 using (titular=nullif(current_setting('e8.actor',true),'')::uuid);`)
 for(let i=0;i<51;i++){
  const provider=i%2?'storage':'r2',titular=i%2?otro:u
  const name='ensayo-'+i,bytes=randomBytes(83+i),version=randomUUID()
  const meta={tipo:'application/octet-stream',titular,protegida:true,compartida:i<5}
  await q('insert into archivo.objetos values($1,$2,$3,$4,$5,$6,$7)',[i,titular,provider,name,version,meta,hash(bytes)])
  files.push({owner:u,provider,name,bytes,version,meta,size:bytes.length,sha:hash(bytes)})
 }
 const {firma}=await contenido()
 const data=execFileSync('pg_dump',['--no-password','-Fc','-d','postgres'],{maxBuffer:1024*1024})
 files.push({provider:'postgres',name:'fixture.dump',owner:u,bytes:data,sha:hash(data),size:data.length})
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:3072})
 const key=createSecretKey(randomBytes(32))
 const {box,until}=vault(kid,new Map([[kid,key]])).encrypt(u,op,files,Date.now()+600000)
 // La identidad de la caja de laboratorio es independiente del titular de cada fila.
 a.equal(box.includes(data),false)
 write('caja',box)
 write('envoltura',envolver(kid,key,publicKey))
 write('manifiesto.json',JSON.stringify({u,op,firma,until,sha:hash(box),numero:files.length}))
 // Sólo en el ensayo. En custodia real nunca se incluye la clave junto al archivo.
 write('privada-efimera',privateKey.export({type:'pkcs8',format:'pem'}))
 console.log('R01 · copia lógica PG y 51 objetos ficticios cifrados. Clave de caja envuelta por separado.')
}
async function recuperar(){
 a.equal(fs.existsSync(join(root,'a/db/postmaster.pid')),false)
 const {u,op,firma,until,sha,numero}=JSON.parse(read('manifiesto.json'))
 const box=read('caja'),wrapped=read('envoltura')
 a.equal(hash(box),sha)
 const key=createPrivateKey(read('privada-efimera'))
 a.throws(()=>abrir('otro',wrapped,key),/CUSTODIA/)
 const keys=new Map([[kid,abrir(kid,wrapped,key)]])
 const abrirCaja=(b)=>vault(kid,keys).decrypt(u,op,{kid,until,box:b})
 const damaged=Buffer.from(box);damaged[damaged.length-1]^=1
 a.throws(()=>abrirCaja(damaged),/COPIA_INVALIDA/)
 a.equal((await q("select to_regnamespace('archivo') n")).rows[0].n,null)
 console.log('R02 · identificador de clave erróneo y caja alterada rechazados antes de restaurar')
 const items=abrirCaja(box)
 a.equal(items.length,numero)
 const dump=items.filter(x=>x.provider==='postgres')
 a.equal(dump.length,1)
 const files=new Map(items.filter(x=>x.provider!=='postgres').map(x=>[x.name,x]))
 a.equal(files.size,51)
 execFileSync('pg_restore',['--no-password','--single-transaction','--exit-on-error','-d','postgres'],{input:dump[0].bytes})
 const actual=await contenido()
 a.equal(actual.firma,firma)
 const providers={storage:new Map(),r2:new Map()}
 for(const r of actual.rows){
  const obj=files.get(r.ruta)
  a.equal(obj.provider,r.proveedor)
  a.equal(obj.version,r.version)
  a.deepEqual(obj.meta,r.metadatos)
  a.equal(obj.meta.titular,r.titular)
  a.equal(hash(obj.bytes),r.huella)
  const dst=providers[obj.provider]
  a.equal(dst.has(obj.name),false)
  dst.set(obj.name,Buffer.from(obj.bytes))
 }
 a.equal(providers.r2.size,26);a.equal(providers.storage.size,25)
 for(const r of actual.rows)a.equal(hash(providers[r.proveedor].get(r.ruta)),r.huella)
 console.log('R03 · clúster independiente. RLS, permisos, filas, versiones, metadatos y 51/51 huellas recuperadas.')
}
async function run(){
 await cliente.connect()
 const {rows}=await q("select inet_server_addr() is null and current_setting('listen_addresses')='' and current_setting('data_directory')=$1 ok",[join(host,'db')])
 a.equal(rows[0].ok,true)
 await q('create role '+role+' nologin')
 if(guardar)await guardarCaja()
 else await recuperar()
}
run().catch(e=>{console.error('FALLO DE RECUPERACIÓN',e.code||e.name,e.stack?.split('\n').find(l=>l.includes('respaldo.cjs')));process.exitCode=1}).finally(()=>cliente.end())
