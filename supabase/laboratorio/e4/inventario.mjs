// Operador local, fuera del Worker de cargas. Únicamente GET al listado de un bucket.
import {createHmac,createHash,randomBytes} from 'node:crypto'
import {readFile,stat} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {cruzar} from '../baja-inventario.cjs'

const check = ok => { if (!ok) throw Error('INVENTARIO_INCOMPLETO') }
const sha = text => createHash('sha256').update(text).digest('hex')
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const obj = x=>x && typeof x==='object' && !Array.isArray(x)
const isText = x=>typeof x==='string' && x.length>0
const total = a=>sha([...a].sort().join('\n'))
const bucket = 'yuriworld-img'
const MAX_PAGES=100,MAX_OBJECTS=100000
const canonical = x=>Array.isArray(x) ? x.map(canonical) : obj(x) ?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])) : x

export function soloLectura(account,token,transport) {
  check(typeof account==='string' && /^[a-f0-9]{32}$/.test(account))
  check(isText(token) && !/\s/.test(token))
  const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/r2/buckets/'+bucket+'/objects'
  return async cursor=>{
    const target=new URL(root)
    target.searchParams.set('per_page','1000')
    if (cursor!==null) target.searchParams.set('cursor',cursor)
    const result=await transport(target.toString(),{method:'GET',redirect:'error',
      signal:AbortSignal.timeout(15000),cache:'no-store',
      headers:{Authorization:'Bearer '+token,Accept:'application/json'}})
    check(result.status===200 && !result.redirected && result.headers.get('content-type')?.includes('application/json'))
    return result.json()
  }
}

async function recorrido(list,tag) {
  const pages=[],seen=new Set(),keys=new Set(),groups=new Map()
  let cursor=null,noMeta=0,claimed=0,divergent=0,irregular=0
  do {
    check(pages.length<MAX_PAGES && !seen.has(cursor))
    seen.add(cursor)
    const page=await list(cursor)
    const {success,errors,result,result_info:info}=page
    check(success===true && Array.isArray(errors) && !errors.length &&
      Array.isArray(result) && result.length<=1000 && obj(info))
    check(info.count===undefined || info.count===result.length)
    check(info.per_page===undefined || (Number.isSafeInteger(info.per_page) &&
      info.per_page>0 && info.per_page<=1000 && info.per_page>=result.length))
    check(info.total_count===undefined || (Number.isSafeInteger(info.total_count) && info.total_count>=0))
    check(!page.truncated && !page.next_cursor && !page.has_more && !page.cursor)
    check(!info.page && !info.total_pages && !info.next && !info.has_next_page)
    check(!info.cursors && !info.delimited_prefixes && !info.next_cursor)
    const next=info.cursor==='' || info.cursor===undefined ? null : info.cursor
    check(next===null || (isText(next) && next.length<8192))
    for(const flag of ['truncated','is_truncated','has_more']) {
      if (info[flag]!==undefined) check(info[flag]===(next!==null))
    }
    // Rechazar un final ambiguo exactamente al límite de página.
    if(next===null) check(info.truncated===false || info.is_truncated===false ||
      info.has_more===false || info.total_count===keys.size+result.length ||
      (info.count===result.length && result.length<(info.per_page??1000)))
    const objects=[]
    for (const raw of result) {
      check(obj(raw) && isText(raw.key) && Buffer.byteLength(raw.key)<=1024 &&
        Number.isSafeInteger(raw.size) && raw.size>=0 && isText(raw.etag) &&
        isText(raw.last_modified) && Number.isFinite(Date.parse(raw.last_modified)) &&
        (raw.custom_metadata==null || obj(raw.custom_metadata)) &&
        (raw.http_metadata==null || obj(raw.http_metadata)))
      const keyHash=sha(raw.key)
      check(!keys.has(keyHash) && keys.size<MAX_OBJECTS)
      keys.add(keyHash)
      const parts=raw.key.split('/')
      const group=['avatares','banners','muro','portadas'].includes(parts[0])? parts[0]:'otra'
      if(!groups.has(group)) groups.set(group,[])
      groups.get(group).push(keyHash)
      const pathOwner=uuid.test(parts[1])?parts[1]:null
      if(group==='otra' || parts.length!==3 || !pathOwner || !/^[\w-]+\.(jpg|jpeg|gif|png|webp|avif)$/.test(parts[2])) irregular++
      const owner=raw.custom_metadata?.owner
      if(typeof owner==='string' && uuid.test(owner)){
        claimed++
        if(pathOwner!==owner) divergent++
      } else noMeta++
      // Ni owner declarado, ni ETag, ni ruta son prueba de autoría o de contenido.
      objects.push({key:tag('key',raw.key),bytes:raw.size,version:tag('meta',JSON.stringify(canonical(raw))),
        owner:null,pathOwner:pathOwner?tag('uid',pathOwner):null,sha256:null})
    }
    if(next===null && info.total_count!==undefined)check(info.total_count===keys.size)
    pages.push({cursor:cursor===null?null:tag('page',cursor),next:next===null?null:tag('page',next),objects})
    cursor=next
  }while(cursor!==null)
  const folders=Object.fromEntries([...groups].map(([k,v])=>[k,{cantidad:v.length,huellaRutas:total(v)}]))
  return {pages, keys, summary:{carpetas:folders,huellaRutas:total(keys),rutasAtipicas:irregular,
    titularDeclarado:claimed,sinTitularDeclarado:noMeta,declaranteDifiereRuta:divergent}}
}

export async function inventariar(list, corte=null) {
  const secret=randomBytes(32)
  const tag=(space,s)=>createHmac('sha256',secret).update(space+'\0'+s).digest('hex')
  try {
    const start=await recorrido(list,tag)
    const pg=corte?await corte():null
    const hex=x=>isText(x) && /^[a-f0-9]{64}$/.test(x)
    let comparison=null
    if(corte) {
      check(obj(pg) && pg.origen==='yw-img-r2-v2' && pg.total===pg.rutas?.length &&
        pg.total>0 && pg.total<=20000 && pg.dudosas===0 && hex(pg.huella))
      const keys=new Set()
      let comunes=0,compartidas=0,compartidasPresentes=0
      for(const {huella,actores} of pg.rutas) {
        check(hex(huella) && !keys.has(huella) && Number.isSafeInteger(actores) && actores>0)
        keys.add(huella)
        if(start.keys.has(huella)) comunes++
        if(actores>1) {compartidas++; if(start.keys.has(huella)) compartidasPresentes++}
      }
      check(total(keys)===pg.huella)
      comparison={rutasPostgres:keys.size,comunes,soloEnReferencias:keys.size-comunes,
        sinReferenciaEnEsteCorte:start.keys.size-comunes,compartidas,compartidasPresentes}
    }
    const end=await recorrido(list,tag)
    // Reutilizar E.3 para verificar dos conjuntos completos, sin inventar actores.
    const verified=cruzar({scope:tag('scope',bucket),complete:true,first:start.pages,
      second:end.pages,references:[]})
    return {objetos:verified.objetos,bytes:verified.bytes,paginas:[start.pages.length,end.pages.length],
      ...end.summary,cruce:comparison,titularidadVerificada:false,contenidoVerificado:false,
      autorizaBorrado:false}
  } finally {secret.fill(0)}
}

async function archivo(path){
  const info=await stat(path)
  check(info.isFile() && info.size>0 && info.size<8*1024*1024)
  const res=JSON.parse(await readFile(path,'utf8'))
  if(Array.isArray(res)){check(res.length===1);return res[0].corte}
  return res.corte??res
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    check(process.argv[2]==='--solo-lectura' && [3,4].includes(process.argv.length))
    const list=soloLectura(process.env.YW_CF_ACCOUNT,process.env.YW_CF_READ_ONLY,fetch)
    const report=await inventariar(list,process.argv[3]?()=>archivo(process.argv[3]):null)
    console.log(JSON.stringify(report,null,2))
  }catch{
    console.error('Sin inventario verificable. Revisar autorización de lectura, corte, paginación o cambios entre lecturas. No se informa un resultado parcial.')
    process.exitCode=1
  }
}
