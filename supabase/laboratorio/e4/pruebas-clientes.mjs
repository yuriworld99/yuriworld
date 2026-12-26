// Sólo fragmentos del checkout local, ejecutados en Chromium con red bloqueada.
import {test,before,after} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync,mkdirSync,mkdtempSync,rmSync,copyFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {uid,otro} from './dobles.mjs'
const dir=fileURLToPath(new URL('.',import.meta.url))
const root=fileURLToPath(new URL('../../../',import.meta.url))
const patch=join(dir,'clientes.patch')
const files=['perfil-editar','publicar','editar-recomendacion','muro','admin','publicaciones-compartido']
let browser,page,stage
const requests=[]
before(async()=>{
  stage=mkdtempSync(join(tmpdir(),'yw-e4-'))
  mkdirSync(join(stage,'js'))
  for(const f of files)copyFileSync(join(root,'js/'+f+'.js'),join(stage,'js/'+f+'.js'))
  if(existsSync(patch))execFileSync('git',['apply','--whitespace=error',patch],{cwd:stage})
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
  console.log('Chromium',browser.version())
  const ctx=await browser.newContext({offline:true,serviceWorkers:'block'})
  await ctx.route('**/*',r=>{requests.push('bloqueada');return r.abort()})
  page=await ctx.newPage()
})
after(async()=>{
  await browser?.close()
  if(stage)rmSync(stage,{recursive:true,force:true})
  a.equal(requests.length,0)
})
function fragment(source,start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i+start.length)
  a.ok(i>=0 && j>i,start+' / '+end)
  return source.slice(i,j)
}
function read(f,patched){
  return readFileSync(join(patched?stage:root,'js/'+f+'.js'),'utf8')
}
function code(f,patched){
 const js=read(f,patched)
 if(f==='muro')return fragment(js,'async function subirArchivo(','function borrarArchivo(')+'\nreturn subirArchivo("muro",archivoSubir,[],"jpg");'
 if(f==='perfil-editar')return fragment(js,'const WORKER_SUBIDA =','  // ---------- validaciones')+'\nreturn subir("avatares",archivoSubir,[]);'
 if(f==='publicar')return fragment(js,'const ruta = sesion.user.id','const { error: errorGuardar }')+'\nreturn urlPortada;'
 return fragment(js,'const WORKER_SUBIDA =','async function comprimirImagen(')+
  '\nlet rutaNueva;'+fragment(js,'rutaNueva = sesion.user.id','cambios.portada_url = urlNueva;')+'\nreturn urlNueva;'
}
async function simulate(body,status,identity=uid,mode="correcto"){
 return page.evaluate(async({body,status,uid,identity,mode})=>{
   const trace=[]
   const fake={getSession:async()=>({data:{session:identity?{user:{id:identity},access_token:'simulado'}:null}})}
   const api={auth:fake,storage:{from:()=>({
    upload:async()=>{trace.push('segunda-carga');return {error:null}},
    getPublicUrl:()=>({data:{publicUrl:'storage-ficticio'}}),
    remove:async()=>{trace.push('borrado')},
   })}}
   const put=async(_url,o)=>{
     if(o.method!=='PUT')throw Error('método')
     trace.push('carga')
     if(status===0)throw Error('sin red')
     if(mode==='cambio')identity='otra'
     if(mode==='salida')identity=null
     return {ok:status>=200&&status<300,status,redirected:mode==='redireccion',
       headers:new Headers(mode==='anterior'?{}:{'X-YW-Upload':'guard-v1'}),
       json:async()=>{
         if(mode==='ilegible')throw new Error('acuse inválido')
         return {ok:mode!=='rechazo',url:'https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev'+new URL(_url).pathname+(mode==='otraRuta'?'x':'')}
       }}
   }
   const run=new (async()=>{}).constructor('supabaseClient','sesion','fetch','archivoSubir','extension','mostrarMensaje','boton',body)
   try{
     const url=await run(api,{user:{id:uid},access_token:'simulado'},put,{type:'image/jpeg'},'jpg',()=>trace.push('error'),{})
     return {trace,ok:!!url}
   }catch(e){
     if(e.name!=='Error')throw e
     return {trace,ok:false}
   }
 },{body,status,uid,identity,mode})
}
const clientes=files.slice(0,4)
test('C01 · confirmar el fallback actual en los cuatro clientes tras 423',async()=>{
 for(const f of clientes){
  const out=await simulate(code(f,false),423)
  a.deepEqual(out.trace,['carga','segunda-carga'],f)
 }
})
test('C02 · denegación o respuesta ambigua sin fallback',async()=>{
 a.ok(existsSync(patch))
 for(const f of clientes)for(const status of [401,403,409,423,500,503,0,201,202]){
   const out=await simulate(code(f,true),status)
   a.equal(out.ok,false,f+' '+status);a.equal(out.trace.includes('segunda-carga'),false)
   a.equal(out.trace.filter(x=>x==='carga').length,1)
 }
})
test('C03 · las cuatro cargas solo se confirman con sesión propia y acuse 200 válido',async()=>{
 for(const f of clientes){
   const out=await simulate(code(f,true),200)
   a.deepEqual(out,{trace:['carga'],ok:true},f)
   for(const identity of [null,otro]){
     const denied=await simulate(code(f,true),200,identity)
     a.equal(denied.ok,false);a.equal(denied.trace.includes('carga'),false)
   }
 }
})
test('C05 · cuatro clientes, siete tipos de acuse insuficiente o sesión perdida durante el PUT',async()=>{
 for(const f of clientes)for(const mode of ['cambio','salida','anterior','redireccion','ilegible','rechazo','otraRuta']){
   const out=await simulate(code(f,true),200,uid,mode)
   a.equal(out.ok,false,f+' '+mode)
   a.deepEqual(out.trace.filter(x=>x!=='error'),['carga'])
 }
})
test('C04 · las rutas del CDN no se traducen a borrados de Storage',async()=>{
 for(const f of ['admin','publicaciones-compartido','perfil-editar','editar-recomendacion']){
   const s=read(f,true)
   const target=f==='perfil-editar'?'borrarAnterior':f==='editar-recomendacion'?'rutaDePortada':'borrarArchivo'
   const start=s.indexOf('function '+target+'(')
   const end=s.indexOf('\n}',start)>0 && f==='publicaciones-compartido'?s.indexOf('\n}',start)+2:s.indexOf('\n  }',start)+4
   a.ok(start>=0 && end>start)
   const fn=(target==='rutaDePortada'?'':'async ')+s.slice(start,end)
   for(const [host,expected] of [['https://img.yuriworld.org/',false],['https://ajeno.invalid/',false],
     ['https://ifgattjcckprijvpfypw.supabase.co/storage/v1/object/public/',true]]){
     const path=JSON.stringify(host+'portadas/'+uid+'/1700000000000.jpg')
     const body=fn+'\nreturn '+target+'('+(target==='rutaDePortada'?'':'"portadas",')+path+');'
     const out=await simulate(body,201)
     a.equal(target==='rutaDePortada'?out.ok:out.trace.includes('borrado'),expected,f)
   }
 }
})
test('C06 · cinco formatos/rutas de los cuatro clientes con el candidato local y acuse visible por CORS',async()=>{
 const {dobles,token,img,origin,hash}=await import('./dobles.mjs')
 let l
 await page.exposeFunction('puenteLocal',async({url,method,headers,body,redirect})=>{
   const parsed=new URL(url)
   a.equal(parsed.origin,'https://subir-img.yuriworld-avisos.workers.dev')
   a.equal(method,'PUT');a.equal(redirect,'error')
   const pre=await l.worker.fetch(new Request(url,{method:'OPTIONS',headers:{Origin:origin,
    'Access-Control-Request-Method':'PUT','Access-Control-Request-Headers':'authorization,content-type'}}))
   a.equal(pre.status,204);a.equal(pre.headers.get('Access-Control-Allow-Origin'),origin)
   const r=await l.worker.fetch(new Request(url,{method,headers:{Origin:origin,...headers},body:Uint8Array.from(body)}))
   a.equal(r.headers.get('Access-Control-Allow-Origin'),origin)
   const expose=r.headers.get('Access-Control-Expose-Headers')
   return {status:r.status,body:await r.text(),headers:expose?{[expose]:r.headers.get(expose)}:{}}
 })
 const casos=[['perfil-editar','jpg'],['muro','jpg'],['muro','gif'],['publicar','png'],['editar-recomendacion','webp']]
 for(const [f,ext] of casos){
   l=dobles()
   const body=code(f,true).replace('subirArchivo("muro",archivoSubir,[],"jpg")','subirArchivo("muro",archivoSubir,extension)')
   const url=await page.evaluate(async({body,uid,token,ext,data})=>{
     const run=new (async()=>{}).constructor('supabaseClient','sesion','fetch','archivoSubir','extension','mostrarMensaje','boton',body)
     const sesion={user:{id:uid},access_token:token.slice(7)}
     const api={auth:{getSession:async()=>({data:{session:sesion}})}}
     const file=new Blob([Uint8Array.from(data)],{type:'image/'+(ext==='jpg'?'jpeg':ext)})
     const bridge=async(url,o)=>{
       const res=await window.puenteLocal({url,...o,body:Array.from(new Uint8Array(await o.body.arrayBuffer()))})
       return new Response(res.body,{status:res.status,headers:res.headers})
     }
     return run(api,sesion,bridge,file,ext,()=>{throw Error('carga rechazada')},{})
   },{body,uid,token,ext,data:[...img(ext)]})
   a.equal(l.puts.length,1,f)
   a.equal(l.claims.length,1);a.equal(l.claims[0].result,'stored')
   a.equal(l.files.get(l.puts[0]).customMetadata.sha256,hash(img(ext)))
   a.equal(url,'https://img.yuriworld.org/'+l.puts[0])
 }
})
