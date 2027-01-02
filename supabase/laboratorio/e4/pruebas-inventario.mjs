import {test} from 'node:test'
import a from 'node:assert/strict'
import {soloLectura,inventariar} from './inventario.mjs'
import {uid,otro,hash,key} from './dobles.mjs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
globalThis.fetch=async()=>{throw Error('Red deshabilitada')}
const account='1'.repeat(32),token='credencial-ficticia',cursor='a/b+?&=!'
const obj=(k=key)=>({key:k,etag:'abc',size:15,last_modified:'2026-01-01T12:00:00.000Z',
 custom_metadata:{owner:uid,privado:'metadatos-ficticios'},http_metadata:{contentType:'image/jpeg'}})
const page=(items,next=null,extras={})=>({success:true,errors:[],result:items,result_info:{count:items.length,cursor:next,...extras}})
const pg=(list)=>({origen:'yw-img-r2-v2',total:list.length,rutas:list,dudosas:0,
  huella:hash(list.map(x=>x.huella).sort().join('\n'))})
const refs=[{huella:hash(key),actores:2},{huella:hash('solo-pg'),actores:1}]
test('I01 · GET confinado al listado de un bucket, dos recorridos, salida agregada',async()=>{
 const calls=[]
 const adapter=soloLectura(account,token,async(url,opts)=>{
   const {origin,pathname,searchParams}=new URL(url)
   a.equal(origin,'https://api.cloudflare.com')
   a.equal(pathname,'/client/v4/accounts/'+account+'/r2/buckets/yuriworld-img/objects')
   a.equal(opts.method,'GET');a.equal(opts.redirect,'error');a.equal(opts.body,undefined)
   a.equal(opts.headers.Authorization,'Bearer '+token)
   a.equal(url.includes(token),false)
   a.equal(searchParams.get('per_page'),'1000')
   const c=searchParams.get('cursor');calls.push(c)
   return Response.json(c===null?page([obj()],cursor):page([obj('archivo-desconocido')]))
 })
 const out=await inventariar(adapter,async()=>{calls.push('pg');return pg(refs)})
 a.deepEqual(calls,[null,cursor,'pg',null,cursor])
 a.deepEqual(out.paginas,[2,2]);a.equal(out.objetos,2);a.equal(out.bytes,30)
 a.equal(out.huellaRutas,hash([hash(key),hash('archivo-desconocido')].sort().join('\n')))
 a.deepEqual(out.cruce,{rutasPostgres:2,comunes:1,soloEnReferencias:1,sinReferenciaEnEsteCorte:1,compartidas:1,compartidasPresentes:1})
 for(const x of [key,uid,account,token,cursor,'metadatos-ficticios','archivo-desconocido'])a.equal(JSON.stringify(out).includes(x),false)
 a.equal(out.autorizaBorrado,false);a.equal(out.titularidadVerificada,false);a.equal(out.contenidoVerificado,false)
})
test('I02 · 1.372 objetos ficticios y última página corta',async()=>{
 const items=Array.from({length:1372},(_,i)=>obj(key.replace('a1b2c3',String(i))))
 const out=await inventariar(async c=>c===null?page(items.slice(0,1000),cursor):page(items.slice(1000)))
 a.equal(out.objetos,1372);a.equal(out.cruce,null);a.deepEqual(out.paginas,[2,2])
})
test('I03 · se sigue un cursor tras página vacía y se admite reordenación',async()=>{
 const x=obj(),y=obj(key.replace(uid,otro))
 let round=0
 const out=await inventariar(async c=>c===null?page([],cursor):page(round++?[x,y]:[y,x]))
 a.equal(out.objetos,2);a.equal(out.declaranteDifiereRuta,1)
})
test('I04 · rechazo de cursores cíclicos, páginas ambiguas, resultados parciales o duplicados',async()=>{
 for(const bad of [()=>page([obj(),obj()]),()=>page([],cursor),()=>page([],'',{truncated:true}),
  ()=>page([obj()],null,{per_page:1}),()=>page([],null,{count:2}),()=>page([] ,null,{total_count:3}),
  ()=>({...page([]),result_info:{}}),()=>({...page([]),result_info:undefined}),
  ()=>({...page([]),success:false}),()=>({...page([]),errors:[{message:'privado'}]}),
  ()=>page([{...obj(),size:'15'}]),()=>page([{...obj(),etag:null}]),()=>page([{...obj(),last_modified:undefined}])]){
    await a.rejects(()=>inventariar(bad),/INVENTARIO/)
 }
})
test('I05 · límite de 100 páginas por recorrido sin bucle',async()=>{
 let n=0
 await a.rejects(()=>inventariar(async()=>page([],String(++n))),/INVENTARIO/)
 a.equal(n,100)
})
test('I06 · cambios de objeto, tamaño, metadatos o titular entre lecturas',async()=>{
 for(const diff of [{etag:'otro'},{size:17},{custom_metadata:{owner:otro}},{http_metadata:{}},{key:'nueva'},{last_modified:'2026-01-02'}]){
   let n=0
   await a.rejects(()=>inventariar(async()=>page([n++?{...obj(),...diff}:obj()])),/INVENTARIO/)
 }
 let n=0;await a.rejects(()=>inventariar(async()=>page(n++?[]:[obj()])),/INVENTARIO/)
})
test('I07 · corte privado duplicado, truncado, dudoso o con huella alterada',async()=>{
 for(const diff of [{total:3},{huella:'0'.repeat(64)},{dudosas:1},{origen:'otro'},{origen:'img.yuriworld.org'},{...pg([refs[0],refs[0]])}])
   await a.rejects(()=>inventariar(async()=>page([obj()]),async()=>({...pg(refs),...diff})),/INVENTARIO/)
})
test('I08 · errores de transporte sin reenvío, destino ni redirecciones arbitrarias',async()=>{
 a.throws(()=>soloLectura('../otro',token,fetch))
 for(const status of [301,401,403,429,503]){
   let n=0;const fn=soloLectura(account,token,async()=>{n++;return new Response(null,{status})})
   await a.rejects(()=>inventariar(fn),/INVENTARIO/);a.equal(n,1)
 }
})
test('I09 · CLI inerte sin opción explícita o sin configuración',()=>{
 for(const args of [[],['--solo-lectura'],['--borrar']]){
  const out=spawnSync(process.execPath,[fileURLToPath(new URL('inventario.mjs',import.meta.url)),...args],{env:{},encoding:'utf8'})
  a.equal(out.status,1);a.equal(out.stdout,'');a.match(out.stderr,/Sin inventario verificable/)
 }
})
