// E.2 · Coordinador privado de desarrollo. Las capacidades provienen del servidor.
const {hash}=require('./baja-cifrado.cjs')
const check=(ok,code)=>{if(!ok)throw Error(code)}
const key=x=>[x.provider,x.bucket,x.name].join(':')
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

async function principal(auth,token,expected,issuer){
 const {data,error}=await auth.getUser(token)
 check(!error && uuid.test(expected) && data?.user?.id===expected && !data.user.is_anonymous,'IDENTIDAD')
 const verified=await auth.getClaims(token)
 const c=verified.data?.claims, now=Date.now()/1000
 check(!verified.error && issuer && c?.iss===issuer && c.sub===expected &&
  c.aud==='authenticated' && c.role==='authenticated' && !c.is_anonymous &&
  Number.isFinite(c.exp) && c.exp>now && uuid.test(c.session_id) &&
  ['aal1','aal2'].includes(c.aal) && Array.isArray(c.amr) &&
  c.amr.some(m=>m.method==='password' && Number.isFinite(m.timestamp) &&
    m.timestamp<=now && now-m.timestamp<=300),'REAUTENTICAR')
 return c
}

async function inventory(store,uid,restorePaths=[]){
 const {data,error}=await store.inventory(uid,restorePaths)
 check(!error && data?.storageComplete===true && data.r2Complete===true &&
  Array.isArray(data.objects),'INVENTARIO')
 const seen=new Set()
 let bytes=0
 for(const x of data.objects){
  check(['storage','r2'].includes(x.provider) && x.owner===uid && x.shared===false &&
   ['avatares','banners','muro','portadas'].includes(x.bucket) &&
   typeof x.name==='string' && x.name.startsWith(uid+'/') &&
   /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(x.name.slice(uid.length+1)) &&
   typeof x.mime==='string' && /^image\/(jpeg|png|gif|webp|avif)$/.test(x.mime) &&
   x.version && !seen.has(key(x)) && Number.isSafeInteger(x.size) && x.size>=0,'OBJETO_NO_VERIFICADO')
  seen.add(key(x));bytes+=x.size
 }
 check(bytes<=32*1024*1024 && seen.size<=200,'REVISION_MANUAL')
 return data.objects
}
async function read(store,x){
 const {data,error}=await store.download(x)
 check(!error && Buffer.isBuffer(data) && data.length===x.size,'LECTURA')
 return Buffer.from(data)
}
async function backup(store,uid){
 const files=[]
 for(const x of await inventory(store,uid)){
  const bytes=await read(store,x)
  files.push({provider:x.provider,bucket:x.bucket,name:x.name,version:x.version,
   owner:uid,storageId:x.storageId,size:x.size,mime:x.mime,attributes:x.attributes,sha:hash(bytes),bytes})
 }
 return files
}
async function restore(store,uid,files){
 const present=new Map((await inventory(store,uid,files)).map(x=>[key(x),x]))
 for(const x of files){
  const existing=present.get(key(x))
  if(existing){
   check(hash(await read(store,existing))===x.sha,'CAMBIO_EXTERNO')
   check(existing.mime===x.mime,'METADATOS')
   if(x.attributes)check(require('node:util').isDeepStrictEqual(existing.attributes,x.attributes),'METADATOS')
  }
 }
 // Sólo después de haber comprobado TODOS los destinos y sus referencias.
 for(const x of files){
  if(present.has(key(x)))continue
  const result=await store.upload(x,x.bytes,{upsert:false})
  check(!result.error && result.data?.path===x.name,'RESTAURACION')
 }
 const after=new Map((await inventory(store,uid)).map(x=>[key(x),x]))
 for(const x of files){
  const item=after.get(key(x))
  check(item && item.mime===x.mime && hash(await read(store,item))===x.sha,'RESTAURACION')
  if(x.attributes)check(require('node:util').isDeepStrictEqual(item.attributes,x.attributes),'METADATOS')
 }
}

// Las operaciones externas nunca comparten una transacción larga con PostgreSQL.
async function baja({db,auth,issuer,vault,store,token,expected,operation}){
 check(uuid.test(operation)&&uuid.test(expected)&&token,'OPERACION')
 const authenticate=()=>principal(auth,token,expected,issuer)
 const first=await authenticate()
 return db.exclusive(expected,async session=>{
  const verify=async(c=undefined)=>{
   c=c||await authenticate()
   check(c.session_id===first.session_id && await session.active(c.session_id,c.aal),'SESION')
  }
  await verify(first)
  check(!await session.pending(),'RECUPERACION_PENDIENTE')
  if(!await session.enabled())return {status:'assisted',operation}
  try{await session.validate()}catch(e){e.preflight=true;throw e}
  const reservation=await session.reserve(operation)
  try{
   return await store.exclusive(expected,async storage=>{
    const files=await backup(storage,expected)
    const encrypted=vault.encrypt(expected,operation,files,reservation.until)
    await session.prepare(operation,encrypted)
    const stored=await session.pending()
    check(stored?.operation===operation && stored.estado==='pendiente','COPIA_INVALIDA')
    const copy=vault.decrypt(expected,operation,{...stored,box:stored.files})
    check(copy.length===files.length && copy.every((x,i)=>key(x)===key(files[i]) &&
      x.sha===files[i].sha && x.version===files[i].version),'COPIA_INVALIDA')
    for(const x of [...copy,...files])x.bytes.fill(0)
    await verify()
    await session.validate()
    for(const x of files){
     await session.live(operation)
     await storage.assertVersion(x)
     const result=x.provider==='storage'
       ? await storage.storage.from(x.bucket).remove([x.name])
       : await storage.removeR2(x)
     check(!result.error && Array.isArray(result.data) && result.data.length===1 &&
       result.data[0].name===x.name,'STORAGE')
    }
    check((await inventory(storage,expected)).length===0,'RESTOS')
    await verify()
    await session.validate()
    await session.live(operation)
    await storage.assertExclusive()
    const out=await auth.admin.signOut(token,'global')
    check(out && out.error===null,'REVOCACION')
    await storage.assertExclusive()
    await session.arm(operation)
    const deleted=await auth.admin.deleteUser(expected,false)
    check(!deleted.error && deleted.data?.user?.id===expected && await session.done(operation),'CONFIRMACION')
    return {status:'deleted',operation}
   },operation)
  }catch(e){
   // Sólo se libera automáticamente si ni siquiera se preparó una retirada.
   const row=await session.pending()
   if(row?.operation===operation && row.estado==='reservada')await session.cancel(operation)
   throw e
  }
 })
}

// Sólo operador, tras drenar las operaciones en vuelo. Nunca reenvía deleteUser.
async function recuperar({db,store,vault,uid,operation}){
 check(uuid.test(uid)&&uuid.test(operation),'OPERACION')
 return db.exclusive(uid,async session=>{
  if(await session.done(operation))return 'CONFIRMADA'
  const row=await session.disarm(operation)
  if(row.estado==='reservada'){await session.cancel(operation);return 'RESTAURADA'}
  const files=vault.decrypt(uid,operation,{...row,box:row.files})
  return store.exclusive(uid,async storage=>{
   try{await restore(storage,uid,files)}finally{for(const x of files)x.bytes.fill(0)}
   await storage.assertExclusive()
   await session.cancel(operation)
   return 'RESTAURADA'
  },operation)
 })
}
module.exports={baja,recuperar}
