const a=require('node:assert/strict')
const {generateKeyPairSync,createSecretKey,randomUUID,randomBytes}=require('node:crypto')
const {vault,hash}=require('../laboratorio/baja-cifrado.cjs')
const {envolver,abrir}=require('../laboratorio/baja-custodia.cjs')
const {cruzar}=require('../laboratorio/baja-inventario.cjs')
const {providers}=require('../laboratorio/baja-proveedores.cjs')

async function pruebas(){
 const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072})
 const owner=randomUUID(),op=randomUUID(),bytes=randomBytes(512)
 const key=createSecretKey(randomBytes(32))
 const wrapped=envolver('uno',key,publicKey)
 const original=vault('uno',new Map([['uno',key]]))
 const bundle=original.encrypt(owner,op,[{owner,size:bytes.length,bytes,sha:hash(bytes)}],Date.now()+60000)
 const nueva=createSecretKey(randomBytes(32))
 const fresh=vault('dos',new Map([['dos',nueva]]))
 a.throws(()=>fresh.decrypt(owner,op,bundle),/COPIA_INVALIDA/)
 a.throws(()=>abrir('dos',wrapped,privateKey),/CUSTODIA/)
 const altered=Buffer.from(wrapped);altered[5]^=1
 a.throws(()=>abrir('uno',altered,privateKey),/CUSTODIA/)
 const recovered=abrir('uno',wrapped,privateKey)
 const rotated=vault('dos',new Map([['dos',nueva],['uno',recovered]]))
 a.deepEqual(rotated.decrypt(owner,op,bundle)[0].bytes,bytes)
 const current=rotated.encrypt(owner,op,rotated.decrypt(owner,op,bundle),bundle.until)
 a.equal(current.kid,'dos')
 a.deepEqual(fresh.decrypt(owner,op,current)[0].bytes,bytes)
 console.log('E42 · custodia sintética, pérdida de acceso, recuperación y rotación OK')

 const tag=()=>hash(randomBytes(32))
 const u=tag(),v=tag(),c=tag()
 const obj={key:tag(),version:tag(),bytes:100,sha256:tag(),owner:u,pathOwner:u}
 const other={...obj,key:tag(),version:tag(),pathOwner:v}
 const unknown={...obj,key:tag(),version:tag(),owner:null,pathOwner:null,sha256:null}
 const first=[{cursor:null,objects:[obj],next:c},{cursor:c,objects:[other,unknown],next:null}]
 const input={first,second:structuredClone(first),scope:tag(),complete:true,
  references:[{actor:u,key:obj.key},{actor:v,key:obj.key},{actor:v,key:other.key},{actor:u,key:tag()}]}
 a.deepEqual(cruzar(input),{objetos:3,bytes:300,sinReferencia:1,referenciasSinArchivo:1,compartidos:1,
  sinTitular:1,rutaDiscrepante:1,referenciaAjena:2,sinHuella:1,duplicadosAdicionales:1})
 for(const mutate of [x=>x.second.pop(),x=>x.second[0].objects[0].version=tag(),x=>x.complete=false,
  x=>x.first[1].objects.push(x.first[0].objects[0]),x=>x.first[0].next=tag()]){
  const copy=structuredClone(input);mutate(copy)
  a.throws(()=>cruzar(copy),/INVENTARIO/)
 }
 console.log('E43 · cruce agregado, cursores truncados, duplicados, cambios simultáneos y referencias OK')

 // Si se crea una versión después del inventario, el proveedor debe rechazar la escritura.
 const modified=Buffer.from('nuevo')
 const r2={put:async(k,data,opts)=>{
  a.equal(opts.onlyIf.get('If-None-Match'),'*')
  return null
 }}
 const store=providers({r2,guard:async(u,op,fn)=>fn({drained:true,storage:true,r2:true,references:true,current:async()=>true}),
  restoreAsOwner:async(uid,file,data,opts)=>{
   a.equal(opts.upsert,false)
   return {error:'conflicto'}
  }})
 await store.exclusive(owner,async s=>{
  const x={bucket:'muro',name:owner+'/a.jpg',attributes:{custom:{owner},http:{contentType:'image/jpeg'}}}
  await a.rejects(()=>s.upload({...x,provider:'r2'},modified),/RESTAURACION/)
  a.equal((await s.upload({...x,provider:'storage'},modified)).error,'conflicto')
 },op)
 console.log('E44 · rechazo de sustitución concurrente en ambos adaptadores OK')
}
pruebas().catch(e=>{console.error(e.message);process.exitCode=1})
