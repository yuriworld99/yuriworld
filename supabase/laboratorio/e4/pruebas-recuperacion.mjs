// Sólo Map y claves efímeras. No hay endpoints, SDK ni posibilidad de eliminar cuentas.
import {test} from 'node:test'
import a from 'node:assert/strict'
import {randomUUID,createSecretKey,randomBytes} from 'node:crypto'
import {vault} from '../baja-cifrado.cjs'
import {providers} from '../baja-proveedores.cjs'
import {recuperar} from '../baja.cjs'
import {uid,otro,img,hash} from './dobles.mjs'
globalThis.fetch=async()=>{throw Error('Red deshabilitada')}

function escenario() {
 const op=randomUUID(), caja=vault('demo',new Map([['demo',createSecretKey(randomBytes(32))]]))
 const bytes=img('jpg'), nombres=[1,2].map(n=>'muro/'+uid+'/170000000000'+n+'.jpg')
 const inicial=nombres.map(k=>({key:k,version:randomUUID(),bytes,etag:'ficticio',
   size:bytes.length,httpMetadata:{contentType:'image/jpeg'},customMetadata:{owner:uid}}))
 const local=new Map(inicial.map(item=>[item.key,item]))
 const eventos=[], refs=[]
 const s={local,nombres,refs,eventos,activa:true,interrumpir:false}
 const r2={
  list:async()=>({objects:[...local.values()],truncated:false}),
  head:async k=>local.get(k)??null,
  get:async k=>({...local.get(k),arrayBuffer:async()=>local.get(k).bytes}),
  delete:async k=>{eventos.push('retiro');local.delete(k)},
  put:async(k,body,opts)=>{
   eventos.push('intento')
   a.equal(opts.onlyIf.get('If-None-Match'),'*')
   if(local.has(k))return null
   const restored={key:k,size:body.length,bytes:Buffer.from(body),etag:'ficticio',
      version:randomUUID(),customMetadata:opts.customMetadata,httpMetadata:opts.httpMetadata}
   local.set(k,restored)
   if(s.interrumpir)throw Error('ACK_PERDIDO')
   return restored
  }
 }
 const store=providers({r2,inspect:{storagePage:async()=>[],references:async()=>refs},
   origins:new Map([['https://cdn.invalid','/'],['https://storage.invalid','/storage/v1/object/public/']]),
   guard:async(u,id,run)=>run({drained:true,r2:true,storage:true,references:true,
    current:async()=>u===uid && id===op && s.activa})})
 let saved
 const db={exclusive:async(u,fn)=>fn({
   done:async()=>false,disarm:async id=>{
    a.equal(u,uid);a.equal(id,op);a.ok(saved)
    return {estado:'pendiente',files:saved.box,...saved}
   },
   cancel:async()=>{eventos.push('cancelar');saved=null}
 })}
 // Prueba de contrato del operador. No se exporta ni se llama desde el Worker.
 s.retirar=async()=>store.exclusive(uid,async adapter=>{
  const list=(await adapter.inventory(uid)).data.objects
  a.equal(list.length,2)
  if(list.some(x=>x.shared||x.owner!==uid)) throw Error('BLOQUEADA')
  const copy=[]
  for(const x of list) {
    const {data}=await adapter.download(x)
    copy.push({...x,sha:hash(data),bytes:Buffer.from(data)})
  }
  saved=caja.encrypt(uid,op,copy,Date.now()+60000)
  if(s.alterar)saved.box[90]^=1
  const verified=caja.decrypt(uid,op,saved)
  a.deepEqual(verified,copy);eventos.push('verificada')
  if(s.cambio)local.get(nombres[0]).version=randomUUID()
  if(s.suspender)s.activa=false
  for(const file of list)await adapter.removeR2(file)
 },op)
 s.recuperar=()=>recuperar({db,uid,operation:op,store,vault:caja})
 return s
}

test('R01 · referencia de otro titular o propietario ausente impide la retirada',async()=>{
 for(const fuera of [false,true]){
   const s=escenario()
   if(fuera)s.refs.push({user_id:otro,link:'https://cdn.invalid/'+s.nombres[1]})
   else delete s.local.get(s.nombres[1]).customMetadata.owner
   await a.rejects(s.retirar,/BLOQUEADA|TITULAR/)
   a.equal(s.local.size,2);a.deepEqual(s.eventos,[])
 }
})
test('R02 · corrupción, cambio de versión y pérdida de reserva antes de retirar',async()=>{
 for(const [modo,error] of [['alterar',/COPIA_INVALIDA/],['cambio',/VERSION/],['suspender',/RESERVA/]]){
   const s=escenario();s[modo]=true
   await a.rejects(s.retirar,error);a.equal(s.local.size,2)
   a.equal(s.eventos.includes('retiro'),false)
 }
})
test('R03 · una referencia al segundo archivo ausente bloquea todo el lote antes del primer PUT',async()=>{
 const s=escenario();await s.retirar()
 a.deepEqual(s.eventos,['verificada','retiro','retiro']);a.equal(s.local.size,0)
 s.refs.push({user_id:otro,link:'https://storage.invalid/storage/v1/object/public/'+s.nombres[1]+'?v=1'})
 await a.rejects(s.recuperar,/OBJETO_NO_VERIFICADO/)
 a.equal(s.local.size,0);a.equal(s.eventos.includes('intento'),false)
 s.refs.length=0
 a.equal(await s.recuperar(),'RESTAURADA');a.equal(s.local.size,2)
})
test('R04 · un objeto posterior con metadatos distintos impide restauración parcial',async()=>{
 const s=escenario(),newer=structuredClone(s.local.get(s.nombres[1]))
 newer.version=randomUUID();newer.httpMetadata.cacheControl='no-store'
 await s.retirar();s.local.set(newer.key,newer)
 await a.rejects(s.recuperar,/METADATOS/)
 a.strictEqual(s.local.get(newer.key),newer)
 a.equal(s.local.size,1);a.equal(s.eventos.includes('intento'),false)
})
test('R05 · reanudación tras acuse perdido sin repetir la primera escritura',async()=>{
 const s=escenario();await s.retirar()
 s.interrumpir=true
 await a.rejects(s.recuperar,/ACK_PERDIDO/);a.equal(s.local.size,1)
 const anterior=s.local.get(s.nombres[0])
 s.interrumpir=false
 a.equal(await s.recuperar(),'RESTAURADA')
 a.strictEqual(s.local.get(s.nombres[0]),anterior)
 a.equal(s.eventos.filter(x=>x==='intento').length,2)
 a.equal(s.local.size,2)
})
