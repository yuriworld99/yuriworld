// Entrada privada opcional. Solo acepta el texto redactado del usuario, LF y un salto final.
// No se ejecuta nunca la limpieza del original. No hay credenciales ni cuentas auténticas.
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {test} from 'node:test'
import a from 'node:assert/strict'
import {dobles,solicitud,usuario,key,uid,otro,token,img,hash} from './dobles.mjs'
import {inventariar} from './inventario.mjs'
globalThis.fetch=async()=>{throw Error('Red deshabilitada')}
const original=readFileSync(process.env.YW_ORIGINAL_TXT,'utf8').replace(/\r\n/g,'\n').trimEnd()+'\n'
a.equal(hash(original),'66c82868862c5b1f9c720f88cf34face33e2135a8602ef11007407c2213a2507')
const candidato=readFileSync(new URL('subir-img.mjs',import.meta.url),'utf8')
const prefix='https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev/'
function anterior(){
 const ctx={URL,Response,Uint8Array},writes=[],files=new Map()
 const lab={admin:false,writes,files,identidad:usuario()}
 ctx.fetch=async(u,opts)=>{
   const dest=new URL(u)
   a.equal(dest.origin,'https://ifgattjcckprijvpfypw.supabase.co')
   if(opts.headers.Authorization!==token)return new Response(null,{status:401})
   if(dest.pathname==='/auth/v1/user')return Response.json(lab.identidad)
   if(dest.pathname==='/rest/v1/rpc/es_administrador')return Response.json(lab.admin)
   throw Error('Destino no previsto')
 }
 vm.runInNewContext(original.replace('export default {','globalThis.worker = {'),ctx,{timeout:500})
 const BUCKET={put:async(k,data,opts)=>{writes.push(opts);files.set(k,Buffer.from(data))}}
 lab.send=o=>ctx.worker.fetch(solicitud(o),{BUCKET})
 lab.lista=fn=>ctx.listarR2({BUCKET:{list:fn}})
 lab.clave=u=>ctx.claveDeUrl(u)
 return lab
}
test('D01 · tres orígenes, preflight y contrato original de éxito con reserva confirmada',async()=>{
 for(const originHeader of ['https://www.yuriworld.org','https://yuriworld.org','https://yuriworld99.github.io']){
   const old=anterior(),actual=dobles()
   for(const t of [old,actual]){
     const pre=await t.send({originHeader,method:'OPTIONS',headers:{'Access-Control-Request-Method':'PUT'}})
     a.equal(pre.ok,true);a.equal(pre.headers.get('Access-Control-Allow-Origin'),originHeader)
     const r=await t.send({originHeader})
     a.equal(r.status,200);a.equal(r.headers.get('Access-Control-Allow-Origin'),originHeader)
     a.deepEqual(await r.json(),{ok:true,url:prefix+key})
     if(t===actual){
       a.equal(r.headers.get('Access-Control-Expose-Headers'),'X-YW-Upload')
       a.equal(r.headers.get('X-YW-Upload'),'guard-v1')
       a.equal(actual.claims[0].result,'stored')
     }
   }
 }
})
test('D02 · origen ajeno rechazado por el candidato antes de consultar Auth',async()=>{
 const o={originHeader:'https://otro.invalid'},old=anterior(),actual=dobles()
 const r=await old.send(o)
 a.equal(r.status,200);a.notEqual(r.headers.get('Access-Control-Allow-Origin'),o.originHeader)
 a.equal(old.writes.length,1)
 a.equal((await actual.send(o)).status,403);a.equal(actual.requests.length+actual.puts.length,0)
})
test('D03 · identidad cruzada, incluso con privilegio administrativo simulado',async()=>{
 const o={path:key.replace(uid,otro)},old=anterior(),actual=dobles()
 a.equal((await old.send(o)).status,403);old.admin=true
 a.equal((await old.send(o)).status,200);a.equal(old.writes.length,1)
 actual.identity=usuario({app_metadata:{admin:true}})
 a.equal((await actual.send(o)).status,403);a.equal(actual.puts.length,0)
})
test('D04 · sesión vencida y usuario anónimo devuelto por Auth',async()=>{
 const old=anterior(),actual=dobles()
 for(const t of [old,actual])a.equal((await t.send({auth:'Bearer sesion.sin.vigencia'})).status,401)
 old.identidad=actual.identity=usuario({is_anonymous:true})
 a.equal((await old.send()).status,200)
 a.equal((await actual.send()).status,401);a.equal(actual.puts.length,0)
})
test('D05 · dos cargas de la misma clave, persistencia del primer recibo',async()=>{
 const old=anterior(),actual=dobles()
 for(const t of [old,actual]){
   a.equal((await t.send()).status,200)
   const prev=t.files.get(key),second=await t.send()
   a.equal(second.status,t===old?200:409)
   if(t===actual){a.strictEqual(t.files.get(key),prev);a.equal(second.headers.has('X-YW-Upload'),false)}
 }
 a.equal(old.writes.length,2);a.ok(old.writes.every(x=>!x.onlyIf&&!x.customMetadata))
 a.equal(actual.files.get(key).customMetadata.owner,uid)
})
test('D06 · rechazo de imagen truncada confirmada por el original',async()=>{
 const o={body:img('jpg').subarray(0,12)},old=anterior(),actual=dobles()
 a.equal((await old.send(o)).status,200)
 a.equal((await actual.send(o)).status,415);a.equal(actual.files.size,0)
})
test('D07 · limpieza externa excluida del candidato, revisión estática sin borrados',async()=>{
 a.match(original,/env\.BUCKET\.delete\(lote\)/)
 a.match(original,/url\.searchParams\.get\("clave"\)/)
 a.match(original,/url\.searchParams\.get\("forzar"\)/)
 a.doesNotMatch(candidato,/LIMPIEZA_CLAVE|\.delete\(|urls_en_uso|es_administrador|limpiar/)
 const l=dobles()
 a.equal((await l.send({method:'GET',path:'limpiar'})).status,405)
 a.equal(l.requests.length+l.puts.length,0)
})
test('D08 · 31 páginas de metadatos simulados, sin confiar en el límite anterior',async()=>{
 let next=0
 const obj=i=>({key:key.replace('a1b2c3',String(i)),size:14,etag:'demo',last_modified:'2026-01-01T00:00:00Z'})
 const old=anterior()
 const res=await old.lista(async()=>({truncated:++next<31,objects:[obj(next)],cursor:String(next)}))
 a.equal(res.length,30);a.equal(next,30)
 const reporte=await inventariar(async c=>{
   const i=Number(c)+1
   return {success:true,errors:[],result:[obj(i)],result_info:{count:1,truncated:i<31,cursor:i<31?String(i):null}}
 })
 a.equal(reporte.objetos,31);a.deepEqual(reporte.paginas,[31,31]);a.equal(reporte.autorizaBorrado,false)
})
test('D09 · dos dominios para una clave, fragmentos tratados por el nuevo corte P05',()=>{
 const old=anterior()
 for(const p of [prefix,'https://img.yuriworld.org/']){
   a.equal(old.clave(p+key+'?v=1'),key)
   a.notEqual(old.clave(p+key+'#vista'),key)
 }
})
