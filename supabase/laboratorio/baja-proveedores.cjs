// Adaptadores privados. El binding R2 no es una URL pública. Sin una reserva que
// cierre también las cargas directas y drene las anteriores, no se toca ningún objeto.
const assert=(ok,code='INVENTARIO')=>{if(!ok)throw Error(code)}
const path=x=>x.bucket+'/'+x.name
function providers({storage,r2,inspect,guard,restoreAsOwner,origins}){
 return {
  async exclusive(uid,fn,operation){
   return guard(uid,operation,async lease=>{
    const active=async()=>assert(await lease.current()===true,'RESERVA')
    assert(lease.drained===true && lease.storage===true && lease.r2===true && lease.references===true,'RESERVA')
    await active()
    const inventory=async(requested=uid,restorePaths=[])=>{
     assert(requested===uid && Array.isArray(restorePaths) && restorePaths.length<=200,'TITULAR')
     await active()
     const objects=[],seen=new Set()
     // Se busca también por propietario, no sólo por prefijo.
     let after=null
     do{
      const page=await inspect.storagePage(uid,after)
      assert(Array.isArray(page)&&page.length<=100)
      for(const x of page){
       assert(x.owner_id===uid && (!x.owner||x.owner===uid) && x.id && !seen.has(x.id),'TITULAR')
       seen.add(x.id)
       objects.push({provider:'storage',bucket:x.bucket_id,name:x.name,version:x.version,
        owner:x.owner_id,size:x.metadata?.size,mime:x.metadata?.mimetype,
        storageId:x.id,attributes:{cacheControl:x.metadata?.cacheControl??null,custom:x.user_metadata??null}})
      }
      assert(objects.length<=200,'REVISION_MANUAL')
      after=page.length===100?page.at(-1).id:null
     }while(after)
     // El prefijo por sí solo no permite detectar objetos desplazados ni antiguos.
     const cursors=new Set()
     let cursor
     do{
      const batch=await r2.list({cursor,limit:1000,include:['customMetadata','httpMetadata']})
      assert(typeof batch?.truncated==='boolean' && Array.isArray(batch.objects))
      for(const x of batch.objects){
       assert(typeof x.key==='string')
       const [bucket,...parts]=x.key.split('/')
       const owner=x.customMetadata?.owner
       if(owner!==uid && !parts.includes(uid) && bucket!==uid)continue
       assert(owner===uid && x.version && x.etag,'TITULAR')
       objects.push({provider:'r2',bucket,name:parts.join('/'),version:x.version,
        owner,size:x.size,mime:x.httpMetadata?.contentType,
        attributes:{http:x.httpMetadata,custom:x.customMetadata}})
       assert(objects.length<=200,'REVISION_MANUAL')
      }
      cursor=batch.truncated?batch.cursor:null
      assert(!batch.truncated || (typeof cursor==='string' && cursor && !cursors.has(cursor)))
      cursors.add(cursor)
      assert(cursors.size<=100,'REVISION_MANUAL')
     }while(cursor)
     const paths=new Set(objects.map(path)),shared=new Set()
     // Incluir el manifiesto completo ANTES de restaurar. Una clave ausente
     // puede conservar referencias de otras cuentas o mediante un alias.
     for(const x of restorePaths){
      assert(x.owner===uid && x.name.startsWith(uid+'/'),'TITULAR')
      paths.add(path(x))
     }
     const refs=await inspect.references()
     assert(refs.length<=20000,'REVISION_MANUAL')
     for(const {user_id,link} of refs){
      if(!link)continue
      let url
      try{url=new URL(link)}catch{throw Error('REFERENCIA')}
      const root=origins.get(url.origin)
      if(root===undefined){
       assert(!decodeURIComponent(url.pathname).includes(uid),'REFERENCIA')
       continue
      }
      let p=decodeURIComponent(url.pathname)
      // También se cotejan alias de entrega de Storage y del CDN.
      if(root && !p.startsWith(root)){
       if(p.includes(uid))throw Error('REFERENCIA')
       continue
      }
      p=p.slice(root.length).replace(/^\/+/, '')
      assert(!p.includes('%') && !p.includes('..') && !p.includes('\\'),'REFERENCIA')
      if(user_id!==uid && paths.has(p))shared.add(p)
      // Las portadas heredadas sin metadatos propios requieren atribución manual.
      if(user_id===uid && !p.startsWith(p.split('/')[0]+'/'+uid+'/'))throw Error('TITULAR')
     }
     assert(!restorePaths.some(x=>shared.has(path(x))),'OBJETO_NO_VERIFICADO')
     for(const x of objects)x.shared=shared.has(path(x))
     await active()
     return {data:{objects,storageComplete:true,r2Complete:true}}
    }
    async function assertVersion(x){
     await active()
     if(x.provider==='storage'){
      const latest=await inspect.storageOne(x.bucket,x.name)
      assert(latest?.id===x.storageId && latest.owner_id===uid && latest.version===x.version,'VERSION')
     }else{
      const latest=await r2.head(path(x))
      assert(latest?.version===x.version && latest.customMetadata?.owner===uid,'VERSION')
     }
    }
    return fn({
     inventory,assertVersion,assertExclusive:active,
     async download(x){
      await assertVersion(x)
      if(x.provider==='storage'){
       const {data,error}=await storage.from(x.bucket).download(x.name)
       assert(!error && data?.size===x.size,'LECTURA')
       return {data:Buffer.from(await data.arrayBuffer())}
      }
      const obj=await r2.get(path(x))
      assert(obj && obj.size===x.size && obj.version===x.version,'LECTURA')
      return {data:Buffer.from(await obj.arrayBuffer())}
     },
     storage:{from:bucket=>({remove:async names=>{
      await active()
      return storage.from(bucket).remove(names)
     }})},
     async removeR2(x){
      await assertVersion(x)
      // R2 delete devuelve void. Un error o la persistencia de la clave impiden confirmar.
      assert(await r2.delete(path(x))===undefined && await r2.head(path(x))===null,'STORAGE')
      return {data:[{name:x.name}]}
     },
     async upload(x,bytes){
      await active()
      if(x.provider==='storage'){
       // Una subida con service_role puede dejar owner_id nulo. Exigir al adaptador
       // un contexto del titular y comprobarlo de nuevo por catálogo.
       return restoreAsOwner(uid,x,bytes,{upsert:false})
      }
      const newObj=await r2.put(path(x),bytes,{onlyIf:new Headers({'If-None-Match':'*'}),
       httpMetadata:x.attributes.http,customMetadata:x.attributes.custom})
      assert(newObj?.key===path(x),'RESTAURACION')
      return {data:{path:x.name}}
     }
    })
   })
  }
 }
}

// Lecturas de catálogo del lado servidor. Nunca se ejecuta DML sobre storage.
function catalog(query){
 return {
  storagePage:async(uid,after)=>(await query(`select id,bucket_id,name,version,owner,owner_id,metadata,user_metadata
   from storage.objects where (owner=$1::uuid or owner_id=$1::text or split_part(name,'/',1)=$1::text)
    and ($2::uuid is null or id>$2) order by id limit 100`,[uid,after])).rows,
  // El LEFT JOIN produce una sola fila con los ocho campos nulos si no hay
  // objeto. Una lectura filtrada, antigua o incompleta no acredita ausencia.
  storageOne:async(bucket,name)=>{
   const r=await query(`select not pg_is_in_recovery()
    and not row_security_active('storage.objects'::regclass)
    and current_setting('transaction_isolation')='read committed' as scope_ok,
    o.id,o.bucket_id,o.name,o.version,o.owner,o.owner_id,o.metadata,o.user_metadata
    from (select 1) s left join storage.objects o on o.bucket_id=$1 and o.name=$2 limit 2`,[bucket,name])
   assert(r && !r.error && r.rowCount===1 && Array.isArray(r.rows) &&
    r.rows.length===1 && r.rows[0]?.scope_ok===true,'CATALOGO_INCIERTO')
   const {scope_ok,...obj}=r.rows[0]
   const campos=['id','bucket_id','name','version','owner','owner_id','metadata','user_metadata']
   assert(campos.every(k=>Object.hasOwn(obj,k) && obj[k]!==undefined),'CATALOGO_INCIERTO')
   if(campos.every(k=>obj[k]===null))return null
   assert(obj.id && obj.bucket_id===bucket && obj.name===name,'CATALOGO_INCIERTO')
   return obj
  },
  references:async()=>(await query(`select id user_id,unnest(array[avatar_url,banner_url]) link from public.profiles
    union all select user_id,unnest(array[imagen_url,rec_portada_url]||imagenes) from public.publicaciones
    union all select user_id,portada_url from public.recomendaciones
    union all select user_id,gif_url from public.respuestas
    union all select autor_id,portada_url from public.fanfic_historias limit 20001`)).rows
 }
}
module.exports={providers,catalog}
