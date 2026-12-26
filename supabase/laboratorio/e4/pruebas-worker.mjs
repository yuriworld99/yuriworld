import {test} from 'node:test'
import a from 'node:assert/strict'
import worker,{crearWorker,verificarSupabase} from './subir-img.mjs'
import {dobles,solicitud,usuario,img,uid,otro,token,origin,key,hash} from './dobles.mjs'
globalThis.fetch=async()=>{throw Error('Red deshabilitada')}
test('W01 · CORS estricto, preflight sin escritura ni Auth',async()=>{
 const l=dobles(),opts={method:'OPTIONS',headers:{'Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'content-type,authorization'}}
 const r=await l.send(opts)
 a.equal(r.status,204);a.equal(r.headers.get('Access-Control-Allow-Origin'),origin)
 for (const originHeader of [null,'null','https://otro.invalid',origin+'.invalid']) {
   const resp=await l.send({originHeader});a.equal(resp.status,403);a.equal(resp.headers.has('Access-Control-Allow-Origin'),false)
 }
 a.equal((await l.send({...opts,headers:{'Access-Control-Request-Method':'DELETE'}})).status,403)
 a.equal(l.requests.length+l.puts.length,0)
})
test('W02 · limpieza HTTP y métodos no permitidos, aun con sesión',async()=>{
 const l=dobles()
 for(const method of ['GET','HEAD','DELETE','POST','PATCH'])for(const path of [key,'limpieza','limpiar?clave=ficticia']){
   a.equal((await l.send({path,method})).status,405)
 }
 a.equal((await l.send({path:key+'?token=ficticio'})).status,400)
 a.equal(l.requests.length+l.puts.length,0)
})
test('W03 · ruta, nombre, carpeta, extensión y prefijo',async()=>{
 const l=dobles()
 for(const path of [key+'/x',key+'%20',key.replace('muro','fuera'),key.replace(uid,uid.toUpperCase()+'A'),
   key.replace(uid,'%2f'),key.replace('1700000000000','archivo'),key.replace('.jpg','.svg'),key.replace('muro/','muro//')])a.equal((await l.send({path})).status,400)
 a.equal((await l.send({path:key.replace(uid,otro),headers:{'x-user-id':otro,'x-admin':'true'}})).status,403)
 a.equal(l.puts.length,0)
})
test('W04 · bearer ausente, ilegible, vencido o anónimo',async()=>{
 const l=dobles()
 for(const auth of [null,'Basic ficticio','Bearer a.b.c, Bearer d.e.f','Bearer vencido.sin.firma'])a.equal((await l.send({auth})).status,401)
 for(const fields of [{role:'service_role'},{aud:'anon'},{is_anonymous:true},{is_anonymous:undefined},{deleted_at:'ayer'},{id:null}]){
   l.identity=usuario(fields);a.equal((await l.send()).status,401)
 }
 a.equal(l.puts.length,0)
})
test('W05 · Auth indisponible, redirección y sesión revocada cierran el acceso',async()=>{
 const l=dobles();l.offline=true;a.equal((await l.send()).status,503); l.offline=false
 l.valid=false;a.equal((await l.send()).status,423)
 a.throws(()=>verificarSupabase('privada',()=>{}))
 const bad=verificarSupabase('sb_publishable_fake',async()=>({redirected:true,status:200,json:()=>usuario()}))
 await a.rejects(()=>bad(token))
 const config={verificar:l.verificar,bucket:l.bucket}
 a.equal((await crearWorker(config).fetch(solicitud())).status,503)
 a.equal((await worker.fetch(solicitud(),{})).status,503)
 a.equal(l.puts.length,0)
})
test('W06 · clientes de perfil, portadas y muro, JPEG/PNG/GIF/WebP',async()=>{
 const l=dobles()
 for(const [folder,ext] of [['avatares','jpg'],['banners','jpg'],['portadas','webp'],['portadas','png'],['portadas','jpg'],['muro','gif'],['muro','jpg']]){
   const path=folder+'/'+uid+'/1700000000000'+(folder==='portadas'?'':'-a123z')+'.'+ext
   const mime='image/'+(ext==='jpg'?'jpeg':ext)
   const r=await l.send({path,body:img(ext),headers:{'Content-Type':mime,'X-Owner':otro}})
   a.equal(r.status,200,path);a.equal(r.headers.get('X-YW-Upload'),'guard-v1')
   a.deepEqual(await r.json(),{ok:true,url:'https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev/'+path})
   const obj=l.files.get(path)
   a.equal(obj.customMetadata.owner,uid);a.equal(obj.httpMetadata.contentType,mime)
   a.equal(obj.customMetadata.sha256,hash(img(ext)))
 }
 a.equal(l.opened.size,0);a.equal(l.claims.length,7)
 for(const {url,options} of l.requests){
   a.equal(new URL(url).origin,'https://ifgattjcckprijvpfypw.supabase.co')
   a.equal(new URL(url).pathname,'/auth/v1/user');a.equal(options.method,'GET');a.equal(options.redirect,'error')
   a.deepEqual(Object.keys(options.headers).sort(),['Authorization','apikey'])
 }
})
test('W07 · HTML, tipo discordante, GIF en portada y contenido truncado',async()=>{
 const l=dobles()
 for(const body of [Buffer.from('<html>texto</html>'),img('png'),img('jpg').subarray(0,40),Buffer.alloc(0)])a.equal((await l.send({body})).status,415)
 for(const headers of [{'Content-Type':'text/html'},{'Content-Encoding':'gzip'}])a.equal((await l.send({headers})).status,415)
 a.equal((await l.send({path:key.replace('muro','portadas').replace('jpg','gif'),headers:{'Content-Type':'image/gif'},body:img('gif')})).status,415)
 a.equal(l.puts.length,0)
})
test('W08 · longitud declarada, real y flujo sin Content-Length',async()=>{
 const l=dobles()
 a.equal((await l.send({headers:{'Content-Length':'5242881'}})).status,413)
 a.equal((await l.send({headers:{'Content-Length':'2'}})).status,413)
 a.equal((await l.send({headers:{'Content-Length':'99999'}})).status,400)
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(5242880));c.enqueue(new Uint8Array(1));c.close()}})
 a.equal((await l.send({body:stream})).status,413)
 a.equal(l.puts.length,0)
})
test('W09 · dos cargas en carrera se encuentran antes de la escritura condicional',async()=>{
 for(let i=0;i<24;i++){
   const l=dobles(),barrier=Promise.withResolvers()
   l.before=async()=>{if(l.puts.length===2)barrier.resolve();await barrier.promise}
   const results=await Promise.all([l.send(),l.send()])
   a.deepEqual(results.map(r=>r.status).sort(),[200,409])
   a.equal(l.files.size,1);a.equal(l.opened.size,0)
   const original=l.files.get(key)
   a.equal((await l.send()).status,409);a.strictEqual(l.files.get(key),original)
   a.equal(l.claims.filter(x=>x.result==='stored').length,1)
 }
})
test('W10 · pérdida de acuse o escritura ambigua conserva la intención, sin reintento',async()=>{
 for (const mode of ['lost','badAck','ambiguous']){
   const l=dobles();l[mode]=true
   a.equal((await l.send()).status,503)
   a.equal(l.opened.size,1);a.equal(l.puts.length,1);a.equal(l.claims.length,0)
 }
})
