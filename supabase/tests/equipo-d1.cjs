// Laboratorio sin TCP. La tabla de autenticación es exclusivamente un contrato de FK.
const a=require('node:assert/strict')
module.exports=async({q,id,login,rpc,deny,auth,obra,cap})=>{
 const team='equipo_gestionar',member='integrante_gestionar',panel='equipo_consultar',transfer='transferencia_gestionar'
 const h=id(78),k=id(79),account=id(5),buyer=id(6)
 const remove={obra:h,accion:'eliminar_borrador',confirmar:'00000000-0000-0000-0000-000000000078',version:1}
 await q(`reset role;begin;
 create table auth.users(id uuid primary key);
 insert into auth.users select id from profiles;
 alter table profiles add foreign key(id) references auth.users on delete cascade;
 insert into fanfic_escritores(user_id,habilitado) values('${account}',true),('${buyer}',true);
 insert into fanfic_historias(id,autor_id,titulo) values('${h}','${account}','Borrador');
 insert into fanfic_capitulos(id,historia_id,titulo,orden) values('${k}','${h}','Capítulo',1)`)
 // La cuenta 5 sigue en el equipo 13 del ensayo de cupos. Aislar la obra 78
 // exige una salida explícita, no una baja en cascada de la otra colaboración.
 await auth(5);await rpc(member,{obra:id(13),accion:'salir'})
 await rpc(team,{obra:h,accion:'crear'})
 await q(`reset role;insert into fanfic_integrantes values('${h}','${buyer}','coautor',true);
 insert into fanfic_asignaciones(obra,usuario,cap) values('${h}','${buyer}','${k}')`)
 await auth(6);await rpc('editorial_comentar',{obra:h,cap:k,texto:'Prueba',accion:'crear'})
 const refuse=async(fn,re)=>{await q('savepoint refusal');await a.rejects(fn,re);await q('rollback to refusal')}
 await refuse(()=>rpc(team,remove),/propietario/)
 await auth(5);await refuse(()=>rpc(team,remove),/Disolvé/)
 await q('reset role;savepoint origin')
 const del=()=>q('delete from auth.users where id=$1',[account])
 await refuse(del,/foreign key/)
 await auth(5);await rpc(member,{obra:h,accion:'disolver'})
 await q('reset role')
 for(const t of ['integrantes','asignaciones'])a.equal((await q('select * from fanfic_'+t+' where obra=$1',[h])).rowCount,0)
 await refuse(del,/foreign key/)
 await q("savepoint reopening");await auth(5);await rpc(team,{obra:h,accion:"crear"})
 a.deepEqual(await rpc("editorial_comentar",{obra:h,cap:k,accion:"lista"}),[])
 await q("rollback to reopening")
 await auth(5);await refuse(()=>rpc(team,{...remove,version:99}),/eliminar/)
 await q("reset role;insert into fanfic_apuntes(autor_id,historia_id,tipo,titulo) values('"+account+"','"+h+"','nota','Privada')")
 await auth(5);await refuse(()=>rpc(team,remove),/foreign key/)
 await q("reset role;delete from fanfic_apuntes where historia_id='"+h+"'")
 await auth(5);await rpc(team,remove);await q('reset role');await del()
 a.equal((await q('select * from fanfic_historias where id=$1',[h])).rowCount,0)
 a.equal((await q("select * from fanfic_comentarios_editoriales where obra=$1 and cap is null and estado='archivada'",[h])).rowCount,1)
 a.equal((await q("select * from fanfic_contribuciones where obra=$1 and evento like 'Crédito%'",[h])).rowCount,1)
 await q("rollback to origin;update fanfic_historias set ficha=jsonb_build_object('derivada',true),sinopsis='Obra',visibilidad='publicada' where id='"+h+"';update fanfic_capitulos set estado='publicado',contenido='Fin' where id='"+k+"'")
 const offer={obra:h,usuario:buyer,accion:'transferir'}
 await auth(5)
 const take={obra:h,accion:'aceptar',id:await rpc(transfer,offer)}
 await rpc(transfer,{...take,accion:'cancelar'})
 await auth(6);await refuse(()=>rpc(transfer,take),/disponible/)
 await auth(5);take.id=await rpc(transfer,offer)
 await q('reset role;savepoint clean')
 for(const sql of [
  "insert into bloqueos(bloqueador_id,bloqueado_id) values('"+buyer+"','"+account+"')",
  "delete from administradores where user_id='"+account+"'",
  "insert into fanfic_versiones(capitulo,titulo,contenido) values('"+k+"','Versión','Texto')"
 ]){
  await q(sql);await auth(6);await refuse(()=>rpc(transfer,take),/dependencias/);await q('rollback to clean')
 }
 await auth(6)
 await q("select set_config('request.jwt.claims',jsonb_set(current_setting('request.jwt.claims')::jsonb,'{amr,0,timestamp}','1')::text,true)")
 await refuse(()=>rpc(transfer,{...take,timestamp:Date.now()}),/sesión/)
 await auth(6);await rpc(transfer,take)
 // El titular anterior sigue siendo coautor hasta su salida expresa.
 await q('reset role');await refuse(del,/foreign key/)
 await auth(5);await rpc(member,{obra:h,accion:'salir'})
 await q('reset role');await del()
 a.equal((await q("select * from fanfic_contribuciones where actor=$1 and evento like 'Crédito autorizado antes%'",[buyer])).rowCount,1)
 a.equal((await q('select * from fanfic_historias where id=$1 and autor_id=$2',[h,buyer])).rowCount,1)
 await q('rollback')
 console.log('D101–D104 · disolución, eliminación explícita, cascadas y AMR sintético OK')
 await q('reset role;begin')
 const profile='perfil_literario',editor='editorial_capitulo',proposal='propuesta_gestionar',task='tarea_gestionar'
 await login(1)
 const me={accion:'guardar',revision:0,visible:true,alias:'Ada'}
 a.equal((await rpc(profile,me)).metricas,null)
 await q(`reset role;
 insert into fanfic_votos(capitulo_id,usuario_id) values('${id(21)}','${id(2)}');
 insert into fanfic_resenas(historia_id,usuario_id,texto,estrellas) values('${obra}','${id(2)}','Una reseña',4);
 insert into fanfic_seguimientos_escritores(escritor_id,usuario_id) values('${id(1)}','${id(2)}')`)
 await login(1)
 a.deepEqual((await rpc(profile,{...me,revision:1,estadisticas:true})).metricas,{obras:1,capitulos:2,media:4,votos:1,seguidores:1,colaboraciones:0})
 await q("reset role;update fanfic_resenas set moderada=true;update fanfic_capitulos set moderado=true where orden=21")
 await login(1);const reduced=(await rpc(profile)).metricas
 a.equal(reduced.media,null);a.equal(reduced.votos,0);a.equal(reduced.capitulos,1)
 await q("reset role;insert into bloqueos(bloqueador_id,bloqueado_id) values('"+id(1)+"','"+id(2)+"')")
 await login(1);a.equal((await rpc(profile)).metricas.seguidores,0)
 await login(2);a.equal(await rpc(profile,{usuario:id(1)}),null)
 await q('rollback;begin');await login(1)
 const c=await rpc(editor,{accion:'leer',cap})
 await rpc('revision_gestionar',{accion:'crear',texto:'Revisá',cap,version:c.version})
 await rpc(task,{accion:'crear',texto:'Corregí',usuario:id(2),vence:'2030-01-01T00:00Z'})
 await q("reset role;update fanfic_historias set programada=now()+interval '5 days',destino='"+cap+"' where id='"+obra+"'")
 await login(2)
 a.deepEqual((await rpc(task,{accion:'agenda'})).map(x=>x.clase).sort(),['Asignación','Publicación programada','Revisión pendiente','Tarea'])
 await login(1);await rpc('asignacion_gestionar',{accion:'quitar',cap,usuario:id(2)})
 await login(2);a.deepEqual((await rpc(task,{accion:'agenda'})).map(x=>x.clase),['Tarea'])
 await q('rollback;begin');await login(2)
 const src={accion:'crear',cap,operacion:0,original:c.documento.ops[0].insert,texto:'Cambio\n',version:c.version}
 await refuse(()=>rpc(proposal,{...src,original:'Suplantado'}),/Fragmento/)
 const first=await rpc(proposal,src),second=await rpc(proposal,src)
 await login(1)
 const compare=(await rpc(proposal,{accion:'lista',cap})).find(x=>x.id===first)
 a.equal(compare.original,src.original);a.equal(compare.base,c.version)
 await rpc(proposal,{accion:'aceptar',id:first,cap,yuri:true})
 const result=await rpc(editor,{accion:'leer',cap})
 c.documento.ops[0].insert=src.texto;a.deepEqual(result.documento,c.documento)
 await refuse(()=>rpc(proposal,{accion:'aceptar',id:second,cap,yuri:true}),/desactualizada/)
 await q('rollback')
 console.log('D105–D107 · métricas, calendario y fragmentos OK')
}
