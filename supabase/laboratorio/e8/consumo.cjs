'use strict'
// Calculadora de presupuestos. Nunca consulta cuentas ni acepta credenciales.
// Cada fila es [base, previsión incremental, cuota comprobada por el operador].
const fs=require('node:fs')
const assert=require('node:assert/strict')
const limites=Object.freeze({
  workerPeticionesDia:100000,workerCpuMs:10,workerMemoriaMB:128,
  subsolicitudesPorPeticion:50,conexionesSimultaneas:6,
  r2GBMes:10,r2AMes:1000000,r2BMes:10000000,
  baseMB:500,storageGB:1,egresoGBMes:5,edgeMes:500000,
  edgeMemoriaMB:256,edgeCpuMs:2000,edgeDuracionS:150
})
function evaluar(datos){
  assert.ok(datos&&typeof datos==='object'&&!Array.isArray(datos))
  assert.deepEqual(Object.keys(datos).sort(),Object.keys(limites).sort())
  return Object.entries(limites).map(([nombre,tope])=>{
    const fila=datos[nombre]
    assert.ok(Array.isArray(fila)&&fila.length===3&&fila.every(n=>Number.isFinite(n)&&n>=0))
    const [base,extra,cuota]=fila
    assert.ok(cuota>0)
    const techo=Math.min(cuota,tope)
    const previsto=base+extra
    assert.ok(Number.isFinite(previsto))
    return {nombre,previsto,techo,estado:previsto>=techo?'CANCELAR':
      previsto>=techo*0.8?'REVISAR':'DENTRO'}
  })
}
function ensayo(){
  const ficticio=Object.fromEntries(Object.entries(limites).map(([k,v])=>[k,[0,0,v]]))
  const ok=m=>evaluar({...ficticio,workerCpuMs:m}).find(x=>x.nombre==='workerCpuMs').estado
  assert.equal(ok([3,4,10]),'DENTRO')
  assert.equal(ok([6,2,10]),'REVISAR')
  assert.equal(ok([6,4,100]),'CANCELAR')
  assert.equal(ok([2,3,4]),'CANCELAR')
  for(const fila of [[-1,1,10],[null,0,10],[0,0,0],[0,0],['1',1,10]])assert.throws(()=>ok(fila))
  assert.throws(()=>evaluar({}))
  assert.throws(()=>evaluar({...ficticio,otra:true}))
  console.log('P01–P11 · 11 controles de presupuesto sintéticos. Sin mediciones de producción.')
}
const arg=process.argv[2]
if(arg==='--ensayo')ensayo()
else if(arg==='--plantilla'){
  const vacio=Object.fromEntries(Object.entries(limites).map(([k])=>[k,[null,null,null]]))
  console.log(JSON.stringify(vacio,null,2))
}else if(arg==='--evaluar'){
  try{
    const salida=evaluar(JSON.parse(fs.readFileSync(0,'utf8')))
    console.table(salida)
    if(salida.some(x=>x.estado!=='DENTRO'))process.exitCode=2
  }catch{
    console.error('BLOQUEADO · métricas ausentes o inválidas')
    process.exitCode=1
  }
}else{console.error('Usar --ensayo, --plantilla o --evaluar por entrada estándar');process.exitCode=1}
