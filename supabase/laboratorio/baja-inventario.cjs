// Cruce offline de dos recorridos R2 y referencias pseudonimizadas.
// No lee variables de entorno ni usa red. Sólo emite agregados.
const check=ok=>{if(!ok)throw Error('INVENTARIO_INCOMPLETO')}
const hash=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h)
function listar(pages){
 const files=new Map(),seen=new Set()
 let cursor=null
 check(Array.isArray(pages)&&pages.length>0)
 for(const page of pages){
  check(page.cursor===cursor && !seen.has(cursor) && Array.isArray(page.objects))
  seen.add(cursor)
  for(const x of page.objects){
   check(hash(x.key)&&hash(x.version)&&!files.has(x.key)&&Number.isSafeInteger(x.bytes)&&x.bytes>=0)
   check(x.owner===null||hash(x.owner))
   check(x.pathOwner===null||hash(x.pathOwner))
   check(x.sha256===null||hash(x.sha256))
   files.set(x.key,x)
  }
  check(page.next===null || hash(page.next))
  cursor=page.next
 }
 check(cursor===null)
 return files
}
function cruzar({first,second,references,complete,scope}){
 check(complete===true && hash(scope) && Array.isArray(references))
 const start=listar(first),end=listar(second),refs=new Map(),digests=new Map()
 check(start.size===end.size)
 for(const [k,x] of start){
  const y=end.get(k)
  check(y && ['version','owner','pathOwner','bytes','sha256'].every(f=>x[f]===y[f]))
 }
 for(const r of references){
  check(hash(r.key)&&hash(r.actor))
  if(!refs.has(r.key))refs.set(r.key,new Set())
  refs.get(r.key).add(r.actor)
 }
 const report={objetos:end.size,bytes:0,sinReferencia:0,referenciasSinArchivo:0,compartidos:0,
  sinTitular:0,rutaDiscrepante:0,referenciaAjena:0,sinHuella:0,duplicadosAdicionales:0}
 for(const k of refs.keys())if(!end.has(k))report.referenciasSinArchivo++
 for(const [k,x] of end){
  report.bytes+=x.bytes
  check(Number.isSafeInteger(report.bytes))
  const users=refs.get(k)
  if(!users)report.sinReferencia++
  if(users?.size>1)report.compartidos++
  if(!x.owner)report.sinTitular++
  else{
   if(x.pathOwner!==x.owner)report.rutaDiscrepante++
   if(users&&[...users].some(u=>u!==x.owner))report.referenciaAjena++
  }
  if(!x.sha256)report.sinHuella++
  else if(digests.has(x.sha256)){
   check(digests.get(x.sha256)===x.bytes)
   report.duplicadosAdicionales++
  }else digests.set(x.sha256,x.bytes)
 }
 return report
}
if(require.main===module){
 try{console.log(JSON.stringify(cruzar(JSON.parse(require('node:fs').readFileSync(0,'utf8')))))}
 catch{console.error('Inventario incompleto, inconsistente o con cambios entre lecturas.');process.exitCode=1}
}
module.exports={cruzar}
