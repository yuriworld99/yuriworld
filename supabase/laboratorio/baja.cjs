// E.1 · Orquestador de laboratorio. No contiene cliente privilegiado ni destino remoto.
// El proveedor debe excluir también escrituras de terceros mientras dure la reserva.
const {createHash}=require('node:crypto')
const hash=b=>createHash('sha256').update(b).digest('hex')
const check=(ok,code)=>{if(!ok)throw Error(code)}
const key=x=>[x.provider,x.bucket,x.name].join(':')
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

async function principal(auth,token,expected){
 const {data,error}=await auth.getUser(token)
 check(!error && uuid.test(expected) && data?.user?.id===expected,'IDENTIDAD')
 const verified=await auth.getClaims(token)
 const c=verified.data?.claims, now=Date.now()/1000
 check(!verified.error && c?.sub===expected && c.role==='authenticated' && c.exp>now &&
  Array.isArray(c.amr) && c.amr.some(m=>m.method==='password' && Number.isFinite(m.timestamp) &&
    m.timestamp<=now && now-m.timestamp<=300),'REAUTENTICAR')
}

async function inventory(store,uid){
 const {data,error}=await store.inventory(uid)
 check(!error && data?.storageComplete===true && data.r2Complete===true &&
  Array.isArray(data.objects),'INVENTARIO')
 const seen=new Set()
 let bytes=0
 for(const x of data.objects){
  check(['storage','r2'].includes(x.provider) && x.owner===uid && x.shared===false &&
   ['avatares','banners','muro','portadas'].includes(x.bucket) &&
   typeof x.name==='string' && x.name.startsWith(uid+'/') &&
   /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(x.name.slice(uid.length+1)) &&
   x.version && !seen.has(key(x)) && Number.isSafeInteger(x.size) && x.size>=0,'OBJETO_NO_VERIFICADO')
  seen.add(key(x));bytes+=x.size
 }
 check(bytes<=32*1024*1024 && seen.size<=200,'REVISION_MANUAL')
 return data.objects
}
async function read(store,x){
 const {data,error}=await store.download(x)
 check(!error && Buffer.isBuffer(data) && data.length===x.size,'LECTURA')
 return data
}
async function backup(store,uid){
 const files=[]
 for(const x of await inventory(store,uid)){
  const bytes=await read(store,x)
  files.push({provider:x.provider,bucket:x.bucket,name:x.name,version:x.version,
   owner:uid,size:x.size,mime:x.mime,sha:hash(bytes),encoded:bytes.toString('base64')})
 }
 return files
}
function verify(files){
 for(const x of files)check(hash(Buffer.from(x.encoded,'base64'))===x.sha,'COPIA_INVALIDA')
}
async function restore(store,uid,files){
 verify(files)
 const present=new Map((await inventory(store,uid)).map(x=>[key(x),x]))
 for(const x of files){
  const existing=present.get(key(x))
  if(existing){
   check(hash(await read(store,existing))===x.sha,'CAMBIO_EXTERNO')
   continue
  }
  const result=await store.upload(x,Buffer.from(x.encoded,'base64'),{upsert:false})
  check(!result.error && result.data?.path===x.name,'RESTAURACION')
 }
 const after=new Map((await inventory(store,uid)).map(x=>[key(x),x]))
 for(const x of files){
  const item=after.get(key(x))
  check(item && item.mime===x.mime && hash(await read(store,item))===x.sha,'RESTAURACION')
 }
}

// Cada trabajo se identifica por cuenta, no por una lista de rutas del navegador.
// El registro de recuperación sobrevive a la transacción SQL de baja.
async function baja({db,auth,store,token,expected,operation}){
 check(uuid.test(operation),'OPERACION')
 await principal(auth,token,expected)
 return db.exclusive(expected,async session=>{
  const earlier=await session.pending()
  check(!earlier,'RECUPERACION_PENDIENTE')
  try{await session.validate()}catch(e){e.preflight=true;throw e}
  return store.exclusive(expected,async storage=>{
   const files=await backup(storage,expected)
   await session.prepare(operation,files)
   const stored=await session.pending()
   check(stored?.operation===operation && stored.files.length===files.length,'COPIA_INVALIDA')
   verify(stored.files)
   check(stored.files.every((x,i)=>key(x)===key(files[i]) && x.sha===files[i].sha && x.owner===expected),'COPIA_INVALIDA')
   await principal(auth,token,expected)
   await session.validate()
   for(const x of files){
    // La reserva del proveedor y la versión deben seguir vigentes en remove.
    await storage.assertVersion(x)
    const result=x.provider==='storage'
      ? await storage.storage.from(x.bucket).remove([x.name])
      : await storage.removeR2(x)

    check(!result.error && Array.isArray(result.data) && result.data.length===1 &&
      result.data[0].name===x.name,'STORAGE')
   }
   check((await inventory(storage,expected)).length===0,'RESTOS')
   await principal(auth,token,expected)
   // La baja de Auth simulada, el perfil y el recibo comparten el mismo COMMIT.
   await session.finish(operation)
   await session.commit()
   return {status:'deleted',operation}
  })
 })
}
// Sólo para el operador. No expuesto a clientes. Ante COMMIT ambiguo consultar
// el recibo desde otra conexión antes de decidir si hace falta restaurar.
async function recuperar({db,store,uid,operation}){
 return db.exclusive(uid,async session=>{
  const row=await session.pending()
  if(!row){
   check(await session.done(operation),'SIN_REGISTRO')
   return 'CONFIRMADA'
  }
  check(row.operation===operation && await session.exists(),'REVISION_MANUAL')
  return store.exclusive(uid,async storage=>{
   await restore(storage,uid,row.files)
   await session.cancel(operation)
   await session.commit()
   return 'RESTAURADA'
  })
 })
}
module.exports={baja,recuperar}
