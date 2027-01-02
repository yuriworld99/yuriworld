const {readFileSync, readdirSync} = require('node:fs')
const {Client} = require('pg')
const assert = require('node:assert/strict')
const {db,q,login,id,setup} = require('./social.cjs')
const migracion = nombre => readFileSync('supabase/migrations/'+readdirSync('supabase/migrations')
  .find(n=>n.endsWith('_fanfic_'+nombre+'.sql')),'utf8')
const sql=migracion('eventos')
const cuenta = n=>id(n).replace(/^(.{8})(....)(....)(....)/,'$1-$2-$3-$4-')
const rpc=(nombre,p,c=db)=>c.query('select public.fanfic_'+nombre+'($1::jsonb) as r',[p]).then(r=>r.rows[0].r)
const consultar=(p,c)=>rpc('eventos_consultar',p,c)
const gestionar=(p,c)=>rpc('evento_gestionar',p,c)
const participar=(p,c)=>rpc('evento_participar',p,c)
const iso=min=>new Date(Date.now()+min*60000).toISOString()
const bases=(titulo='Cartas de verano')=>({accion:'crear',titulo,clase:'reto',
  consigna:'Escribí una carta de amor entre dos viajeras.',reglas:'Una obra Yuri/GL por participante.',
  inicio:iso(-60),fin:iso(6000),yuri:true})
const datos=async()=>{
  await setup()
  for(const n of ['biblioteca','estudio','colaboraciones'])await q(migracion(n))
  await q(`update public.fanfic_escritores set habilitado=true;
    insert into public.fanfic_escritores(user_id,habilitado) values ('${id(2)}',true);
    insert into profiles(id,username) values ('${id(4)}','Sol');
    insert into administradores(user_id) values ('${id(4)}');
    insert into fanfic_historias(id,autor_id,titulo,visibilidad,publicada_el,ficha)
    values ('${id(12)}','${id(2)}','Luces de invierno','publicada',now(),'{"derivada":true,"edad":"16+"}'),
           ('${id(13)}','${id(2)}','Borrador secreto','borrador',null,'{"derivada":true}');
    insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido,estado)
      values('${id(24)}','${id(12)}','Luz',1,'Dos viajeras se encuentran en el andén.','publicado');
    alter default privileges in schema public grant all on tables to authenticated,anon;
    alter default privileges in schema public grant execute on functions to authenticated,anon;
    commit`)
}
async function instalar(){
  await q('begin')
  await assert.rejects(q(sql+'\nselect 1/0;'),{code:'22012'})
  await q('rollback')
  assert.equal((await q("select to_regclass('public.fanfic_eventos') as t")).rows[0].t,null)
  await q('begin'); await q(sql); await q('commit')
  await q('begin')
  await assert.rejects(q(sql),{code:'42P07'})
  await q('rollback')
  console.log('Instalación, fallo atómico y duplicado OK')
}
const abrir=async datos=>{
  const ev=await gestionar({...bases(),...datos})
  await gestionar({accion:'publicar',evento:ev.id,revision:1})
  return ev.id
}
const alta=(evento,obra=12)=>({accion:'inscribir',evento,obra:id(obra),revision:0,evento_revision:2,bases:true})
const decidir=(evento,i,accion)=>({evento,inscripcion:i.id,revision:i.revision,accion})
const ver=(evento,vista='obras',pagina=0)=>consultar({evento,vista,pagina})
const xact=async(fn)=>{await q('reset role;begin');try{await fn()}finally{await q('rollback')}}
async function seguridad(){
  const tablas=(await q(`select c.relrowsecurity,
      has_table_privilege(r.rolname,c.oid,'select,insert,update,delete,truncate,references,trigger') permiso
      from pg_class c cross join pg_roles r where c.relname in ('fanfic_eventos','fanfic_inscripciones')
      and r.rolname in ('anon','authenticated')`)).rows
  assert.equal(tablas.length,4)
  assert(tablas.every(t=>t.relrowsecurity&&!t.permiso))
  const permisos=await q(`select p.proname, p.prosecdef, p.proconfig, has_function_privilege('anon',p.oid,'execute') anon,
    has_function_privilege('authenticated',p.oid,'execute') aut
    from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'ff11_%' or p.proname like 'fanfic_evento%')`)
  assert.equal(permisos.rowCount,5)
  for(const f of permisos.rows){
    assert(!f.anon); assert.equal(f.aut,f.proname.startsWith('fanfic_'))
    assert.equal(f.prosecdef,f.aut)
    assert.deepEqual(f.proconfig,['search_path=""'])
  }
  for(const u of [0,3,1]){
    await login(u)
    for(const tabla of ['fanfic_eventos','fanfic_inscripciones']){
      await assert.rejects(q('select * from '+tabla),{code:'42501'})
      await assert.rejects(q('delete from '+tabla+' where false'),{code:'42501'})
    }
    if(u!==1) for(const f of [consultar,gestionar,participar])
      await assert.rejects(f({}),u?/Solo administración/:/permission denied/)
  }
  for(const f of [consultar,gestionar,participar])await assert.rejects(f({sesion:id(2)}),{code:'42501'})
  await assert.rejects(gestionar({...bases(),yuri:false}),/Yuri/)
  await assert.rejects(gestionar({...bases(),fin:iso(-65)}),{code:'23514'})
  await assert.rejects(gestionar({...bases(),titulo:'  '}),/bases/)
  await assert.rejects(consultar({vista:'otra'}),/inválida/)
  await assert.rejects(consultar({pagina:-1}),/inválida/)
  console.log('Acceso, RLS, roles, funciones privadas, fechas y Yuri/GL OK')
}
async function ciclo(){
  await login(1)
  const e=await gestionar({...bases(),creador:id(2),estado:'publicado'})
  const evento=e.id, editar={...bases('Un andén'),accion:'editar',evento,revision:1}
  assert.equal((await consultar({})).items.length,0)
  assert.equal((await consultar({vista:'borradores'})).items.length,1)
  await xact(async()=>{
    await q("delete from administradores where user_id=$1",[id(1)])
    await login(2)
    await assert.rejects(ver(evento),/no disponible/)
  })
  await login(2)
  await assert.rejects(ver(evento),/no disponible/)
  await assert.rejects(gestionar(editar),/no disponible/)
  await login(1)
  await gestionar(editar)
  await assert.rejects(gestionar(editar),/desactualizada/)
  await gestionar({accion:'publicar',revision:2,evento})
  await assert.rejects(gestionar({...editar,revision:3}),/publicadas/)
  assert.equal((await ver(evento)).evento.titulo,'Un andén')
  const prox=await abrir({inicio:iso(80)})
  assert.equal((await ver(prox)).evento.etapa,'proximo')
  await assert.rejects(participar(alta(prox,11)),/plazo/)
  await gestionar({evento:prox,revision:2,accion:'cancelar',cierre:'Cambio de fechas'})
  await assert.rejects(participar(alta(prox,11)),/no disponible/)
  assert.equal((await consultar({vista:'archivo'})).items[0].etapa,'cancelado')
  const ev=await abrir()
  await login(2)
  assert.deepEqual((await ver(ev,'elegir')).items.map(h=>h.obra),[cuenta(12)])
  await assert.rejects(participar(alta(ev,13)),/no disponible/)
  await assert.rejects(participar({...alta(ev,11),autor:id(1)}),/no disponible/)
  await assert.rejects(participar({...alta(ev),bases:false}),/bases/)
  await assert.rejects(participar({...alta(ev),evento_revision:1}),/bases/)
  const i=await participar(alta(ev))
  assert.equal((await ver(ev)).propia.estado,'pendiente')
  assert.equal((await consultar({vista:'mis'})).items.length,1)
  assert.equal((await ver(ev,'revision')).items.length,0)
  await assert.rejects(participar(decidir(ev,i,'aceptar')),/no disponible/)
  await login(1)
  assert.equal((await ver(ev)).items.length,0)
  assert.equal((await ver(ev,'revision')).items.length,1)
  await assert.rejects(participar(decidir(evento,i,'aceptar')),/no disponible/)
  await assert.rejects(participar(decidir(ev,i,'retirar')),/no disponible/)
  await assert.rejects(participar(decidir(ev,i,'rechazar')),/motivo/)
  const aceptada=await participar(decidir(ev,i,'aceptar'))
  await assert.rejects(participar(decidir(ev,i,'rechazar')),/desactualizada/)
  assert.equal((await ver(ev)).items[0].titulo,'Luces de invierno')
  await login(2)
  const retirada=await participar(decidir(ev,aceptada,'retirar'))
  assert.equal((await ver(ev)).items.length,0)
  const segunda=await participar({...alta(ev),inscripcion:i.id,revision:retirada.revision})
  assert.equal(segunda.id,i.id)
  assert.equal(segunda.revision,4)
  await login(1)
  await participar({...decidir(ev,segunda,'rechazar'),motivo:'Fuera de tema'})
  assert(!JSON.stringify(await ver(ev)).includes('Fuera de tema'))
  await login(2)
  assert.equal((await ver(ev)).propia.motivo,'Fuera de tema')
  assert.equal((await ver(ev)).evento.elegible,false)
  console.log('Borrador privado, edición, publicación, cancelación, elegibilidad, moderación y retiro OK')
}
async function privacidad(){
  await login(1);const evento=await abrir()
  await login(2);const i=await participar(alta(evento))
  await login(1);await participar(decidir(evento,i,'aceptar'))
  for(const ocultar of [
    "update fanfic_historias set visibilidad='retirada'",
    "update fanfic_historias set publicada_el=now()+interval '1 day'",
    "update fanfic_historias set ficha=null",
    "update fanfic_capitulos set moderado=true",
    "update fanfic_capitulos set estado='borrador'",
    "update fanfic_capitulos set publicado_el=now()+interval '1 day'",
    "update fanfic_historias set destino='"+id(24)+"' where id='"+id(12)+"'",
    "delete from administradores where user_id='"+id(2)+"'",
    "insert into bloqueos(bloqueador_id,bloqueado_id) values ('"+id(2)+"','"+id(1)+"')"
  ])await xact(async()=>{
    await q(ocultar);await login(1)
    const r=await ver(evento)
    assert.equal(r.items.length,0,ocultar)
    assert(!JSON.stringify(r).includes('Luces de invierno'))
  })
  await login(1)
  const otra=await abrir()
  await q("reset role;update fanfic_escritores set bloqueado=true where user_id='"+id(2)+"'")
  await login(2)
  await assert.rejects(participar(alta(otra)),/sin permiso/)
  assert.equal((await ver(evento)).items.length,1)
  await q("reset role;update fanfic_escritores set bloqueado=false")
  await login(2)
  const pendiente=await participar(alta(otra))
  await login(1)
  const fin={evento:otra,accion:'finalizar',revision:2,cierre:'Gracias por participar.'}
  await assert.rejects(gestionar(fin),/plazo/)
  await q("reset role;update fanfic_eventos set fin=now() where id='"+otra+"'")
  await login(1)
  await assert.rejects(gestionar(fin),/por revisar/)
  await assert.rejects(participar(alta(otra,11)),/plazo/)
  await participar(decidir(otra,pendiente,'aceptar'))
  await gestionar(fin)
  assert.equal((await ver(otra)).evento.etapa,'finalizado')
  assert.equal((await ver(otra)).items.length,1)
  await xact(async()=>{
    await q("delete from fanfic_historias where id=$1",[id(12)])
    assert.equal((await q("select count(*)::int n from fanfic_inscripciones where obra=$1",[id(12)])).rows[0].n,0)
    assert.equal((await q("select * from fanfic_eventos where id=$1",[otra])).rowCount,1)
  })
  await assert.rejects(participar(decidir(otra,pendiente,'aceptar')),/no disponible/)
  console.log('Bloqueo, sanción, despublicación, capítulos privados, plazo y archivo OK')
}
// Retener el evento en A hasta comprobar en pg_blocking_pids que B realmente está esperando.
async function carreras(){
  const b=new Client()
  await b.connect()
  try{
    await b.query("set statement_timeout='6s'")
    async function competir(usuario,segundo,primero,escritura){
      await login(usuario);await login(segundo,b)
      await q('begin')
      let respuesta
      try{
        const ganador=await primero()
        respuesta=escritura(b).then(data=>({data}),err=>({error:err.message}))
        const limite=Date.now()+3000
        while(!(await q('select pg_backend_pid()=any(pg_blocking_pids($1)) as espera',[b.processID])).rows[0].espera){
          if(Date.now()>limite)throw Error('No se observó la espera de la segunda sesión')
          await new Promise(r=>setTimeout(r,12))
        }
        await q('commit')
        const r=await respuesta
        assert.match(r.error,/desactualizada|no disponible/)
        return ganador
      } finally {await q('rollback');await respuesta}
    }
    await login(1)
    const evento=await abrir()
    const ins=await competir(2,2,()=>participar(alta(evento)),c=>participar(alta(evento),c))
    await competir(1,2,()=>participar(decidir(evento,ins,'aceptar')),c=>participar(decidir(evento,ins,'retirar'),c))
    assert.equal((await ver(evento)).items.length,1)
    const cancel=await abrir()
    await competir(1,2,()=>gestionar({evento:cancel,accion:'cancelar',revision:2,cierre:'Suspensión'}),c=>participar(alta(cancel),c))
    assert.equal((await ver(cancel)).items.length,0)
    await login(1)
    const e=await gestionar(bases())
    const cambio={...bases(),accion:'editar',evento:e.id,revision:1}
    await competir(1,1,()=>gestionar(cambio),c=>gestionar(cambio,c))
    assert.equal((await ver(e.id)).evento.revision,2)
    console.log('Cuatro esperas reales verificadas, una sola escritura confirmada por carrera OK')
  } finally {await b.end()}
}
async function volumen(){
  await xact(async()=>{
    await q(`insert into fanfic_eventos(creador,clase,titulo,consigna,reglas,inicio,fin,estado)
      select '${id(1)}','reto','Reto '||n,'Escritura','Sólo Yuri/GL',now(),now()+interval '1 day','publicado'
      from generate_series(1,1000)n`)
    await login(2)
    const t=Date.now(), paginas=[]
    for(const pagina of [0,1,2]) paginas.push(await consultar({pagina}))
    const items=paginas.flatMap(r=>r.items.map(e=>e.id))
    assert.equal(new Set(items).size,60);assert(paginas.every(x=>x.mas&&x.items.length===20))
    console.log('1.000 eventos extra, tres páginas estables',Date.now()-t,'ms')
  })
}
async function recuperar(){
  const consulta=`select (select jsonb_agg(e order by id) from fanfic_eventos e) as eventos,
    (select jsonb_agg(i order by id) from fanfic_inscripciones i) as inscripciones`
  await xact(async()=>{
    const antes=(await q(consulta)).rows[0]
    await q('delete from fanfic_inscripciones; delete from fanfic_eventos')
    for(const tabla of ['eventos','inscripciones']){
      await q('insert into public.fanfic_'+tabla+' select * from jsonb_populate_recordset(null::public.fanfic_'+tabla+',$1::jsonb)',[JSON.stringify(antes[tabla])])
    }
    assert.deepEqual((await q(consulta)).rows[0],antes)
    console.log('Recuperación JSON en clúster aislado OK',antes.eventos.length,antes.inscripciones.length)
  })
}
async function run(){
  await datos()
  await instalar()
  await seguridad()
  await ciclo()
  await privacidad()
  await carreras()
  await volumen()
  await recuperar()
  await q('reset role')
  assert.equal((await q('select * from push_local')).rowCount,0)
  assert.equal((await q('select * from notificaciones')).rowCount,0)
  await require('./eventos-ui.cjs')({q,login,abrir})
}
run().catch(e=>{console.error(e.message,e.where,e.stack);process.exitCode=1}).finally(()=>db.end())
