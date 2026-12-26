// Operador privado. Los dos cortes se obtienen con e4/corte.sql desde un
// adaptador autorizado de sólo lectura, nunca desde una ruta HTTP de usuario.
import {inventariar} from '../e4/inventario.mjs'
import {createHash} from 'node:crypto'
const ok=x=>{if(!x)throw Error('CORTE_INCONSISTENTE')}
const sha=x=>createHash('sha256').update(x).digest('hex')
function firma(c){
 ok(c && c.origen==='yw-img-r2-v2' && c.dudosas===0 && Array.isArray(c.rutas) &&
  c.total>0 && c.total<=20000 && c.rutas.length===c.total && Number.isFinite(Date.parse(c.momento)))
 const campos=['referencias','directasR2','soloFuentesAdicionales','sinActorDeCarpeta','compartidas']
 for(const k of campos)ok(Number.isSafeInteger(c[k])&&c[k]>=0)
 ok(c.referencias>=c.total && c.directasR2<=c.referencias &&
  c.soloFuentesAdicionales<=c.total && c.sinActorDeCarpeta<=c.total)
 const rutas=c.rutas.map(x=>{
  ok(/^[a-f0-9]{64}$/.test(x?.huella)&&Number.isSafeInteger(x.actores)&&x.actores>0)
  return x.huella+':'+x.actores
 }).sort()
 ok(c.compartidas===c.rutas.filter(x=>x.actores>1).length)
 ok(c.rutas.reduce((s,x)=>s+x.actores,0)<=c.referencias)
 return sha(JSON.stringify([c.huella,...campos.map(k=>c[k]),rutas]))
}
export async function conciliar(listar,cortar){
 const primero=await cortar(),inicial=firma(primero)
 // El inventario E.4 compara dos recorridos completos (incluida la versión
 // derivada de los metadatos). También se comprueba PostgreSQL entre ambos.
 const resultado=await inventariar(listar,async()=>{
  const medio=await cortar()
  ok(firma(medio)===inicial && Date.parse(medio.momento)>=Date.parse(primero.momento))
  return medio
 })
 const ultimo=await cortar()
 ok(firma(ultimo)===inicial && Date.parse(ultimo.momento)>=Date.parse(primero.momento))
 return {...resultado,corte:{inicio:primero.momento,fin:ultimo.momento,
   huella:ultimo.huella,sinActorDeCarpeta:ultimo.sinActorDeCarpeta,
   soloFuentesAdicionales:ultimo.soloFuentesAdicionales},
   autorizadoParaRetirar:false}
}
