// Sólo en el clúster efímero creado por el laboratorio.
const a=require('node:assert/strict')
const {randomBytes,createSecretKey,randomUUID}=require('node:crypto')
const {vault}=require('../laboratorio/baja-cifrado.cjs')
const {recuperar}=require('../laboratorio/baja.cjs')

async function cutover({q,uid,fixture}){
 a.equal((await q(`select has_column_privilege('lector_reservas','laboratorio.bajas','files','select')
  or has_table_privilege('lector_reservas','laboratorio.bajas','insert,update,delete')
  or has_function_privilege('authenticated','laboratorio.proteger()','execute')
  or has_schema_privilege('lector_reservas','laboratorio','create') exceso`)).rows[0].exceso,false)
 const auto=async()=>a.equal((await fixture(70).run()).status,'assisted')
 const legacy=async()=>{
  for(const role of ['anon','authenticated']){
   await q('set role '+role)
   try{
    await a.rejects(()=>q('select public.eliminar_mi_cuenta()'),/permission denied/)
    await a.rejects(()=>q("delete from public.archivos_simulados where clave='propio'"),/permission denied/)
    await a.rejects(()=>q('update laboratorio.control set activo=true'),/permission denied/)
   }finally{await q('reset role')}
  }
 }
 await q("select set_config('test.uid',$1,false)",[uid(70)])
 await q('set role authenticated')
 await q("insert into public.archivos_simulados values(auth.uid(),'propio')")
 await a.rejects(()=>q('select public.eliminar_mi_cuenta()'),/Marcador inofensivo/)
 await q('reset role')
 // Ni una habilitación prematura ni un corte incompleto habilitan la baja.
 await q("update laboratorio.control set activo=true")
 await auto()
 await q("begin;revoke execute on function public.eliminar_mi_cuenta() from public,anon,authenticated;commit")
 await auto()
 await q("begin;revoke delete on public.archivos_simulados from public,anon,authenticated;update laboratorio.control set activo=false;commit")
 await legacy()
 await auto()
 await q('set role authenticated')
 a.equal((await q("select from public.archivos_simulados where clave='propio'")).rowCount,1)
 await q("insert into public.archivos_simulados values(auth.uid(),'nuevo')")
 await a.rejects(()=>q("insert into public.archivos_simulados values($1,'ajeno')",[uid(71)]),/row-level security/)
 await q('reset role')
 await q('update laboratorio.control set activo=true')
 const active=fixture(71)
 const original=active.store.remove.bind(active.store)
 active.store.remove=async file=>{
  const result=await original(file)
  await q("select set_config('test.uid',$1,false)",[uid(71)])
  await q('set role authenticated')
  try{
   await a.rejects(()=>q("insert into public.archivos_simulados values(auth.uid(),'en-carrera')"),/Cuenta reservada/)
  }finally{await q('reset role')}
  await q('update laboratorio.control set activo=false')
  return result
 }
 await a.rejects(active.run,/ESTADO/)
 a.equal(active.store.calls,1)
 a.equal(await active.restore(),'RESTAURADA')
 a.equal(active.store.files.size,2)
 await legacy()
 await auto()
 // Una concesión accidental también bloquea la vía automática.
 await q('grant execute on function public.eliminar_mi_cuenta() to public;update laboratorio.control set activo=true')
 await auto()
 await q('revoke execute on function public.eliminar_mi_cuenta() from public')
 await legacy()
 a.equal((await fixture(72).run()).status,'deleted')
 a.equal((await q("select from public.archivos_simulados")).rowCount,2)
 console.log('E36–39 corte gradual, clientes viejos, permisos, pausa en curso y retorno asistido OK')
}

async function recovery({q,uid,fixture,caja,keys}){
 // Vencimiento legítimo, con la fecha original autenticada en la copia.
 const f=fixture(73),u=uid(73),op=f.args.operation
 const until=Date.now()-60000
 const {hash}=require('../laboratorio/baja-cifrado.cjs')
 const entries=[...f.store.files.values()].map(x=>({...x,sha:hash(x.bytes),attributes:{custom:{tipo:'privado'},cacheControl:'60'}}))
 const sealed=caja.encrypt(u,op,entries,until)
 await q(`insert into laboratorio.bajas(uid,operation,estado,kid,files,fecha,vence)
 values($1,$2,'pendiente',$3,$4,to_timestamp($5::float8/1000)-interval '1 day',to_timestamp($5::float8/1000))`,
 [u,op,sealed.kid,sealed.box,until])
 f.store.files.clear()
 const recoveryKey=createSecretKey(randomBytes(32))
 const fresh=vault('nueva',new Map([...keys,['nueva',recoveryKey]]))
 const recover=(id,operation)=>recuperar({...f.args,uid:id,operation,vault:fresh})
 const stats=await f.args.db.vencidas(q,recover)
 a.deepEqual(stats,{restauradas:1,confirmadas:0,incidencias:0,vencidas:1})
 for(const x of entries){
  const item=f.store.files.get(x.name)
  a.deepEqual(item.attributes,x.attributes)
  a.equal(item.owner,u);a.equal(item.mime,x.mime);a.deepEqual(item.bytes,x.bytes)
 }
 a.equal((await q('select from laboratorio.bajas where files is not null')).rowCount,0)

 const race=fixture(74)
 race.store.removeR2=async()=>{throw Error('corte')}
 await a.rejects(race.run,/corte/)
 const put=race.store.upload.bind(race.store)
 const later=Buffer.from('posterior')
 race.store.upload=async(x,bytes,opts)=>{
  a.equal(opts.upsert,false)
  race.store.files.set(x.name,{...x,shared:false,version:87,bytes:later,size:later.length})
  return {error:'already exists'}
 }
 await a.rejects(race.restore,/RESTAURACION/)
 race.store.upload=put
 await a.rejects(race.restore,/CAMBIO_EXTERNO/)
 a.equal([...race.store.files.values()].find(x=>x.version===87).bytes.toString(),'posterior')
 a.equal((await q("select from laboratorio.bajas where uid=$1 and files is not null",[uid(74)])).rowCount,1)
 // El único pendiente conflictivo se conserva en el clúster descartable hasta su cierre.
 console.log('E40–41 vencimiento auténtico del fixture, metadatos y escritura posterior preservados OK')
}
module.exports={cutover,recovery}
