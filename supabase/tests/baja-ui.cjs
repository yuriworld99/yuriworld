// El navegador no sale del laboratorio. Se interceptan todas las solicitudes.
const a=require('node:assert/strict')
const handle=require('../laboratorio/baja-http.cjs')
const {chromium}=require('playwright')
module.exports=async function navegador(fixture){
 const b=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']})
 try{
  for(const [i,mode,text] of [
   [2,'admin','administradoras'],[21,'permiso','verificar tus permisos'],
   [22,'cambio','sesión cambió'],[4,'rechazo','dependencias pendientes'],
   [23,'error','No pudimos confirmar'],[24,'recibo','No pudimos confirmar'],
   [77,'pausa','automática está pausada'],[25,'ok','Tu cuenta fue eliminada'],[26,'salida','sesión local']
  ]){
   const f=fixture(i),uid=f.args.uid
   const p=await b.newPage({viewport:{width:390,height:810},serviceWorkers:'block'})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('dialog',d=>d.accept())
   await p.exposeFunction('simular',async(name,opts)=>{
    a.equal(name,'baja-segura');a.equal(opts.body.expected,uid)
    if(mode==='pausa')return {data:{operation:opts.body.operation,status:'assisted'}}
    if(mode==='error')return {error:{message:'No disponible'}}
    if(mode==='recibo')return {data:{operation:'otro',status:'deleted'}}
    const response=await handle(new Request('http://localhost/baja-segura',{method:'POST',headers:opts.headers,body:JSON.stringify(opts.body)}),f.args)
    return {data:await response.json(),error:!response.ok}
   })
   await p.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin==='http://localhost'&&['/eliminar-cuenta.html','/js/eliminar-cuenta.js','/js/legal.js'].includes(url.pathname))return r.fulfill({path:'.'+url.pathname})
    return r.abort()
   })
   await p.addInitScript(({id,mode})=>{
    const user={id,email:'prueba@example.invalid'}
    window.envios=0;window.salidas=0
    window.supabaseClient={
     rpc:async n=>{if(n!=='es_administrador')throw Error(n);return {data:mode==='admin',error:mode==='permiso'}},
     auth:{
      getSession:async()=>({data:{session:{user}}}),
      getUser:async()=>({data:{user:mode==='cambio'?{id:'distinto'}:user}}),
      signInWithPassword:async()=>({data:{user,session:{access_token:'ficticio'}}}),
      signOut:async()=>{window.salidas++;return {error:mode==='salida'}}
     },
     functions:{invoke:(n,o)=>{window.envios++;return window.simular(n,o)}}
    }
   },{id:uid,mode})
   await p.goto('http://localhost/eliminar-cuenta.html')
   if(!['admin','permiso'].includes(mode)){
    await p.locator('#password').fill('solo-laboratorio')
    await p.locator('#palabra').fill('ELIMINAR')
    await p.locator('#boton-eliminar').click()
   }
   await p.getByText(text,{exact:false}).first().waitFor({timeout:4500})
   a.equal(await p.evaluate(()=>window.envios),['admin','permiso','cambio'].includes(mode)?0:1)
   a.equal(await p.evaluate(()=>window.salidas),['ok','salida'].includes(mode)?1:0)
   a.equal(f.store.calls,['ok','salida'].includes(mode)?2:0)
   a.ok(await p.locator('#asistencia').isVisible())
   const help=p.locator('#asistencia a')
   a.equal(await help.getAttribute('href'),'legal.html#privacidad')
   await p.addScriptTag({url:'http://localhost/js/legal.js'})
   const mail=await help.getAttribute('href')
   a.match(mail,/^mailto:[^?@]+@[^?@]+$/)
   a.equal(await help.textContent(),mail.slice(7))
   a.deepEqual(errors,[]);await p.close()
   console.log('Chromium',mode,'OK')
  }
 }finally{await b.close()}
}
