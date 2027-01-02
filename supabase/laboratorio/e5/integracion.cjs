'use strict'
// Capacidades inyectadas exclusivamente por el servidor. No se leen URLs del
// navegador, credenciales locales ni archivos de configuración.
const {crearGuard}=require('./guard.cjs')
const comprobar=ok=>{if(!ok)throw Error('LECTURA_NO_VERIFICADA')}
const largo=n=>Number.isSafeInteger(n)&&n>0&&n<=5242880

// Los adaptadores deben distinguir una ausencia confirmada (null) de errores.
function lecturaProveedor({r2,storage,inspect}){
 return async(canal,key)=>{
  if(canal==='r2'){
   const x=await r2.get(key)
   if(x===null)return null
   comprobar(x?.key===key && largo(x.size) && typeof x.version==='string' && x.version)
   const bytes=Buffer.from(await x.arrayBuffer())
   comprobar(bytes.length===x.size)
   return {key,version:x.version,owner:x.customMetadata?.owner,op:x.customMetadata?.operation,bytes}
  }
  comprobar(canal==='storage')
  const [bucket,...rest]=key.split('/'),name=rest.join('/')
  const first=await inspect.storageOne(bucket,name)
  if(first===null)return null
  comprobar(first?.id && first.version && first.owner_id && first.bucket_id===bucket && first.name===name &&
    (!first.owner || first.owner===first.owner_id) && largo(first.metadata?.size))
  const {data,error}=await storage.from(bucket).download(name)
  comprobar(!error && data?.size===first.metadata.size)
  const bytes=Buffer.from(await data.arrayBuffer())
  const last=await inspect.storageOne(bucket,name)
  comprobar(bytes.length===first.metadata.size && last?.id===first.id && last.version===first.version &&
   last.owner_id===first.owner_id && last.user_metadata?.operation===first.user_metadata?.operation)
  return {key,version:first.version,owner:first.owner_id,op:first.user_metadata?.operation,bytes}
 }
}

// Para el adaptador privado de baja/recuperación. La reserva de cuenta se mantiene
// en PostgreSQL aunque se pierda la conexión. Además se exige un drenaje externo.
// No se concede una reserva a partir del solo hecho de ser administrador.
function barreraRecuperacion({query,excluir}){
 return (uid,operation,run)=>excluir(uid,operation,async lease=>{
  const current=async()=>{
   if(await lease.current()!==true)return false
   const r=await query("select 1 from laboratorio.bajas where uid=$1 and operation=$2 "+
    "and estado in ('reservada','pendiente','autorizada') "+
    "and not exists(select from laboratorio.en_vuelo where uid=$1)",[uid,operation])
   return r.rowCount===1
  }
  if(lease.drained!==true || lease.storage!==true || lease.r2!==true || lease.references!==true ||
     !await current())throw Error('RESERVA')
  return run({...lease,current})
 })
}
function montar(config){
 const g=crearGuard({...config,leer:lecturaProveedor(config)})
 // El Worker recibe únicamente GUARD. Storage, conciliación y recuperación
 // permanecen detrás del servicio privado. La baja sigue desactivada.
 return Object.freeze({GUARD:g.worker,storage:g.storage,reconciliar:g.reconciliar,
  barrera:barreraRecuperacion({query:config.pool.query.bind(config.pool),excluir:config.excluir})})
}
module.exports={lecturaProveedor,barreraRecuperacion,montar}
