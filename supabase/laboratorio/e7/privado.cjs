'use strict'
// Laboratorio. El servidor entrega capacidades separadas. Ninguna ruta pública,
// ninguna baja de identidad, ninguna operación de eliminación de archivos.
const {hash}=require('../baja-cifrado.cjs')
const {montar}=require('../e5/integracion.cjs')
const {providers}=require('../baja-proveedores.cjs')
const {recuperar}=require('../baja.cjs')
const db=require('../baja-pg.cjs')
const requireOk=(x,code)=>{if(!x)throw Error(code)}
const conteos={compartidas:5,discrepanciaStorage:14,discrepanciaRuta:1,historicas:9,sinReferencia:22}
const hex=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x)
const sha=s=>hash(Buffer.from(s,'utf8'))
function verificar(grupos,ancla){
 requireOk(grupos && Object.keys(grupos).length===5 && hex(ancla),'MANIFIESTO')
 const lista=[]
 for(const [k,n] of Object.entries(conteos)){
  const g=grupos[k]
  requireOk(Array.isArray(g)&&g.length===n&&g.every(hex),'MANIFIESTO')
  lista.push(...g)
 }
 const ids=new Set(lista)
 requireOk(ids.size===51 && sha(lista.sort().join('\n'))===ancla,'MANIFIESTO')
 // La lista queda copiada en el proceso. Nunca se aceptan huellas desde el cliente.
 return Object.freeze({total:ids.size,contiene:h=>ids.has(h),proteger:key=>{
  requireOk(typeof key==='string' && /^(avatares|banners|portadas|muro)\/[a-f0-9-]{36}\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(key),'RUTA')
  requireOk(!ids.has(sha(key)),'PROTEGIDA')
 }})
}

async function preparar(config,{grupos,ancla,caja}){
 const filtro=verificar(grupos,ancla)
 const {pool,issuer,storage,r2,inspect,restoreAsOwner,origins}=config
 requireOk(/^https:\/\/[a-z0-9.-]+\.invalid\/auth\/v1$/.test(issuer) &&
   /^\/tmp\/ff9\.[a-zA-Z0-9]{8}$/.test(pool?.options?.host??process.env.PGHOST??'') &&
   (pool.options.database??process.env.PGDATABASE)==='etapa45','SOLO_LAB')
 const result=await pool.query(`select inet_server_addr() is null and current_setting('listen_addresses')=''
   and current_database()='etapa45' and not laboratorio.disponible() and
   to_regclass('auth.users_ficticios') is not null and
   exists(select from pg_trigger where tgrelid='laboratorio.guard_cargas'::regclass
    and tgname='control_e7' and tgenabled in ('O','A')) and
   exists(select from laboratorio.transicion where ancla=$1) as ok`,[ancla])
 requireOk(result.rows[0]?.ok===true,'SOLO_LAB')
 const motor=montar({...config,ancla})
 // Sólo el binding interno recibe este objeto. No aceptar canal, titular alternativo
 // ni estados de operador en el cuerpo de una petición de navegador.
 const canal=backend=>Object.freeze({
  async abrir(m){
   const {bearer,uid,op,key,sha256,size}=m
   filtro.proteger(key)
   const res=await backend.abrir({bearer,uid,op,key,sha256,size})
   return res && Object.freeze({active:res.active,op:res.op,key:res.key,uid:res.uid,until:res.until})
  },
  async cerrar({op,uid,key,result,version}){
   filtro.proteger(key)
   requireOk(result==='collision'||result==='stored','ACUSE')
   return backend.cerrar({op,uid,key,result,version})
  }
 })
 // No exponer el adaptador de proveedores al Worker. Verificar el manifiesto
 // completo antes de la primera restauración y cada destino antes de escribir.
 const base=providers({storage,r2,inspect,restoreAsOwner,origins,guard:motor.barrera})
 function destino(x){
  requireOk(x && ['storage','r2'].includes(x.provider),'PROVEEDOR')
  filtro.proteger(x.bucket+'/'+x.name)
 }
 const store={exclusive:(uid,fn,op)=>base.exclusive(uid,io=>fn({
  inventory:async(u,files=[])=>{
   for(const x of files)destino(x)
   const r=await io.inventory(u,files)
   for(const x of r.data.objects)destino(x)
   return r
  },
  assertExclusive:io.assertExclusive,
  download:io.download,
  upload:async(x,b,opts)=>{
   destino(x)
   requireOk(x.owner===uid && x.name.startsWith(uid+'/') && opts?.upsert===false,'TITULAR')
   return io.upload(x,b,opts)
  }
 }),op)}
 const operador=Object.freeze({
  reconciliar:async(uid,op)=>{
   const r=await pool.query('select clave from laboratorio.guard_cargas where uid=$1 and id=$2',[uid,op])
   requireOk(r.rowCount===1,'OPERACION')
   filtro.proteger(r.rows[0].clave)
   return motor.reconciliar(uid,op)
  },
  restaurar:(uid,operation)=>recuperar({uid,operation,db,store,vault:caja})
 })
 return Object.freeze({GUARD:canal(motor.GUARD),storage:canal(motor.storage),operador})
}
module.exports={preparar,verificar}
