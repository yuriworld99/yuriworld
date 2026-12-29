'use strict'
// Sólo archivos locales. No imprime rutas, propietarios ni claves.
const {readFileSync}=require('node:fs')
const {hash}=require('../baja-cifrado.cjs')
const {verificar}=require('./privado.cjs')
try {
 const raw=readFileSync(process.argv[2])
 if(hash(raw)!=='c6daf094890b64d8d79e6a67042651500582ea5d3c31f7c9ef2710f420c4a80f')throw Error()
 const g=JSON.parse(raw)
 const check=verificar(g,'fc7e418a89c7a6ff3a85db61ec9d273968117bdfbaa2d1e8ee5f963f78f83fa3')
 if(!Object.values(g).flat().every(check.contiene))throw Error()
 console.log('E.7 · manifiesto local íntegro y reconocido',check.total)
}catch{console.error('MANIFIESTO_NO_VERIFICADO');process.exitCode=1}
