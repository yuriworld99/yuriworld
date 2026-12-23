// Contrato HTTP privado de laboratorio. Nunca exponer recuperar al navegador.
const {baja}=require('./baja.cjs')
module.exports=async function handle(request,{db,auth,store}){
 const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
 if(request.method!=='POST')return reply(405,{status:'invalid'})
 const match=/^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization')||'')
 if(!match)return reply(401,{status:'invalid'})
 const data=await request.json().catch(()=>null)
 if(!data || Object.keys(data).sort().join(',')!=='expected,operation' ||
    typeof data.expected!=='string'||typeof data.operation!=='string')return reply(400,{status:'invalid'})
 try{
  return reply(200,await baja({db,auth,store,token:match[1],...data}))
 }catch(e){
  // Sólo responder "blocked" si la validación inicial no llegó a preparar archivos.
  if(e.message==='DEPENDENCIAS' && e.preflight)return reply(200,{status:'blocked',operation:data.operation})
  return reply(409,{status:'review',operation:data.operation})
 }
}
