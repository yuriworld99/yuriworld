// Formato binario YW2. Clave de envoltura sólo en el proceso privado del servidor.
// La clave activa y las anteriores se inyectan como KeyObject, nunca desde el Request.
const {randomBytes,createCipheriv,createDecipheriv,createHash}=require('node:crypto')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const requireOk=ok=>{if(!ok)throw Error('COPIA_INVALIDA')}
const MAX=32*1024*1024, META=512*1024
function seal(key,plain,aad){
 const iv=randomBytes(12)
 const c=createCipheriv('aes-256-gcm',key,iv)
 c.setAAD(aad)
 return Buffer.concat([iv,c.update(plain),c.final(),c.getAuthTag()])
}
function open(key,box,aad){
 requireOk(box.length>=28)
 const d=createDecipheriv('aes-256-gcm',key,box.subarray(0,12),{authTagLength:16})
 d.setAAD(aad)
 d.setAuthTag(box.subarray(-16))
 return Buffer.concat([d.update(box.subarray(12,-16)),d.final()])
}
function vault(active,keys){
 const get=id=>{
  const key=keys.get(id)
  requireOk(/^[a-z0-9-]{1,32}$/.test(id)&&key?.type==='secret'&&key.symmetricKeySize===32)
  return key
 }
 get(active)
 const context=(uid,op,id,until)=>Buffer.from(JSON.stringify(['YW2',uid,op,id,until]))
 return {
  encrypt(uid,op,files,until){
   const header=Buffer.from(JSON.stringify(files.map(({bytes,...meta})=>meta)))
   requireOk(files.length<=200&&header.length<=META)
   const size=Buffer.alloc(4)
   size.writeUInt32BE(header.length)
   const body=Buffer.concat([size,header,...files.map(x=>x.bytes)])
   const dek=randomBytes(32),aad=context(uid,op,active,until)
   try{
    requireOk(body.length<=MAX+META+4)
    const wrapped=seal(get(active),dek,aad)
    const encrypted=seal(dek,body,Buffer.concat([aad,wrapped]))
    return {kid:active,until,box:Buffer.concat([wrapped,encrypted])}
   }finally{dek.fill(0);body.fill(0)}
  },
  decrypt(uid,op,{kid,until,box}){
   requireOk(Buffer.isBuffer(box)&&box.length<=MAX+META+92)
   const aad=context(uid,op,kid,until),wrapped=box.subarray(0,60)
   let dek,plain
   try{
    dek=open(get(kid),wrapped,aad)
    plain=open(dek,box.subarray(60),Buffer.concat([aad,wrapped]))
    const len=plain.readUInt32BE(0)
    requireOk(len<=META)
    let offset=4+len
    const files=JSON.parse(plain.toString('utf8',4,offset))
    requireOk(Array.isArray(files)&&files.length<=200)
    for(const item of files){
     requireOk(item.owner===uid && Number.isSafeInteger(item.size) && item.size>=0)
     item.bytes=Buffer.from(plain.subarray(offset,offset+item.size))
     requireOk(item.bytes.length===item.size&&hash(item.bytes)===item.sha)
     offset+=item.size
    }
    requireOk(offset===plain.length)
    return files
   }catch{throw Error('COPIA_INVALIDA')}
   finally{dek?.fill(0);plain?.fill(0)}
  }
 }
}
module.exports={vault,hash}
