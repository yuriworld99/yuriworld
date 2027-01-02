// El Estudio sólo se inicializa tras la comprobación administrativa del piloto.
function iniciarEstudio(el, usuario, cerrarSesion) {
  const db = supabaseClient;
  const clave = "ff9.vista." + usuario;
  const temas = {auto:"Usar tema de YuriWorld",light:"Claro",dark:"Oscuro"};
  const secciones = {
    resumen:"Resumen", obras:"Mis obras", calendario:"Calendario", estadisticas:"Estadísticas",
    objetivos:"Objetivos y productividad", plan:"Planificación", actividad:"Actividad",
    exportar:"Exportar", ajustes:"Preferencias",equipo:"Colaboraciones"
  };
  const tipos = {personaje:"Personajes", lugar:"Lugares", hito:"Cronología", nota:"Notas privadas"};
  const extra = {personaje:{personalidad:"Personalidad",motivacion:"Motivaciones",relaciones:"Relaciones"},
    lugar:{contexto:"Contexto",ambientacion:"Ambientación"},hito:{fecha:"Fecha narrativa"},nota:{}};
  const fecha = t => new Date(t).toLocaleDateString("es",{day:"numeric",month:"short",year:"numeric"});
  const cuando = t => new Date(t).toLocaleString("es",{dateStyle:"medium",timeStyle:"short"});
  const dia = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const editor = (h,c) => "#historias?estudio="+h+(c?"&cap="+c:"");
  const destino = (v,h="",otros={}) => "#estudio?"+new URLSearchParams({v,...(h?{h}:{}),...otros});
  const idValido = x => /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
  const caja = (p,clase) => {const d=el(p,"div","");d.className=clase;return d;};
  const fila = p=>caja(p,"fila");
  const tarjeta = p=>caja(p,"e9-card");
  function enlace(p,t,url,primario=false){
    const a=el(p,"a",t);a.href=url;a.className="bib-btn"+(primario?" activo":"");return a;
  }
  function boton(p,t,fn){
    const b=el(p,"button",t);b.onclick=fn;return b;
  }
  function campo(p,t,tipo,valor="",opciones={}){
    const l=el(p,"label",t), x=el(l,["select","textarea"].includes(tipo)?tipo:"input","");
    x.setAttribute("aria-label",t);
    if(x.tagName==="INPUT")x.type=tipo;
    for(const [v,n] of Object.entries(opciones))el(x,"option",n).value=v;
    x.value=valor??"";return x;
  }
  const elegir=(p,t,valor,op)=>campo(p,t,"select",valor,op);
  function opcion(valor,mapa,otro){return Object.hasOwn(mapa,valor)?valor:otro;}
  let actual, temaAnterior;
  function salir(forzar=false){
    if(!actual)return true;
    if(!forzar && actual.sucio && !confirm("¿Salir y descartar el texto sin guardar?")){
      history.replaceState(null,"",actual.hash);
      for(const s of actual.raiz.querySelectorAll("select[data-anterior]"))s.value=s.dataset.anterior;
      return false;
    }
    actual.abort.abort();actual.raiz.remove();actual=null;
    if(temaAnterior)document.documentElement.dataset.theme=temaAnterior;
    temaAnterior=null;
    return true;
  }
  window.addEventListener("beforeunload",e=>{
    if(actual?.sucio){e.preventDefault();e.returnValue="";}
  });
  async function mostrar(padre,query,exito=""){
    const params=new URLSearchParams(query);
    const v=opcion(params.get("v"),{...secciones,dependencias:1,capitulos:1},"resumen");
    const h=idValido(params.get("h"))?params.get("h"):null;
    const pagina=Math.min(10000,Math.max(1,parseInt(params.get("p"),10)||1));
    const raiz=caja(padre,"ff9");
    const vista=actual={hash:location.hash,raiz,abort:new AbortController(),sucio:false};
    const vigente=()=>actual===vista && vista.hash===location.hash;
    let pref={};
    try{pref=JSON.parse(localStorage.getItem(clave))||{};}catch{}
    if(["light","dark"].includes(pref.tema)){
      temaAnterior=document.documentElement.dataset.theme;
      document.documentElement.dataset.theme=pref.tema;
    }
    raiz.classList.toggle("compacta",pref.compacta===true);
    const nav=el(raiz,"nav","");nav.ariaLabel="Herramientas del Estudio";
    el(nav,"strong","Estudio de escritores");
    const activo=v==="capitulos"||v==="dependencias"?"obras":v;
    const movil=elegir(nav,"Herramienta",activo,secciones);
    const url=k=>destino(k,["plan","estadisticas","actividad","objetivos","exportar","calendario"].includes(k)?h:null);
    movil.dataset.anterior=activo;
    movil.onchange=()=>location.hash=url(movil.value);
    for(const [k,t] of Object.entries(secciones)){
      const a=enlace(nav,t,url(k));if(k===activo)a.setAttribute("aria-current","page");
    }
    const panel=caja(raiz,"e9-panel");
    const titulo=el(panel,"h2",secciones[v]||(v==="capitulos"?"Capítulos":"Antes de eliminar"));
    titulo.tabIndex=-1;titulo.focus({preventScroll:true});
    const estado=el(panel,"p","Cargando…");estado.role="status";
    const cuerpo=caja(panel,"e9-body");
    function refrescar(msg=""){
      if(!vigente())return;
      salir(true);mostrar(padre,query,msg);
    }
    async function sesion(){
      const {data,error}=await db.auth.getSession();
      if(!vigente())throw Error("Vista cerrada");
      if(error||data?.session?.user?.id!==usuario){cerrarSesion();throw Error("Sesión finalizada");}
    }
    async function pedir(req,conteo=false){
      if(!vigente())throw Error("Vista cerrada");
      const {data,error,count}=await req.abortSignal(vista.abort.signal);
      if(!vigente())throw Error("Vista cerrada");
      if(error){
        if(["PGRST301","PGRST303","42501"].includes(error.code))cerrarSesion();
        throw error;
      }
      return conteo?count:data;
    }
    const rpc=(k,args={})=>pedir(db.rpc("fanfic_estudio_"+k,args));
    const mensaje=e=>/network|fetch|abort/i.test(e.message)?"Sin conexión. Revisá los datos antes de volver a intentar.":e.message||"No se pudo completar la operación.";
    const propia=()=>db.from("fanfic_historias").select("id,titulo,autor_id,version,visibilidad,estado_obra,updated_at,programada,destino").eq("autor_id",usuario);
    const obra=()=>pedir(propia().eq("id",h).single());
    const caps=(texto=false)=>db.from("fanfic_capitulos").select("id,titulo,estado,orden,updated_at,fanfic_historias!inner(autor_id,version)"+(texto?",contenido":""))
      .eq("historia_id",h).eq("fanfic_historias.autor_id",usuario).order("orden");
    async function paginas(fn){
      const a=[];
      for(let i=1;;i++){const r=await fn(i);a.push(...r);if(r.length<20)return a;}
    }
    const capitulos=()=>paginas(i=>pedir(caps().range((i-1)*20,i*20-1)));
    const notas=(tipo=null)=>paginas(i=>rpc("apuntes",{p_historia:h,p_tipo:tipo,p_pagina:i}));
    const metas=()=>rpc("objetivos",{p_historia:h});
    const ir=(cambios)=>{const p=new URLSearchParams(query);p.delete("p");for(const [k,x] of Object.entries(cambios))p.set(k,x);location.hash="#estudio?"+p;};
    function paginar(p,n,limite=20){
      const f=fila(p);
      if(pagina>1)boton(f,"Anterior",()=>ir({p:pagina-1}));
      if(n===limite && pagina<10000)boton(f,"Siguiente",()=>ir({p:pagina+1}));
    }
    async function selector(obligatorio=false){
      const f=fila(cuerpo);
      const s=elegir(f,"Obra",h||"",{"":obligatorio?"Elegí una obra":"Global"});
      let i=1;
      const mas=boton(f,"Más obras",()=>cargar().catch(error));
      async function cargar(){
        mas.disabled=true;
        const lista=await rpc("obras",{p_pagina:i++});
        for(const o of lista)if(!Array.from(s.options).some(x=>x.value===o.id))el(s,"option",o.titulo).value=o.id;
        mas.hidden=lista.length<20;mas.disabled=false;
      }
      await cargar();
      if(h&&!Array.from(s.options).some(x=>x.value===h))el(s,"option",(await obra()).titulo).value=h;
      s.value=h||"";s.dataset.anterior=s.value;s.onchange=()=>ir({h:s.value});
      if(obligatorio&&!h)el(cuerpo,"p","Seleccioná una historia propia para continuar.");
      return !obligatorio||!!h;
    }
    function error(e){
      if(!vigente())return;
      estado.textContent=mensaje(e);
      boton(estado,"Reintentar",()=>refrescar());
    }
    function cifras(p,datos){
      const grid=caja(p,"e9-grid");
      for(const [nombre,n] of Object.entries(datos)){
        const d=tarjeta(grid);el(d,"strong",n?.toLocaleString("es")??"—");el(d,"span",nombre);
      }
    }
    async function resumen(){
      const [r,pendientes,proximas,actividad]=await Promise.all([
        rpc("resumen"),
        pedir(db.from("fanfic_capitulos").select("id,fanfic_historias!inner(autor_id)",{count:"exact",head:true})
          .eq("fanfic_historias.autor_id",usuario).eq("estado","borrador"),true),
        pedir(propia().not("programada","is",null).order("programada").limit(3)),
        rpc("actividad",{p_tipo:"comentario"})
      ]);
      const portada=caja(cuerpo,"e9-hero");
      el(portada,"small","TU ESPACIO YURI / GL");
      el(portada,"h3",r.recientes.length?"Continuá escribiendo":"Empezá tu primera historia");
      if(r.recientes.length)el(portada,"p",r.recientes[0].titulo);
      const acciones=fila(portada);
      if(r.recientes.length)enlace(acciones,"Ver capítulos",destino("capitulos",r.recientes[0].id),true);
      enlace(acciones,"Nueva historia",editor("nueva"),!r.recientes.length);
      cifras(cuerpo,{"Obras":r.obras,"Capítulos":r.capitulos,"Borradores de capítulo":pendientes,"Metas activas":r.objetivos});
      const columnas=caja(cuerpo,"e9-dos"),a=tarjeta(columnas),b=tarjeta(columnas);
      el(a,"h3","Obras recientes");
      if(!r.recientes.length)el(a,"p","Todavía no hay obras.");
      for(const o of r.recientes){
        const l=el(a,"a",o.titulo);l.href=destino("capitulos",o.id);
        el(a,"small",fecha(o.updated_at));
      }
      el(b,"h3","Próximas publicaciones");
      for(const o of proximas)enlace(b,o.titulo+" · "+cuando(o.programada),editor(o.id,o.destino));
      if(!proximas.length)el(b,"p","Sin publicaciones programadas.");
      enlace(b,"Abrir calendario",destino("calendario"));
      el(cuerpo,"h3","Últimos comentarios");
      if(!actividad.length)el(cuerpo,"p","Todavía no hay comentarios visibles.");
      for(const x of actividad.slice(0,3))el(tarjeta(cuerpo),"p",x.texto);
    }
    async function obras(){
      const form=el(cuerpo,"form","");form.className="e9-filtros";
      const q=campo(form,"Buscar por título","search",params.get("q"));q.maxLength=150;
      const estados={"":"Todas",borrador:"Borrador",pendiente:"En revisión",publicada:"Publicada",retirada:"Retirada"};
      const filtro=elegir(form,"Publicación",opcion(params.get("estado"),estados,""),estados);
      const orden=elegir(form,"Orden",params.get("orden")==="titulo"?"titulo":"updated_at",{updated_at:"Recientes",titulo:"Título A–Z"});
      el(form,"button","Buscar").type="submit";
      form.onsubmit=e=>{e.preventDefault();ir({q:q.value.trim(),estado:filtro.value,orden:orden.value});};
      let lista;
      if(!q.value&&!filtro.value&&orden.value==="updated_at")lista=await rpc("obras",{p_pagina:pagina});
      else{
        let req=propia().order(orden.value,{ascending:orden.value==="titulo"}).order("id");
        if(filtro.value)req=req.eq("visibilidad",filtro.value);
        if(q.value)req=req.ilike("titulo","%"+q.value.slice(0,150)+"%");
        lista=await pedir(req.range((pagina-1)*20,pagina*20-1));
      }
      if(!lista.length)el(cuerpo,"p","Sin obras para esta búsqueda.");
      for(const o of lista){
        const d=tarjeta(cuerpo);el(d,"small",estados[o.visibilidad]+" · "+o.estado_obra.replaceAll("_"," "));
        el(d,"h3",o.titulo);
        const f=fila(d);
        enlace(f,"Gestionar",editor(o.id),true);
        for(const [k,t] of Object.entries({capitulos:"Capítulos",plan:"Planificación",estadisticas:"Estadísticas"}))enlace(f,t,destino(k,o.id));
      }
      paginar(cuerpo,lista.length);
    }
    async function capitulosVista(){
      if(!await selector(true))return;
      const [o,lista]=await Promise.all([obra(),pedir(caps().range((pagina-1)*20,pagina*20-1))]);
      el(cuerpo,"p",o.visibilidad==="pendiente"?"En revisión administrativa":o.visibilidad);
      const f=fila(cuerpo);enlace(f,"Gestionar y publicar",editor(h),true);
      enlace(f,"Versiones",destino("actividad",h,{tipo:"version"}));
      if(!lista.length)el(cuerpo,"p","No hay capítulos disponibles en esta página.");
      for(const c of lista){
        const d=tarjeta(cuerpo);
        const programado=o.programada&&(o.destino===c.id||(!o.destino&&pagina===1&&c===lista[0]));
        el(d,"small",programado?"Programado · "+cuando(o.programada):c.estado);
        el(d,"h3",c.orden+". "+c.titulo);
        enlace(d,c.estado==="borrador"?"Abrir en Mis historias":"Ver capítulo",editor(h,c.id));
      }
      paginar(cuerpo,lista.length);
    }
    async function estadisticas(){
      await selector();
      const s=await rpc("estadisticas",{p_historia:h});
      cifras(cuerpo,{"Obras":s.obras,"Capítulos":s.capitulos,"Publicados":s.publicados,"Palabras":s.palabras,
        "Reseñas":s.resenas,"Media sobre 5":s.promedio,"Seguimientos de obras":s.seguimientos_obras,"Seguidores del escritor":s.seguidores_escritor});
      const d=tarjeta(cuerpo);el(d,"h3","Interacciones visibles");
      for(const [k,n] of Object.entries({"Votos":s.votos,"Comentarios y respuestas":s.comentarios,"Reacciones":s.reacciones})){
        const l=el(d,"label",k+" · "+n);
        const bar=el(l,"progress",n);bar.max=Math.max(1,s.votos,s.comentarios,s.reacciones);bar.value=n;
      }
    }
    async function calendario(){
      await selector();
      const m=/^(20|21)\d\d-(0[1-9]|1[0-2])$/.test(params.get("mes"))?params.get("mes"):dia(new Date()).slice(0,7);
      const inicio=new Date(m+"-01T00:00:00"),fin=new Date(inicio);fin.setMonth(fin.getMonth()+1);
      const agenda=params.get("modo")==="agenda", f=fila(cuerpo);
      const mes=campo(f,"Mes","month",m);mes.onchange=()=>ir({mes:mes.value});
      boton(f,agenda?"Vista mensual":"Vista de agenda",()=>ir({modo:agenda?"mes":"agenda"}));
      el(cuerpo,"p",h?"Programación y metas de esta obra. Horario local.":"Programación de todas las obras y metas globales. Elegí una obra para ver sus metas.");
      const [lista,g]=await Promise.all([paginas(i=>rpc("obras",{p_pagina:i,p_desde:inicio.toISOString(),p_hasta:fin.toISOString()})),metas()]);
      const eventos=[];
      for(const o of lista)if((!h||o.id===h)&&o.programada&&dia(new Date(o.programada)).startsWith(m))
        eventos.push({dia:dia(new Date(o.programada)),texto:o.titulo+" · "+cuando(o.programada),url:editor(o.id,o.destino)});
      for(const x of g)if(x.fin.startsWith(m)&&x.estado==="activo")eventos.push({dia:x.fin,texto:x.meta+" "+x.unidad,url:destino("objetivos",h)});
      if(!agenda){
        const grid=caja(cuerpo,"e9-mes");
        for(const t of ["Lu","Ma","Mi","Ju","Vi","Sá","Do"])el(grid,"strong",t);
        for(let i=0;i<(inicio.getDay()+6)%7;i++)el(grid,"span","");
        for(let i=1;i<=new Date(fin-1).getDate();i++){
          const key=m+"-"+String(i).padStart(2,"0"),n=eventos.filter(x=>x.dia===key).length;
          if(n){
            const b=boton(grid,i,()=>document.getElementById("e9-"+key)?.focus());
            b.ariaLabel=key+" · "+n+" eventos editoriales";
          }else el(grid,"span",i);
        }
      }
      if(!eventos.length)el(cuerpo,"p","Sin programación ni metas para este mes.");
      for(const e of eventos.sort((a,b)=>a.dia.localeCompare(b.dia))){
        const a=enlace(cuerpo,e.dia+" · "+e.texto,e.url);if(!document.getElementById("e9-"+e.dia))a.id="e9-"+e.dia;
      }
    }
    async function actividad(){
      await selector();
      const modos={comentario:"Comentarios y respuestas",resena:"Reseñas",version:"Versiones de borradores",obras:"Actividad editorial"};
      const tipo=opcion(params.get("tipo"),modos,"comentario");
      const t=elegir(cuerpo,"Tipo de actividad",tipo,modos);t.onchange=()=>ir({tipo:t.value});
      const editorial=tipo==="obras";
      const lista=editorial?(h?[await obra()]:await rpc("obras",{p_pagina:pagina})):
        await rpc("actividad",{p_historia:h,p_tipo:tipo,p_pagina:pagina});
      if(!lista.length)el(cuerpo,"p","Sin actividad disponible.");
      if(tipo==="version")el(cuerpo,"p","Hasta ocho versiones por capítulo. Para recuperar una, abrí el historial del editor.");
      const titulos=new Map();
      if(!editorial && lista.length){
        const ids=[...new Set(lista.map(x=>x.obra))];
        for(const o of await pedir(propia().in("id",ids)))titulos.set(o.id,o.titulo);
      }
      for(const x of lista){
        const d=tarjeta(cuerpo);
        if(titulos.has(x.obra))el(d,"h3",titulos.get(x.obra));
        el(d,"small",cuando(x.fecha||x.updated_at)+(x.estrellas?" · "+x.estrellas+"/5":""));
        el(d,"p",x.texto??x.titulo);
        const id=x.obra||x.id;
        enlace(d,editorial||tipo==="version"?"Abrir en Mis historias":"Ver conversación",
          editorial||tipo==="version"?editor(id,x.capitulo):x.capitulo?"#leer/"+id+"/"+x.capitulo:"#catalogo?ficha="+id);
      }
      if(!editorial||!h)paginar(cuerpo,lista.length);
    }
    async function dependencias(){
      if(!await selector(true))return;
      const [a,g]=await Promise.all([notas(),metas()]);
      el(cuerpo,"p","Para borrar el borrador, revisá y eliminá individualmente los registros vinculados que ya no necesites. También cuentan los objetivos archivados.");
      for(const [tipo,t] of Object.entries(tipos))enlace(cuerpo,t+" · "+a.filter(x=>x.tipo===tipo).length,destino("plan",h,{tipo}));
      enlace(cuerpo,"Objetivos · "+g.length,destino("objetivos",h));enlace(cuerpo,"Volver a la obra",editor(h));
    }

    // El formulario conserva la entrada local incluso si la mutación falla.
    // La versión remota se adopta sólo al pedirlo, nunca se reenvía una acción.
    function formulario(k,r,construir){
      const anterior=cuerpo.querySelector("form.e9-edit");
      if(anterior?.querySelector("fieldset:disabled"))return;
      if(anterior&&vista.sucio&&!confirm("¿Descartar los cambios sin guardar?"))return;
      anterior?.remove();vista.sucio=false;
      const form=el(cuerpo,"form","");form.className="e9-card e9-edit";
      cuerpo.prepend(form);
      const campos=el(form,"fieldset","");
      const leer=construir(campos);
      const acciones=fila(campos);
      const guardar=el(acciones,"button","Guardar");guardar.type="submit";guardar.classList.add("activo");
      boton(acciones,"Cancelar",()=>{
        if(!vista.sucio||confirm("¿Descartar la edición?")){vista.sucio=false;form.remove();titulo.focus();}
      });
      const aviso=el(form,"div","");aviso.role="status";
      let version=r?.version;
      async function enviar(accion){
        if(campos.disabled || !form.isConnected)return;
        campos.disabled=true;aviso.textContent="Procesando…";
        try{
          await sesion();
          await rpc(k,{p_historia:h,p_accion:accion,...(r?{p_id:r.id,p_version:version}:{}),...(accion==="eliminar"?{}:leer())});
          refrescar(accion==="eliminar"?"Registro eliminado.":"Cambios guardados.");
        }catch(e){
          if(!vigente())return;
          aviso.textContent=mensaje(e);
          if(r&&/desactualizada|inexistente/i.test(e.message)){
            try{
              const remoto=k==="apuntes"?await rpc(k,{p_accion:"ver",p_historia:h,p_id:r.id}):(await metas()).find(x=>x.id===r.id);
              if(!remoto){aviso.textContent="Este registro ya no existe. Copiá tu texto antes de salir.";return;}
              el(aviso,"p","Tu edición sigue arriba. Comparala con la versión actual antes de continuar.");
              const detalle=k==="apuntes"?
                [remoto.titulo,remoto.contenido,...Object.entries(remoto.datos).map(([key,value])=>extra[remoto.tipo][key]+" · "+value),
                  "Orden · "+remoto.orden,remoto.capitulo_id?"Con capítulo asociado":"Sin capítulo"]:
                [remoto.meta+" "+remoto.unidad,remoto.inicio+" — "+remoto.fin,remoto.estado];
              el(aviso,"pre",detalle.join("\n"));
              boton(aviso,"Conservar mi edición sobre la versión "+remoto.version,()=>{
                version=remoto.version;
                if(k==="apuntes")Object.assign(r,remoto);
                aviso.textContent="Revisá tus cambios y pulsá Guardar para confirmarlos.";
                vista.sucio=true;
              });
            }catch(err){aviso.textContent+=" "+mensaje(err);}
          }
        }finally{campos.disabled=false;}
      }
      form.oninput=()=>vista.sucio=true;
      form.onsubmit=e=>{e.preventDefault();enviar(r?"editar":"crear");};
      if(r)boton(acciones,"Eliminar",()=>{if(confirm("¿Eliminar este registro privado definitivamente?"))enviar("eliminar");}).classList.add("peligro");
      campos.querySelector("input,select,textarea")?.focus();
    }
    async function objetivos(){
      await selector();
      const [g,s]=await Promise.all([metas(),rpc("estadisticas",{p_historia:h})]);
      cifras(cuerpo,{"Palabras actuales":s.palabras,"Capítulos actuales":s.capitulos});
      el(cuerpo,"p","Cambio neto desde el inicio. Puede bajar al revisar el texto y sigue variando después del vencimiento. Las fechas de las metas usan UTC.");
      function abrir(r){
        formulario("objetivos",r,p=>{
          el(p,"h3",r?"Editar objetivo":"Nuevo objetivo");
          const unidad=elegir(p,"Unidad",r?.unidad||"palabras",{palabras:"Palabras",capitulos:"Capítulos"});unidad.disabled=!!r;
          const meta=campo(p,"Meta","number",r?.meta);meta.min=1;meta.max=10000000;meta.required=true;
          const inicio=r?.inicio||new Date().toISOString().slice(0,10);
          el(p,"p","Inicio · "+inicio);
          const fin=campo(p,"Fecha final","date",r?.fin);fin.min=inicio;fin.required=true;
          fin.max=new Date(Date.parse(inicio)+365*86400000).toISOString().slice(0,10);
          const estado=r&&elegir(p,"Estado",r.estado,{activo:"Activo",completado:"Completado",archivado:"Archivado"});
          return ()=>({p_meta:Number(meta.value),p_unidad:unidad.value,p_fin:fin.value,p_estado:estado?.value||"activo"});
        });
      }
      boton(cuerpo,"Nuevo objetivo",()=>abrir());
      if(!g.length)el(cuerpo,"p","Todavía no hay objetivos en este ámbito.");
      for(const r of g){
        const d=tarjeta(cuerpo);el(d,"small",r.inicio+" — "+r.fin+" · "+r.estado);
        const l=el(d,"label",r.cambio_neto_actual+" / "+r.meta+" "+r.unidad+" · cambio neto");
        const bar=el(l,"progress","");bar.max=r.meta;bar.value=Math.max(0,r.cambio_neto_actual);
        boton(d,"Editar objetivo",()=>abrir(r));
      }
    }
    async function plan(){
      if(!await selector(true))return;
      const tipo=opcion(params.get("tipo"),tipos,"personaje");
      const t=elegir(cuerpo,"Herramienta narrativa",tipo,tipos);t.dataset.anterior=tipo;t.onchange=()=>ir({tipo:t.value});
      const buscar=campo(cuerpo,"Buscar por nombre o título","search");
      const nuevo=boton(cuerpo,"Crear ficha",()=>abrir());
      const lista=caja(cuerpo,"e9-body");
      let cargando=false,pendientes;
      async function abrir(id){
        if(cargando||cuerpo.querySelector(".e9-edit fieldset:disabled"))return;
        cargando=nuevo.disabled=true;
        estado.textContent="Cargando ficha…";
        try{
          const [caps,r]=await Promise.all([capitulos(),id?rpc("apuntes",{p_historia:h,p_accion:"ver",p_id:id}):null]);
          estado.textContent="";
          formulario("apuntes",r,p=>{
            el(p,"h3",tipos[tipo]+(r?" · versión "+r.version:""));
            const nombre=campo(p,"Nombre o título","text",r?.titulo);nombre.required=true;nombre.maxLength=120;
            const texto=campo(p,"Descripción o texto privado","textarea",r?.contenido);texto.rows=6;
            const datos={};
            for(const [k,label] of Object.entries(extra[tipo]))datos[k]=campo(p,label,k==="fecha"?"text":"textarea",r?.datos[k]);
            const opciones={"":"Sin capítulo asociado"};
            for(const c of caps)opciones[c.id]=c.orden+". "+c.titulo;
            if(r?.capitulo_id&&!opciones[r.capitulo_id])opciones[r.capitulo_id]="Capítulo no disponible";
            const cap=elegir(p,"Capítulo asociado",r?.capitulo_id||"",opciones);
            const orden=campo(p,"Orden","number",r?.orden??0);orden.min=0;orden.max=1000000;orden.required=true;
            el(p,"small","Texto hasta 16 KiB. Datos adicionales hasta 4 KiB. Si borrás el capítulo se conservará esta ficha.");
            return ()=>{
              if(new TextEncoder().encode(texto.value).length>16384)throw Error("El texto supera 16 KiB.");
              const quitar=r?.capitulo_id&&!cap.value;
              const cambios={p_tipo:tipo,p_capitulo:cap.value||null};
              if(quitar)cambios.p_accion="desvincular";
              // Al quitar solo el vínculo evitamos normalizar campos que no se editaron.
              if(!quitar||nombre.value!==r.titulo)cambios.p_titulo=nombre.value.trim();
              if(!quitar||texto.value!==r.contenido.replace(/\r\n?/g,"\n"))cambios.p_contenido=texto.value;
              if(!quitar||Number(orden.value)!==r.orden)cambios.p_orden=Number(orden.value);
              for(const [k,x] of Object.entries(datos)){
                if(!quitar||x.value!==(r.datos[k]??"")){
                  cambios.p_datos??={...r?.datos};
                  cambios.p_datos[k]=x.value;
                }
              }
              if(!quitar)cambios.p_datos??={};
              return cambios;
            };
          });
        }catch(e){estado.textContent=mensaje(e);}finally{cargando=nuevo.disabled=false;}
      }
      const inicial=await rpc("apuntes",{p_historia:h,p_tipo:tipo,p_pagina:pagina});
      function dibujar(rows,i=1){
        lista.replaceChildren();
        const visibles=rows.slice((i-1)*20,i*20);
        if(!visibles.length)el(lista,"p","No hay fichas para mostrar.");
        for(const x of visibles){
          const d=tarjeta(lista);el(d,"small","Orden "+x.orden+" · v"+x.version);el(d,"h3",x.titulo);
          boton(d,"Editar ficha",()=>abrir(x.id));
        }
        if(!buscar.value)paginar(lista,inicial.length);
        else{
          if(i>1)boton(lista,"Anterior",()=>dibujar(rows,i-1));
          if(rows.length>i*20)boton(lista,"Siguiente",()=>dibujar(rows,i+1));
        }
      }
      dibujar(inicial);
      buscar.oninput=async()=>{
        if(!buscar.value)return dibujar(inicial);
        try{
          pendientes??=pagina===1&&inicial.length<20?Promise.resolve(inicial):notas(tipo);
          const rows=await pendientes;
          if(buscar.value)dibujar(rows.filter(x=>x.titulo.toLowerCase().includes(buscar.value.toLowerCase())));
        }catch(e){pendientes=null;estado.textContent=mensaje(e);}
      };
    }
    async function exportar(){
      if(!await selector(true))return;
      const [o,lista]=await Promise.all([obra(),capitulos()]);
      el(cuerpo,"p","Descarga local de texto, sin imágenes, apuntes ni historial. Solo capítulos visibles. Para recuperar versiones, usá el editor.");
      enlace(cuerpo,"Historial de versiones",destino("actividad",h,{tipo:"version"}));
      if(!lista.length){el(cuerpo,"p","No hay capítulos disponibles.");return;}
      const grupo=el(cuerpo,"fieldset","");
      const formato=elegir(grupo,"Formato","txt",{txt:"Texto (.txt)",md:"Markdown (.md)"});
      const checks=lista.map(c=>{
        const l=el(grupo,"label",""),x=el(l,"input","");x.type="checkbox";x.checked=true;
        l.append(" "+c.orden+". "+c.titulo);return x;
      });
      boton(grupo,"Descargar",async()=>{
        const ids=lista.filter((_,i)=>checks[i].checked).map(c=>c.id);
        if(!ids.length){estado.textContent="Seleccioná algún capítulo.";return;}
        grupo.disabled=true;estado.textContent="Comprobando versiones…";
        try{
          await sesion();
          const cambio=()=>{throw Error("La obra cambió. Actualizá antes de descargar.");};
          const md=formato.value==="md";
          // Escapar puntuación Markdown, HTML y bloques de código por sangría.
          const seguro=t=>md?t.replace(/[!-/:-@\[-`{-~]/g,"\\$&").replace(/^(?: |\t)+/gm,s=>s.replaceAll(" ","&#32;").replaceAll("\t","&#9;")):t;
          const partes=[(md?"# ":"")+seguro(o.titulo)];
          for(let i=0;i<ids.length;i+=20){
            const lote=ids.slice(i,i+20);
            const datos=await pedir(caps(true).in("id",lote));
            if(datos.length!==lote.length)cambio();
            for(const [j,c] of datos.entries()){
              if(c.id!==lote[j]||c.fanfic_historias.autor_id!==usuario||c.fanfic_historias.version!==o.version||
                  c.updated_at!==lista.find(x=>x.id===c.id)?.updated_at)cambio();
              partes.push((md?"## ":"")+seguro(c.titulo),seguro(c.contenido));
            }
          }
          if((await obra()).version!==o.version)cambio();
          await sesion();
          if(!vigente())return;
          const blob=new Blob([partes.join("\n\n")],{type:md?"text/markdown;charset=utf-8":"text/plain;charset=utf-8"});
          const a=el(grupo,"a","");
          a.download="YuriWorld-"+(o.titulo.normalize("NFC").replace(/[^\p{L}\p{N}_ -]/gu,"").trim().slice(0,64)||"obra")+"."+formato.value;
          a.href=URL.createObjectURL(blob);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
          estado.textContent="Archivo preparado.";
        }catch(e){estado.textContent=mensaje(e);}finally{grupo.disabled=false;}
      });
    }
    function ajustes(){
      const d=tarjeta(cuerpo);
      el(d,"h3","En este dispositivo");
      const tema=elegir(d,"Tema del Estudio",opcion(pref.tema,temas,"auto"),temas);
      const modo=elegir(d,"Espaciado",pref.compacta?"si":"no",{no:"Cómodo",si:"Compacto"});
      boton(d,"Guardar preferencias",()=>{
        try{
          localStorage.setItem(clave,JSON.stringify({tema:tema.value,compacta:modo.value==="si"}));
          refrescar("Preferencias guardadas en este dispositivo.");
        }catch{estado.textContent="El navegador bloqueó el almacenamiento local.";}
      });
      el(d,"p","Estas preferencias se guardan por cuenta en este navegador y no se sincronizan. Los apuntes y objetivos son privados. El Estudio no guarda copias de tus notas en el dispositivo.");
    }
    try{
      await sesion();
      await ({equipo:()=>espacioEquipo({params,el,cuerpo,usuario,pedir,db,sesion,vista,estado,mensaje,refrescar,vigente}),resumen,obras,capitulos:capitulosVista,plan,estadisticas,objetivos,actividad,calendario,dependencias,exportar,ajustes})[v]();
      if(vigente())estado.textContent=exito;
    }catch(e){error(e);}
  }
  return {mostrar,salir};
}
