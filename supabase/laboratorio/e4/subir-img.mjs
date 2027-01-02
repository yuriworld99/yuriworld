// E.4. Candidato sin rutas de mantenimiento ni disparadores. No incluye configuración de despliegue.
const ORIGENES = new Set(['https://yuriworld99.github.io','https://www.yuriworld.org','https://yuriworld.org'])
const PUBLICO = 'https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev/'
const SUPABASE = 'https://ifgattjcckprijvpfypw.supabase.co/auth/v1/user'
const MAX = 5 * 1024 * 1024
const PATH = /^\/(avatares|banners|muro|portadas)\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/(\d{13}(?:-[a-z0-9]{1,16})?)\.(jpg|png|webp|gif)$/
const MIME = { jpg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif' }

class Rechazo extends Error {
  constructor(status) { super('Solicitud rechazada'); this.status = status }
}
function exigir(ok, status) { if (!ok) throw new Rechazo(status) }

function responder(status, origin, key) {
  const headers = new Headers({'Cache-Control':'no-store', 'Vary':'Origin',
    'X-Content-Type-Options':'nosniff', 'Allow':'OPTIONS, PUT'})
  if (ORIGENES.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Methods','PUT')
    headers.set('Access-Control-Allow-Headers','Authorization, Content-Type')
  }
  if (status===200 && key) {
    headers.set('Content-Type','application/json')
    // Los clientes nuevos distinguen un acuse coordinado del Worker anterior.
    headers.set('X-YW-Upload','guard-v1')
    headers.set('Access-Control-Expose-Headers','X-YW-Upload')
    return new Response(JSON.stringify({ok:true,url:PUBLICO+key.split('/').map(encodeURIComponent).join('/')}),{status,headers})
  }
  return new Response(null, {status, headers})
}

export function verificarSupabase(publicable, transporte) {
  // La URL es constante. El cliente no puede elegir ni el emisor ni la clave.
  exigir(/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicable), 503)
  return async bearer => {
    const r = await transporte(SUPABASE, {method:'GET', redirect:'error',
      signal:AbortSignal.timeout(5000), cache:'no-store',
      headers:{apikey:publicable, Authorization:bearer}})
    exigir(!r.redirected && r.status === 200, [401,403].includes(r.status) ? 401 : 503)
    const u = await r.json()
    exigir(typeof u?.id === 'string' && u.role === 'authenticated' &&
      u.aud === 'authenticated' && u.is_anonymous === false && !u.deleted_at, 401)
    return u.id
  }
}

async function leer(req) {
  const length = req.headers.get('Content-Length')
  exigir(length === null || (/^[0-9]+$/.test(length) && Number(length) <= MAX),413)
  exigir(req.body && !req.headers.has('Content-Encoding'),415)
  const reader = req.body.getReader()
  const output = new Uint8Array(length === null ? MAX : Number(length))
  let n = 0
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) break
      if (n + value.byteLength > output.length) {
        void reader.cancel().catch(()=>{})
        throw new Rechazo(413)
      }
      output.set(value,n)
      n += value.length
    }
  } finally { reader.releaseLock() }
  exigir(length === null || n === output.length, 400)
  return output.subarray(0,n)
}

// Comprobación estructural acotada. No sustituye la decodificación completa ni el saneamiento.
function imagen(b,ext) {
  const at = (i,s) => [...s].every((c,j)=>b[i+j]===c.charCodeAt(0))
  const view = new DataView(b.buffer,b.byteOffset,b.byteLength)
  const n = b.length
  const dim = (w,h) => w>0 && h>0 && w<=16384 && h<=16384 && w*h<=40000000
  if (n<24) return false
  if (ext==='gif') return (at(0,'GIF89a')||at(0,'GIF87a')) && b[n-1]===59 &&
    dim(view.getUint16(6,true),view.getUint16(8,true)) && b.indexOf(44,13)!==-1
  if (ext==='png') return n>=57 && at(0,'\x89PNG\r\n\x1a\n') &&
    view.getUint32(8)===13 && at(12,'IHDR') && dim(view.getUint32(16),view.getUint32(20)) &&
    at(n-12,'\0\0\0\0IEND\xaeB\x60\x82')
  if (ext==='webp') {
    if (n<30 || !at(0,'RIFF') || !at(8,'WEBP') || view.getUint32(4,true)!==n-8 ||
        view.getUint32(16,true)>n-20) return false
    if (at(12,'VP8 ')) return at(23,'\x9d\x01\x2a') &&
      dim(view.getUint16(26,true)&16383,view.getUint16(28,true)&16383)
    if (at(12,'VP8L') && b[20]===47) {
      const v=view.getUint32(21,true)
      return dim(1+(v&16383),1+((v>>>14)&16383))
    }
    return at(12,'VP8X') && n>38 && dim(1+(view.getUint32(24,true)&16777215),
      1+(view.getUint32(26,true)>>>8))
  }
  if (ext!=='jpg' || !at(0,'\xff\xd8\xff') || !at(n-2,'\xff\xd9')) return false
  let ok=false
  for (let i=2;i+4<n;) {
    if (b[i]!==255) return false
    const mark=b[i+1], len=view.getUint16(i+2)
    if (len<2 || i+2+len>=n-2) return false
    if ([192,193,194].includes(mark)) {
      if (len<8 || !dim(view.getUint16(i+7),view.getUint16(i+5))) return false
      ok=true
    }
    if (mark===218) return ok
    i+=len+2
  }
  return false
}

function validarRuta(request) {
  const url = new URL(request.url)
  // Sólo rutas canónicas. El runtime puede normalizar segmentos antes del handler.
  exigir(url.protocol==='https:' && request.url===url.origin+url.pathname,400)
  const m = PATH.exec(url.pathname)
  exigir(m,400)
  const [,folder,owner,,ext]=m
  exigir(ext==='jpg' || (folder==='muro' && ext==='gif') ||
    (folder==='portadas' && ['webp','png'].includes(ext)),415)
  return {owner,ext,key:url.pathname.slice(1)}
}

export function crearWorker({verificar,coordinador,bucket}) {
  return {async fetch(req) {
    const origin=req.headers.get('Origin')
    try {
      exigir(['PUT','OPTIONS'].includes(req.method),405)
      exigir(ORIGENES.has(origin),403)
      const {key,owner,ext}=validarRuta(req)
      if (req.method==='OPTIONS') {
        exigir(req.headers.get('Access-Control-Request-Method')==='PUT',403)
        const campos=req.headers.get('Access-Control-Request-Headers')||''
        exigir(!campos || campos.split(',').every(x=>/^(authorization|content-type)$/i.test(x.trim())),403)
        return responder(204,origin)
      }
      const bearer=req.headers.get('Authorization')
      exigir(bearer && bearer.length<=8192 && /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer),401)
      exigir(req.headers.get('Content-Type')===MIME[ext],415)
      const uid=await verificar(bearer)
      exigir(uid===owner,403)
      const bytes=await leer(req)
      exigir(imagen(bytes,ext),415)
      const digest=await crypto.subtle.digest('SHA-256',bytes)
      const sha256=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
      const op=crypto.randomUUID()
      // Servicio interno obligatorio. Debe verificar el mismo bearer, sesión vigente,
      // titular y reserva en el servidor antes de confirmar la intención duradera.
      const grant=await coordinador.abrir({bearer,uid,key,op,sha256,size:bytes.length})
      exigir(grant?.uid===uid && grant.op===op && grant.key===key && grant.active===true,423)
      // Si hay una excepción o acuse ambiguo, mantener la intención para revisión.
      // Ningún finally libera una escritura de resultado desconocido.
      const obj=await bucket.put(key,bytes,{
        onlyIf:new Headers({'If-None-Match':'*'}), sha256:digest,
        httpMetadata:{contentType:MIME[ext],cacheControl:'public, max-age=31536000, immutable'},
        customMetadata:{owner:uid,operation:op,sha256}
      })
      if (obj===null) {
        exigir(await coordinador.cerrar({op,uid,key,result:'collision'})===true,503)
        return responder(409,origin)
      }
      exigir(obj?.key===key && typeof obj.version==='string' && obj.version && obj.size===bytes.length,503)
      exigir(await coordinador.cerrar({op,uid,key,result:'stored',version:obj.version})===true,503)
      return responder(200,origin,key)
    } catch(e) { return responder(e instanceof Rechazo ? e.status : 503,origin) }
  }}
}

// Solo se conectan capacidades de servidor. Este módulo no proporciona un
// coordinador remoto, una puerta HTTP de borrado ni un fallback sin reserva.
export default {async fetch(request,env) {
  try {
    if(!env?.BUCKET?.put || !env.GUARD?.abrir || !env.GUARD?.cerrar) return responder(503,null)
    return await crearWorker({verificar:verificarSupabase(env.SUPABASE_PUBLISHABLE_KEY,fetch),
      coordinador:env.GUARD,bucket:env.BUCKET}).fetch(request)
  } catch {return responder(503,null)}
}}
