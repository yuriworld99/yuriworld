// Datos y proveedores exclusivamente en memoria. Sin credenciales.
import {readFileSync} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
import {crearWorker,verificarSupabase} from './subir-img.mjs'
import assert from 'node:assert/strict'
const bytes=JSON.parse(readFileSync(new URL('imagenes-prueba.json',import.meta.url)))
export const img=ext=>Buffer.from(bytes[ext],'base64')
export const uid='00000000-0000-0000-0000-000000000087'
export const otro='00000000-0000-0000-0000-000000000088'
export const origin='https://www.yuriworld.org'
export const token='Bearer laboratorio.sin.firma'
export const key='muro/'+uid+'/1700000000000-a1b2c3.jpg'
export const hash=b=>createHash('sha256').update(b).digest('hex')
export function solicitud({path=key,auth=token,method='PUT',headers={},body=img('jpg'),originHeader=origin}={}){
  const opts={method,headers:{'Content-Type':'image/jpeg',...headers}}
  if(auth!==null)opts.headers.Authorization=auth
  if(originHeader!==null)opts.headers.Origin=originHeader
  if(method==='PUT'){opts.body=body;opts.duplex='half'}
  return new Request('https://cargas.invalid/'+path,opts)
}
export function usuario(fields={}){return {id:uid,role:'authenticated',aud:'authenticated',is_anonymous:false,...fields}}
export function dobles(){
  const files=new Map(), opened=new Map(), claims=[], requests=[], puts=[]
  const lab={files,opened,claims,requests,puts,identity:usuario(),valid:true}
  const transport=async(url,options)=>{
    requests.push({url,options})
    if(lab.offline) throw Error('sin red')
    if(options.headers.Authorization!==token) return new Response(null,{status:401})
    return Response.json(lab.identity)
  }
  const verificar=verificarSupabase('sb_publishable_ficticia',transport)
  const coordinador={
    async abrir({op,uid,key,bearer,sha256,size}) {
      if(!lab.valid || bearer!==token) return null
      const row={op,uid,key,active:true,sha256,size}
      opened.set(op,row);return row
    },
    async cerrar(receipt){
      if(lab.lost)throw Error('acuse perdido')
      const row=opened.get(receipt.op)
      if(!row || row.uid!==receipt.uid || row.key!==receipt.key) return false
      opened.delete(row.op);claims.push(receipt);return true
    }
  }
  const bucket={
    async put(k,data,opts){
      puts.push(k)
      assert.equal(opts.onlyIf.get('If-None-Match'),'*')
      assert.equal(hash(data),Buffer.from(opts.sha256).toString('hex'))
      if(lab.before)await lab.before()
      if(files.has(k)) return null
      const item={key:k,version:randomUUID(),bytes:Buffer.from(data),size:data.length,
        httpMetadata:opts.httpMetadata,customMetadata:opts.customMetadata}
      files.set(k,item)
      if(lab.ambiguous) throw Error('corte después de almacenar')
      return lab.badAck ? {...item,key:'falso'} : item
    }
  }
  lab.coordinador=coordinador; lab.bucket=bucket;lab.verificar=verificar
  lab.worker=crearWorker({verificar,bucket,coordinador})
  lab.send=o=>lab.worker.fetch(solicitud(o))
  return lab
}
