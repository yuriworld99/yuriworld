// Sólo en la vista del Estudio. No persistir Deltas ni comentarios privados.
async function espacioEquipo({params,el,cuerpo,usuario,pedir,db,sesion,vista,estado,mensaje,refrescar,vigente}){
 const obra=params.get('obra'),cap=params.get('cap'),seccion=params.get('s'),desde=Math.max(0,Number(params.get('desde'))||0);
 const roles=['coautor','editor','corrector','beta','colaborador'];
 const rpc=(n,p={})=>pedir(db.rpc('fanfic_'+n,{p:{obra,cap:cap==='nuevo'?null:cap,desde,...p}}));
 const url=p=>'#estudio?'+new URLSearchParams({v:'equipo',...p});
 const caja=(padre=cuerpo,clase='e9-card')=>{const x=el(padre,'div','');x.className=clase;return x};
 const fila=p=>caja(p,'fila');
 function enlace(p,t,d){const x=el(p,'a',t);x.href=typeof d==='string'?d:url(d);x.className='bib-btn';return x}
 function campo(p,t,tipo='text',valor=''){
  const l=el(p,'label',t),x=el(l,Array.isArray(tipo)?'select':tipo==='textarea'?'textarea':'input','');
  if(Array.isArray(tipo))for(const [k,v] of tipo.map(z=>Array.isArray(z)?z:[z,z]))el(x,'option',v).value=k;
  else if(tipo!=='textarea')x.type=tipo;
  if(tipo==='checkbox')x.checked=!!valor;else if(valor!==''||!Array.isArray(tipo))x.value=valor;
  x.setAttribute('aria-label',t);return x;
 }
 let ocupado=false;
 function boton(p,t,fn,confirmar=false){
  const b=el(p,'button',t);
  b.onclick=async()=>{
   if(ocupado||confirmar&&!confirm(t+' · ¿Confirmás esta operación?'))return;
   ocupado=true;b.disabled=true;estado.textContent='Procesando…';
   try{await sesion();await fn();if(vigente()){vista.sucio=false;refrescar('Operación confirmada.')}}catch(e){
    if(vigente()){estado.textContent=mensaje(e);estado.scrollIntoView({block:'nearest'});}
   }finally{ocupado=false;b.disabled=false}
  };return b;
 }
 const accion=(p,t,n,d,confirmar=false)=>boton(p,t,()=>rpc(n,typeof d==='function'?d():d),confirmar);
 function paginas(n){
  const f=fila(cuerpo),args=Object.fromEntries(params);
  if(desde)enlace(f,'Anterior',{...args,desde:desde-20});
  if(n>=20)enlace(f,'Siguiente',{...args,desde:desde+20});
 }
 const titulo=(p,t)=>el(p,'h3',t),texto=(p,t)=>el(p,'p',t);
 const nav=fila(cuerpo);
 enlace(nav,'Mis equipos',{});enlace(nav,'Mi perfil literario',{s:'perfil'});enlace(nav,'Directorio',{s:'directorio'});
 if(seccion==='directorio'){
  const q=campo(cuerpo,'Alias, género o especialidad','search',params.get('q')||'');
  const b=el(cuerpo,'button','Buscar perfiles');b.onclick=()=>location.hash=url({s:seccion,q:q.value});
  const lista=await rpc('escritores_buscar',{q:q.value});
  for(const f of lista)enlace(cuerpo,f.alias+(f.disponible?' · Disponible':''),{s:'perfil',u:f.usuario});
  if(!lista.length)texto(cuerpo,'No hay perfiles visibles con ese criterio.');return paginas(lista.length);
 }
 if(seccion==='perfil'){
  const u=params.get('u')||usuario,datos=await rpc('perfil_literario',{usuario:u}),p=caja();
  if(u===usuario){
   titulo(p,'Identidad literaria');
   const x=datos||{},alias=campo(p,'Alias','text',x.alias),bio=campo(p,'Biografía','textarea',x.bio);
   const tags=campo(p,'Géneros separados por comas','text',x.generos?.join(', ')),skills=campo(p,'Especialidades','text',x.especialidades?.join(', '));
   const visible=campo(p,'Mostrar perfil y obras publicadas en el directorio','checkbox',x.visible);
   const disponible=campo(p,'Disponible para colaborar','checkbox',x.disponible),stats=campo(p,'Mostrar estadísticas de obras, valoraciones, votos, seguidores y colaboraciones','checkbox',x.estadisticas);
   const items=x=>x.value.split(',').map(t=>t.trim()).filter(Boolean);
   accion(p,'Guardar perfil','perfil_literario',()=>({accion:'guardar',revision:x.revision||0,alias:alias.value,bio:bio.value,generos:items(tags),especialidades:items(skills),visible:visible.checked,disponible:disponible.checked,estadisticas:stats.checked}));
  }else if(!datos)return texto(p,'Perfil no disponible.');
  else{
   titulo(p,datos.alias);texto(p,datos.bio);texto(p,[...datos.generos,...datos.especialidades].join(' · '));
   if(datos.obras?.length)boton(p,datos.sigo?'Dejar de seguir':'Seguir',()=>pedir(db.rpc('fanfic_social',{accion:'escritor',h:datos.obras[0].id,numero:datos.sigo?0:1})));
  }
  if(datos){
   titulo(p,'Portafolio');if(datos.metricas){
    const grid=caja(p,'e9-dos');
    for(const [k,label] of Object.entries({obras:'Obras publicadas',capitulos:'Capítulos',media:'Valoración media',votos:'Votos',seguidores:'Seguidores',colaboraciones:'Colaboraciones reconocidas'}))
     texto(grid,label+' · '+(datos.metricas[k]??'Sin valoraciones'));
   }
   for(const o of datos.obras||[])enlace(p,o.titulo,'#catalogo?ficha='+o.id);
   if(!datos.obras?.length)texto(p,'Todavía sin obras publicadas.');
   if(datos.creditos?.length)titulo(p,'Créditos autorizados');
   for(const o of datos.creditos||[])enlace(p,o.titulo+' · '+o.rol,'#catalogo?ficha='+o.id);
   paginas(Math.max(datos.obras?.length||0,datos.creditos?.length||0));
  }return;
 }
 const data=await rpc('equipo_consultar');
 if(!obra){
  texto(cuerpo,'Tu identificador para recibir invitaciones · '+usuario);
  const hero=caja(cuerpo,'e9-hero');el(hero,'small','ESTUDIO · YURI / GL');titulo(hero,'Escribir en equipo');
  texto(hero,'Compartí solo los capítulos que elijas. Tus apuntes y objetivos siguen siendo privados.');
  titulo(cuerpo,'Invitaciones y solicitudes');
  if(!data.avisos?.length)texto(cuerpo,'No tenés invitaciones pendientes.');
  for(const x of data.avisos||[]){
   const p=caja();titulo(p,x.titulo);texto(p,x.clase+' · '+x.rol+' · '+(x.emisor===usuario?x.destino:x.emisor)+' · Vence '+new Date(x.vence).toLocaleString());
   if(x.clase==='transferir'){texto(p,'Transferencias deshabilitadas.');continue;}
   for(const a of x.destino===usuario?['aceptar','rechazar']:['cancelar'])accion(p,a,x.clase==='transferir'?'transferencia_gestionar':'invitacion_gestionar',{obra:x.obra,id:x.id,accion:a},true);
  }
  if(data.tareas?.length)titulo(cuerpo,'Tareas recibidas');
  for(const x of data.tareas||[])enlace(cuerpo,x.texto+' · '+new Date(x.vence).toLocaleDateString(),{obra:x.obra,s:'tareas'});
  titulo(cuerpo,'Historias y convocatorias');
  if(!data.equipos?.length)texto(cuerpo,'No hay historias disponibles.');
  const g=caja(cuerpo,'e9-dos');
  for(const x of data.equipos||[]){
   const p=caja(g);el(p,'small',x.rol||'Convocatoria abierta');titulo(p,x.titulo);
   if(!x.rol){const r=campo(p,'Rol solicitado',roles);accion(p,'Solicitar acceso','invitacion_gestionar',()=>({obra:x.id,accion:'solicitar',rol:r.value}));}
   else if(x.activo)enlace(p,'Abrir equipo',{obra:x.id});
   else {
    accion(p,'Crear equipo','equipo_gestionar',{obra:x.id,accion:'crear'},true);
    if(x.activo===false&&x.visibilidad==='borrador'){
     enlace(p,'Exportar antes de eliminar','#estudio?v=exportar&h='+x.id);
     accion(p,'Eliminar borrador disuelto · '+x.titulo,'equipo_gestionar',{obra:x.id,accion:'eliminar_borrador',confirmar:x.id,version:x.version},true);
    }
   }
  }
  return paginas(Math.max(data.tareas?.length||0,data.equipos?.length||0,data.avisos?.length||0));
 }
 const owner=data.rol==='propietario',gestor=owner||['coautor','editor'].includes(data.rol);
 const tabs=fila(cuerpo);
 for(const [s,n] of Object.entries({inicio:'Integrantes',caps:'Capítulos',tareas:'Tareas y calendario',actividad:'Contribuciones'}))enlace(tabs,n,{obra,s});
 const nombre=u=>data.miembros.find(m=>m.usuario===u)?.alias||u||'Cuenta desvinculada';
 const miembros=data.miembros.map(x=>[x.usuario,nombre(x.usuario)+' · '+x.rol]);
 if(seccion==='actividad'){
  const lista=await rpc('contribuciones_consultar');
  if(!lista.length)texto(cuerpo,'Sin actividad compartida.');
  for(const x of lista)texto(caja(),new Date(x.fecha).toLocaleString()+' · '+nombre(x.actor)+' · '+x.evento);
  return paginas(lista.length);
 }
 if(seccion==='caps'&&!cap){
  if(data.rol==='coautor')enlace(cuerpo,'Nuevo capítulo',{obra,s:'caps',cap:'nuevo'});
  if(!data.capitulos?.length)texto(cuerpo,'Sin borradores asignados.');
  for(const x of data.capitulos||[]){
   const p=caja();enlace(p,x.titulo,{obra,cap:x.id,s:'caps'});
   if(owner)for(const [u,n] of miembros.filter(([u])=>u!==usuario)){
    const asignado=x.asignados.includes(u);
    accion(p,(asignado?'Quitar · ':'Asignar · ')+n,'asignacion_gestionar',{accion:asignado?'quitar':'asignar',cap:x.id,usuario:u},asignado);
   }
  }return paginas(data.capitulos?.length);
 }
 if(cap||seccion==='tareas'){
  const tarea=seccion==='tareas',nuevo=cap==='nuevo';
  const c=tarea||nuevo?{}:await rpc('editorial_capitulo',{accion:'leer'});
  if(!tarea){
   titulo(cuerpo,c.titulo||'Nuevo capítulo');
   if(!nuevo){
    const f=fila(cuerpo);
    for(const [s,t] of Object.entries({caps:'Editor',revision:'Revisiones',propuesta:'Propuestas',comentario:'Comentarios privados'}))enlace(f,t,{s,obra,cap});
   }
   if(seccion==='versiones'){
    const versiones=await rpc('editorial_capitulo',{accion:'versiones'});
    if(!versiones.length)texto(cuerpo,'Sin versiones desde la asignación.');
    for(const v of versiones){
     const item=el(cuerpo,'details','');el(item,'summary',new Date(v.fecha).toLocaleString()+' · '+v.titulo);el(item,'pre',v.contenido);
    }
    return;
   }
   if(seccion==='caps'){
    if(gestor&&!nuevo)enlace(cuerpo,'Versiones compartidas',{obra,cap,s:'versiones'});
    const p=caja(),d=c.documento||{tipo:'Capítulo',volumen:'',parte:'',inicio:'',fin:'',ops:[{insert:(c.contenido||'')+'\n'}]};
    const t=campo(p,'Título del capítulo','text',c.titulo);t.readOnly=!gestor;
    const host=caja(p,'ff10-papel');
    const quill=new Quill(host,{readOnly:!gestor,formats:['bold','italic','underline','strike','header','align','list','blockquote','link','image','escena'],modules:{toolbar:false,uploader:{handler(){}}}});
    quill.root.setAttribute('aria-label','Texto compartido');quill.setContents(d.ops,'silent');
    if(gestor){
     quill.on('text-change',()=>vista.sucio=true);t.oninput=()=>vista.sucio=true;
     const f=fila(p);
     for(const [k,n] of [['bold','Negrita'],['italic','Cursiva'],['underline','Subrayado']])el(f,'button',n).onclick=()=>quill.format(k,!quill.getFormat()[k],'user');
     texto(p,'Solo en memoria hasta guardar. Si cambia la versión, revisá el texto antes de salir.');
     const y=campo(p,'Confirmo contenido Yuri/GL','checkbox');
     boton(p,'Guardar capítulo',async()=>{
      const r=await rpc('editorial_capitulo',{accion:nuevo?'crear':'guardar',documento:{...d,ops:quill.getContents().ops},titulo:t.value,version:c.version,yuri:y.checked});
      if(nuevo&&vigente()){vista.sucio=false;location.hash=url({obra,cap:r.cap,s:'caps'})}
     });
    }return;
   }
  }
  const n={tareas:'tarea_gestionar',revision:'revision_gestionar',propuesta:'propuesta_gestionar',comentario:'editorial_comentar'}[seccion];
  if(!n)return;
  const lista=await rpc(n,{accion:'lista'});
  const agenda=tarea?await rpc(n,{accion:'agenda'}):[];
  if(tarea){
   const calendario=caja();titulo(calendario,'Agenda compartida');
   if(!agenda.length)texto(calendario,'Sin fechas compartidas.');
   for(const x of agenda)texto(calendario,new Date(x.fecha).toLocaleString()+' · '+x.clase+' · '+x.detalle);
  }
  if(gestor||seccion==='comentario'||seccion==='propuesta'&&data.rol!=='beta'){
   const p=caja(),txt=campo(p,tarea?'Tarea':seccion==='propuesta'?'Texto sugerido':'Mensaje','textarea');
   let fragmento;
   const ops=c.documento?.ops||[{insert:(c.contenido||'')+'\n'}];
   if(seccion==='propuesta'){
    const opciones=[['','Agregar al final']];
    ops.forEach(({insert},i)=>{if(typeof insert==='string'&&insert.trim()&&new TextEncoder().encode(insert).length<=16384)opciones.push([String(i),'Bloque '+(i+1)+' · '+insert.slice(0,65)])});
    fragmento=campo(p,'Fragmento de la versión '+c.version,opciones);
    const muestra=el(p,'pre','');
    fragmento.onchange=()=>{muestra.textContent=fragmento.value===''?'':ops[fragmento.value].insert;txt.value=muestra.textContent};
   }
   const resp=tarea&&campo(p,'Responsable',miembros),fecha=tarea&&campo(p,'Fecha local','datetime-local');
   accion(p,tarea?'Asignar tarea':'Enviar',n,()=>({accion:'crear',texto:txt.value,version:c.version,...(fragmento?.value?{operacion:+fragmento.value,original:ops[fragmento.value].insert}:{}),...(tarea?{usuario:resp.value,vence:new Date(fecha.value).toISOString()}:{})}));
  }
  if(!lista.length)texto(cuerpo,'Todavía no hay entradas.');
  if(tarea)lista.sort((a,b)=>Date.parse(a.vence)-Date.parse(b.vence));
  for(const x of lista){
   const p=caja();el(p,'small',nombre(x.autor)+' · '+x.estado+(x.padre?' · Respuesta':''));
   if(tarea)titulo(p,new Date(x.vence).toLocaleString()+' · '+nombre(x.responsable));
   if(seccion==='propuesta'){
    texto(p,'Versión '+x.base+(x.base!==c.version?' · Desactualizada':''));
    if(x.original!=null){el(p,'strong','Original · bloque '+(x.operacion+1));el(p,'pre',x.original)}
    el(p,'strong',x.original!=null?'Reemplazo propuesto':'Agregar al final');
   }
   texto(p,x.texto);
   if(x.estado!=='pendiente')continue;
   const propio=x.autor===usuario;
   if(seccion==='comentario'&&!x.padre){
    const t=campo(p,'Respuesta','textarea');accion(p,'Responder',n,()=>({accion:'crear',texto:t.value,padre:x.id}));
   }
   const acciones={tareas:gestor||x.responsable===usuario?['completar']:[],revision:!propio&&(owner||data.rol==='editor')?['aprobar','corregir']:[],
    comentario:gestor||propio?['resolver']:[],propuesta:[...(propio?['retirar']:[]),...(gestor?['aceptar','rechazar']:[])]};
   for(const a of acciones[seccion].filter(a=>a!=='aceptar'||x.base===c.version))accion(p,a==='aceptar'?'Aceptar cambio Yuri/GL':a,n,{accion:a,id:x.id,yuri:a==='aceptar'},true);
  }return paginas(Math.max(lista.length,agenda.length));
 }
 if(data.ficha){
  const p=caja(),s=campo(p,'Sinopsis del borrador','textarea',data.ficha.sinopsis);
  accion(p,'Actualizar sinopsis','equipo_gestionar',()=>({accion:'ficha',version:data.ficha.version,sinopsis:s.value}),true);
 }
 const matriz=caja();titulo(matriz,'Permisos del equipo');
 for(const [r,d] of Object.entries({propietario:'Administrar y publicar · transferencia bloqueada',coautor:'Crear y editar capítulos asignados, tareas',editor:'Editar, revisar y asignar tareas',corrector:'Proponer y comentar',beta:'Leer y comentar',colaborador:'Proponer y comentar'}))texto(matriz,r+' · '+d);
 texto(matriz,'Cada integrante puede completar sus tareas y decidir sus créditos.');
 const n='integrante_gestionar';
 if(owner){
  const p=caja();titulo(p,'Convocatoria');
  accion(p,data.equipo.abierto?'Cerrar solicitudes':'Abrir solicitudes','equipo_gestionar',{accion:'solicitudes',abierto:!data.equipo.abierto});
  const id=campo(p,'Identificador de integrante'),r=campo(p,'Rol',roles);
  accion(p,'Invitar','invitacion_gestionar',()=>({accion:'invitar',usuario:id.value.trim(),rol:r.value}),true);
 }
 for(const x of data.miembros){
  const p=caja();titulo(p,nombre(x.usuario));texto(p,x.rol+(x.credito?' · Crédito autorizado':''));
  if(x.usuario===usuario){
   texto(p,'Mi identificador · '+usuario);
   if(!owner){
    accion(p,x.credito?'Retirar crédito':'Autorizar crédito',n,{accion:'credito',credito:!x.credito});
    boton(p,'Abandonar equipo',async()=>{await rpc(n,{accion:'salir'});if(vigente())location.hash=url({})},true);
   }
  }else if(owner){
   const rol=campo(p,'Nuevo rol',roles,x.rol);
   accion(p,'Cambiar rol y retirar asignaciones',n,()=>({accion:'rol',usuario:x.usuario,rol:rol.value}),true);
   accion(p,'Expulsar',n,{accion:'expulsar',usuario:x.usuario},true);
   if(x.rol==='coautor')texto(p,'Transferencias deshabilitadas hasta validar la autenticación reciente.');
  }
 }
 if(owner)boton(cuerpo,'Disolver equipo y archivar pendientes',async()=>{await rpc(n,{accion:'disolver'});if(vigente())location.hash=url({})},true);
}
