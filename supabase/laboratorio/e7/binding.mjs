// Entrada privada del candidato. Sólo recibe el servicio MOTOR del servidor.
// Nunca convertir la petición de usuario en una URL o un destino de reenvío.
import {WorkerEntrypoint} from 'cloudflare:workers'
async function llamar(env,accion,datos) {
  const respuesta=await env.MOTOR.fetch('https://motor.invalid/'+accion,{
    method:'POST',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(datos)
  })
  if(respuesta.status!==200 || respuesta.redirected ||
     respuesta.headers.get('Content-Type')!=='application/json')throw Error('SERVICIO_PRIVADO')
  return respuesta.json()
}
export default class Guard extends WorkerEntrypoint {
  async abrir({uid,op,key,bearer,sha256,size}){
    const r=await llamar(this.env,'abrir',{uid,op,key,bearer,sha256,size})
    if(r===null)return null
    if(r?.active!==true || r.uid!==uid || r.key!==key || r.op!==op ||
       !Number.isSafeInteger(r.until) || r.until<=Date.now())throw Error('RESERVA')
    return {uid,op,key,until:r.until,active:true}
  }
  async cerrar({uid,op,key,result,version}){
    if(result!=='stored' && result!=='collision')throw Error('ACUSE')
    return (await llamar(this.env,'cerrar',{uid,op,key,result,version}))===true
  }
}
