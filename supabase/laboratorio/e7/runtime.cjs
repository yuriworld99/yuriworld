'use strict'
// Laboratorio local de RPC nativas de workerd. Los únicos dos sockets son Unix.
// Entrada del Worker y adaptador de pruebas de MOTOR. Sin servicio de Internet.
const a=require('node:assert/strict')
const {test}=require('node:test')
const {mkdtempSync,readFileSync,writeFileSync}=require('node:fs')
const {join,resolve}=require('node:path')
const http=require('node:http')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {setTimeout:esperar}=require('node:timers/promises')
const {preparar}=require('./privado.cjs')
const {hash}=require('../baja-cifrado.cjs')
const sql=f=>readFileSync(join(__dirname,f+'.sql'),'utf8')
const sha=s=>hash(Buffer.from(s))
module.exports=({pool,q,fixture,active,uid,auth,issuer})=>{
test('W7 · RPC privada del Worker en workerd local', {timeout:20000},async t=>{
 const f=await fixture(),n=uid(),dir=mkdtempSync(join(process.env.PGHOST,'rpc-'))
 const all=Array.from({length:51},(_,i)=>sha('privada-'+i)).sort()
 const ancla=sha(all.join('\n')),grupos={compartidas:all.slice(0,5),discrepanciaStorage:all.slice(5,19),
  discrepanciaRuta:all.slice(19,20),historicas:all.slice(20,29),sinReferencia:all.slice(29)}
 await q(sql('transicion'))
 await q('insert into laboratorio.transicion(id,ancla,asistencia) values(true,$1,true)',[ancla])
 await q(`create function public.urls_en_uso() returns int language sql security definer as 'select 1';
  revoke all on function public.urls_en_uso() from public;
  grant execute on function public.urls_en_uso() to anon,authenticated,service_role`)
 await q(sql('barrera'))
 await q(sql('corte'))
 await q('update laboratorio.transicion set retiro=true')
 await q(sql('retirar'))
 const objs=new Map(),calls=[]
 const {GUARD}=await preparar({pool,issuer,auth,excluir:f.excluir,r2:{get:async k=>objs.get(k)??null}},{grupos,ancla})
 let fallo=''
 const local=http.createServer(async(req,res)=>{
  const json=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(v))}
  try{
   a.equal(req.method,'POST')
   const partes=[]
   for await(const x of req)partes.push(x)
   const m=JSON.parse(Buffer.concat(partes))
   calls.push(req.url)
   if(req.url==='/bucket'){
    a.equal(m.ifNone,'*')
    if(objs.has(m.key))return json(null)
    const bytes=Buffer.from(m.bytes)
    a.equal(hash(bytes),m.customMetadata.sha256)
    const item={key:m.key,version:uid(),size:bytes.length,customMetadata:m.customMetadata}
    objs.set(m.key,{...item,arrayBuffer:async()=>bytes})
    return json(item)
   }
   if(req.url==='/abrir'){
    if(fallo==='redirigir'){res.writeHead(307,{Location:'https://motor.invalid/otra'});return res.end()}
    if(fallo==='ausente')return json(null,503)
    if(fallo==='ajeno')return json({...m,op:n,active:true,until:Date.now()+30000})
    return json(await GUARD.abrir(m))
   }
   a.equal(req.url,'/cerrar')
   if(fallo==='acuse')return json({ok:true})
   return json(await GUARD.cerrar(m))
  }catch{json(null,503)}
 })
 local.listen(join(dir,'motor.sock'))
 await once(local,'listening')
 t.after(()=>{local.closeAllConnections();local.close()})
 const put=(name,s)=>writeFileSync(join(dir,name),s)
 const modulo=readFileSync(join(__dirname,'../e4/subir-img.mjs'))
 a.equal(hash(modulo),'bbe46c108b565e12db7f57824b250ef5d7a84a73af2a666a10887e45a1c285fd')
 put('subir.mjs',modulo)
 put('binding.mjs',readFileSync(join(__dirname,'binding.mjs')))
 // Ningún identificador auténtico en las respuestas del doble. La validación
 // independiente del bearer ocurre en GUARD con el SDK y el transporte local.
 put('doble.mjs',`import {WorkerEntrypoint} from 'cloudflare:workers'
 export default class Bucket extends WorkerEntrypoint {
  async put(key,bytes,opts) {
   const r=await this.env.FALSO.fetch('https://falso.invalid/bucket',{method:'POST',body:JSON.stringify({
     key,bytes:Array.from(bytes),ifNone:opts.onlyIf.get('If-None-Match'),customMetadata:opts.customMetadata})})
   if(!r.ok)throw Error('ALMACEN')
   return r.json()
  }
 }`)
 put('auth.mjs',`export default {fetch(r){
   if(r.method!=='GET' || new URL(r.url).pathname!=='/auth/v1/user')return new Response(null,{status:403})
   return Response.json({id:'${f.u}',role:'authenticated',aud:'authenticated',is_anonymous:false})
 }}`)
 put('local.capnp',`using W = import "/workerd/workerd.capnp";
 const config :W.Config = (
  services = [
   (name="subir",worker=(compatibilityDate="2025-12-01",compatibilityFlags=["fetch_redirect_error"],globalOutbound="auth",
    modules=[(name="subir.mjs",esModule=embed "subir.mjs")],
    bindings=[(name="GUARD",service="guard"),(name="BUCKET",service="bucket"),
     (name="SUPABASE_PUBLISHABLE_KEY",text="sb_publishable_ficticia")])),
   (name="guard",worker=(compatibilityDate="2025-12-01",compatibilityFlags=["fetch_redirect_error"],globalOutbound="cerrado",
    modules=[(name="binding.mjs",esModule=embed "binding.mjs")],bindings=[(name="MOTOR",service="motor")])),
   (name="bucket",worker=(compatibilityDate="2025-12-01",globalOutbound="cerrado",
    modules=[(name="doble.mjs",esModule=embed "doble.mjs")],bindings=[(name="FALSO",service="motor")])),
   (name="auth",worker=(compatibilityDate="2025-12-01",globalOutbound="cerrado",
    modules=[(name="auth.mjs",esModule=embed "auth.mjs")])),
   (name="cerrado",network=(allow=[],deny=["0.0.0.0/0","::/0"])),
   (name="motor",external=(address="unix:${dir}/motor.sock",http=()))
  ], sockets=[(name="ensayo",address="unix:${dir}/worker.sock",http=(style=proxy),service="subir")]);
 `)
 const proc=spawn(resolve(process.env.YW_WORKERD),'serve local.capnp'.split(' '),{
   cwd:dir,stdio:['ignore','ignore','pipe'],env:{HOME:dir,TMPDIR:dir}})
 let errores=''
 proc.stderr.on('data',s=>{errores+=s.toString().slice(0,500)})
 const salir=once(proc,'exit')
 t.after(async()=>{if(proc.exitCode===null && proc.signalCode===null)proc.kill('SIGTERM');await salir;if(proc.exitCode)console.error('workerd',proc.exitCode,errores.slice(0,500))})
 function send(key,token=f.bearer,method='PUT'){
  return new Promise((yes,no)=>{
   const opts={socketPath:join(dir,'worker.sock'),agent:false,path:'https://worker.invalid/'+key,method,
    headers:{Host:'worker.invalid',Origin:'https://www.yuriworld.org',Authorization:token,'Content-Type':'image/jpeg'}}
   const r=http.request(opts,v=>{v.resume();v.once('end',()=>yes([v.statusCode,v.headers['x-yw-upload']]))})
   r.setTimeout(3000,()=>r.destroy(Error('TIEMPO')))
   r.on('error',no);r.end(method==='PUT'?f.bytes:undefined)
  })
 }
 for(let i=0;;i++){
  if(proc.exitCode!==null || i===150)throw Error('INICIO '+errores.slice(0,500))
  try{a.equal((await send('limpiar',f.bearer,'GET'))[0],405);break}
  catch(e){if(!['ENOENT','ECONNREFUSED'].includes(e.code))throw e;await esperar(20)}
 }
 a.equal(calls.length,0)
 await t.test('W01 · sólo el Worker tiene entrada y el doble externo no basta para autorizar',async()=>{
  a.equal((await send('abrir',f.bearer,'POST'))[0],405)
  a.equal((await send(f.key,'Bearer invalido.sin.firma'))[0],423)
  a.deepEqual(calls,['/abrir'])
  a.equal(objs.size,0)
 })
 await t.test('W02 · error interno o reserva ajena impiden escribir',async()=>{
  const inicio=calls.length
  for(fallo of ['ausente','ajeno'])a.equal((await send(f.key))[0],503)
  a.deepEqual(calls.slice(inicio),['/abrir','/abrir'])
  a.equal(objs.size,0);a.equal(await active(f.u),0)
 })
 await t.test('W05 · rechazar una redirección del motor sin reenviar la operación',async()=>{
  const inicio=calls.length
  fallo='redirigir'
  a.deepEqual(await send(f.key),[503,undefined])
  a.deepEqual(calls.slice(inicio),['/abrir'])
  a.equal(objs.size,0)
 })
 await t.test('W03 · ida y vuelta del binding, lectura privada y colisión',async()=>{
  fallo=''
  a.deepEqual(await send(f.key),[200,'guard-v1'])
  a.deepEqual(calls.slice(-3),['/abrir','/bucket','/cerrar'])
  const v=objs.get(f.key).version
  a.deepEqual(await send(f.key),[409,undefined])
  a.equal(objs.get(f.key).version,v)
  a.equal(await active(f.u),0)
 })
 await t.test('W04 · un acuse mal formado no confirma éxito ni suelta la reserva',async()=>{
  fallo='acuse'
  const otra=f.key.replace('muro/','portadas/')
  a.deepEqual(await send(otra),[503,undefined])
  a.deepEqual(calls.slice(-3),['/abrir','/bucket','/cerrar'])
  a.equal(objs.size,2);a.equal(await active(f.u),1)
 })
})
}
