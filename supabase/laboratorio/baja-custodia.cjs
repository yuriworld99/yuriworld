// Envoltura de una clave de laboratorio para recuperación en otro proceso.
// El operador inyecta la clave privada sólo al recuperar. Nunca se serializa aquí.
const {constants,publicEncrypt,privateDecrypt,createSecretKey}=require('node:crypto')
function options(key,kid,type){
 if(key?.type!==type || key.asymmetricKeyType!=='rsa' ||
    !(key.asymmetricKeyDetails.modulusLength>=3072) || !/^[a-z0-9-]{1,32}$/.test(kid)){
  throw Error('CUSTODIA')
 }
 return {key,oaepHash:'sha256',oaepLabel:Buffer.from('YW2/recuperacion/'+kid),
  padding:constants.RSA_PKCS1_OAEP_PADDING}
}
function envolver(kid,key,publicKey){
 if(key?.type!=='secret'||key.symmetricKeySize!==32)throw Error('CUSTODIA')
 const bytes=key.export()
 try{return publicEncrypt(options(publicKey,kid,'public'),bytes)}
 finally{bytes.fill(0)}
}
function abrir(kid,wrapped,privateKey){
 let bytes
 try{
  bytes=privateDecrypt(options(privateKey,kid,'private'),wrapped)
  if(bytes.length!==32)throw Error()
  return createSecretKey(bytes)
 }catch{throw Error('CUSTODIA')}
 finally{bytes?.fill(0)}
}
module.exports={envolver,abrir}
