// Punto de entrada de desarrollo para Request/Response. No carga variables de
// producción. SDK real con transporte inyectado y destino reservado .invalid.
const {createClient}=require('@supabase/supabase-js')
const {providers,catalog}=require('./baja-proveedores.cjs')
const {vault}=require('./baja-cifrado.cjs')
const db=require('./baja-pg.cjs')
const handle=require('./baja-http.cjs')
const {recuperar}=require('./baja.cjs')
const origin='https://baja.invalid'

module.exports=function servicio({fetchLocal,query,r2,guard,restoreAsOwner,kid,keys}){
 if(typeof fetchLocal!=='function')throw Error('TRANSPORTE_LOCAL')
 const client=createClient(origin,'solo-laboratorio',{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:async(url,init)=>{
   if(new URL(url).origin!==origin)throw Error('DESTINO')
   return fetchLocal(new Request(url,init))
  }}
 })
 // La reserva duradera y la del proveedor deben corresponder a la misma operación.
 const fenced=(uid,op,run)=>guard(uid,op,lease=>run({...lease,current:async()=>{
  if(await lease.current()!==true)return false
  const result=await query(`select from laboratorio.bajas where uid=$1 and operation=$2
   and estado in ('reservada','pendiente','autorizada')
   and not exists(select from laboratorio.en_vuelo where uid=$1)`,[uid,op])
  return result.rowCount===1
 }}))
 const store=providers({storage:client.storage,r2,inspect:catalog(query),guard:fenced,restoreAsOwner,
  origins:new Map([[origin,'/storage/v1/object/public/'],['https://cdn.invalid','/'],['https://bucket.invalid','/']])})
 const context={db,store,auth:client.auth,issuer:origin+'/auth/v1',vault:vault(kid,keys)}
 const reconcile=(uid,operation)=>recuperar({...context,uid,operation})
 return {
  // Registrar solamente este manejador en la ruta de cliente.
  request:request=>handle(request,context),
  // Capacidad exclusiva del operador. Nunca registrar como endpoint.
  reconcile,
  reconcileDue:()=>db.vencidas(query,reconcile)
 }
}
