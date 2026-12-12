(async function () {
  const estado = document.getElementById("estado-admin");
  const contenido = document.getElementById("contenido-admin");
  const lista = document.getElementById("lista-denuncias");
  const botonesPestana = document.querySelectorAll(".admin-pestana");

  const TIPOS = {
    publicacion: "Publicación",
    comentario: "Comentario",
    perfil: "Perfil",
    recomendacion: "Recomendación"
  };

  const MOTIVOS = {
    spam: "Spam o publicidad",
    acoso: "Acoso o insultos",
    contenido_inapropiado: "Contenido inapropiado",
    otro: "Otro motivo"
  };

  const TABLAS = {
    publicacion: "publicaciones",
    comentario: "respuestas",
    recomendacion: "recomendaciones"
  };

  let estadoActual = "pendiente";
  let pagina = 0;
  const tamano = 50;
  let ascendente = false;

  const { data: datosSesion, error: errorSesion } = await supabaseClient.auth.getSession();
  if (errorSesion) { estado.textContent = "No se pudo comprobar la sesión. Recargá la página."; return; }
  const sesion = datosSesion?.session;

  if (!sesion) {
    estado.textContent = "Iniciá sesión para entrar al panel.";
    return;
  }

  const { data: admin, error: errorAdmin } = await supabaseClient
    .from("administradores")
    .select("user_id")
    .eq("user_id", sesion.user.id)
    .maybeSingle();

  if (errorAdmin) { estado.textContent = "No se pudieron comprobar los permisos. Recargá la página."; return; }
  if (!admin) {
    estado.textContent = "Esta página es solo para administradores.";
    return;
  }

  estado.hidden = true;
  contenido.hidden = false;
  let autorizado = true;
  let solicitud = 0;
  let solicitudConteos = 0;
  let limpiarHistorialSesion=()=>{};
  let limpiarCatalogoSesion=()=>{};
  function cerrarPanel() {
    autorizado = false;
    solicitud++;
    solicitudConteos++;
    lista.replaceChildren();
    limpiarHistorialSesion();
    limpiarCatalogoSesion();
    contenido.hidden = true;
    estado.hidden = false;
    estado.textContent = "La sesión cambió. Recargá la página para comprobar los permisos.";
  }
  supabaseClient.auth.onAuthStateChange((evento, nuevaSesion) => {
    if (!nuevaSesion || nuevaSesion.user.id !== sesion.user.id) cerrarPanel();
  });
  document.querySelectorAll("[data-seccion]").forEach(boton => {
    boton.addEventListener("click", () => {
      const seccion = boton.dataset.seccion;
      document.querySelectorAll("[data-seccion]").forEach(b => b.setAttribute("aria-pressed", String(b === boton)));
      document.getElementById("admin-resumen").hidden = seccion !== "resumen";
      document.getElementById("admin-denuncias").hidden = seccion !== "denuncias";
    });
  });

  const catalogo=document.createElement("section");catalogo.id="admin-catalogo";catalogo.hidden=true;catalogo.setAttribute("aria-label","Catálogo administrativo");
  const navCatalogo=crearBoton("Catálogo","",()=>abrirCatalogo());navCatalogo.dataset.seccion="catalogo";navCatalogo.setAttribute("aria-pressed","false");
  contenido.querySelector("nav").append(navCatalogo);contenido.append(catalogo);
  const tituloCatalogo=document.createElement("h2");tituloCatalogo.textContent="Gestión del catálogo";
  const estadoCatalogo=crearParrafo("","");estadoCatalogo.setAttribute("role","status");
  const recargarCatalogo=crearBoton("Recargar catálogo","",()=>cargarCatalogo());
  catalogo.append(tituloCatalogo,crearParrafo("","Consulta administrativa de solo lectura. La edición todavía no está habilitada."),recargarCatalogo,estadoCatalogo);
  const barraCatalogo=document.createElement("div");barraCatalogo.className="admin-secciones";
  const obrasCatalogo=document.createElement("div");obrasCatalogo.id="catalogo-obras";obrasCatalogo.className="catalogo-lista";
  const fichaCatalogo=document.createElement("section");fichaCatalogo.id="catalogo-ficha";fichaCatalogo.hidden=true;
  const indicadorCatalogo=crearParrafo("","");indicadorCatalogo.id="catalogo-pagina";
  let turnoCatalogo=0,paginaCatalogo=0,totalCatalogo=0;
  const vistaLista=crearBoton("Vista de lista","",()=>cambiarVista(false));
  const vistaCuadricula=crearBoton("Vista de cuadrícula","",()=>cambiarVista(true));
  function cambiarVista(cuadricula){obrasCatalogo.className=cuadricula?"catalogo-cuadricula":"catalogo-lista";vistaLista.setAttribute("aria-pressed",String(!cuadricula));vistaCuadricula.setAttribute("aria-pressed",String(cuadricula));}
  cambiarVista(false);
  const previoCatalogo=crearBoton("Página anterior del catálogo","",()=>{if(paginaCatalogo>0){paginaCatalogo--;cargarCatalogo();}});
  const proximoCatalogo=crearBoton("Página siguiente del catálogo","",()=>{if((paginaCatalogo+1)*50<totalCatalogo){paginaCatalogo++;cargarCatalogo();}});
  barraCatalogo.append(vistaLista,vistaCuadricula,previoCatalogo,proximoCatalogo);
  const filtrosCatalogo=document.createElement("form");filtrosCatalogo.className="admin-secciones";
  function campoCatalogo(nombre){const label=document.createElement("label");label.textContent=nombre+" ";const input=document.createElement("input");input.type="text";input.maxLength=120;label.append(input);filtrosCatalogo.append(label);return input;}
  function selectorCatalogo(nombre,opciones){const label=document.createElement("label");label.textContent=nombre+" ";const s=document.createElement("select");for(const [v,t] of opciones){const o=document.createElement("option");o.value=v;o.textContent=t;s.append(o);}label.append(s);filtrosCatalogo.append(label);return s;}
  const alcanceCatalogo=selectorCatalogo("Buscar obras por",[["titulo","Título"],["autor","Autor/a"],["id","Identificador exacto"]]);
  const textoBusquedaCatalogo=campoCatalogo("Buscar obras");
  const seccionCatalogo=campoCatalogo("Sección exacta");
  const generoCatalogo=campoCatalogo("Género exacto");
  const edadCatalogo=selectorCatalogo("Clasificación por edad",[["","Todas"],["false","General"],["true","18+"],["null","Sin información"]]);
  const ordenCatalogo=selectorCatalogo("Orden del catálogo",[["id","Identificador"],["az","Título A–Z"],["za","Título Z–A"],["recientes","Más recientes"],["antiguas","Más antiguas"]]);
  let filtrosAplicadosCatalogo={};
  const aplicarCatalogo=crearBoton("Aplicar filtros del catálogo","",()=>aplicarFiltrosCatalogo());
  const limpiarFiltrosCatalogo=crearBoton("Limpiar filtros del catálogo","",()=>{filtrosCatalogo.reset();aplicarFiltrosCatalogo();});
  filtrosCatalogo.append(aplicarCatalogo,limpiarFiltrosCatalogo);
  filtrosCatalogo.addEventListener("submit",e=>{e.preventDefault();aplicarFiltrosCatalogo();});
  function aplicarFiltrosCatalogo(){
    if(!autorizado||catalogo.hidden)return;
    filtrosAplicadosCatalogo={campo:alcanceCatalogo.value,texto:textoBusquedaCatalogo.value.trim(),seccion:seccionCatalogo.value.trim(),genero:generoCatalogo.value.trim(),edad:edadCatalogo.value,orden:ordenCatalogo.value};
    paginaCatalogo=0;cargarCatalogo();
  }
  function consultaCatalogo(q){
    const f=filtrosAplicadosCatalogo;
    if(f.texto){if(f.campo==="id")q=q.eq("id",f.texto);else q=q.ilike(f.campo,"%"+f.texto.replace(/[\\%_]/g,m=>"\\"+m)+"%");}
    if(f.seccion)q=q.eq("seccion",f.seccion);
    if(f.genero)q=q.contains("generos",[f.genero]);
    if(f.edad==="null")q=q.is("es_18",null);else if(f.edad)q=q.eq("es_18",f.edad==="true");
    return q;
  }
  function ordenarCatalogo(q){
    const o=filtrosAplicadosCatalogo.orden;
    if(o==="az"||o==="za")q=q.order("titulo",{ascending:o==="az",nullsFirst:false});
    if(o==="recientes"||o==="antiguas")q=q.order("created_at",{ascending:o==="antiguas",nullsFirst:false});
    return q.order("id",{ascending:true});
  }
  catalogo.append(filtrosCatalogo,barraCatalogo,indicadorCatalogo,obrasCatalogo,fichaCatalogo);
  function cerrarFichaCatalogo(){fichaCatalogo.hidden=true;fichaCatalogo.replaceChildren();obrasCatalogo.hidden=false;filtrosCatalogo.hidden=false;barraCatalogo.hidden=false;indicadorCatalogo.hidden=false;}
  function cerrarCatalogo(){turnoCatalogo++;catalogo.hidden=true;catalogo.removeAttribute("aria-busy");estadoCatalogo.textContent="";recargarCatalogo.disabled=false;obrasCatalogo.replaceChildren();indicadorCatalogo.textContent="";cerrarFichaCatalogo();paginaCatalogo=0;totalCatalogo=0;filtrosCatalogo.reset();filtrosAplicadosCatalogo={};}
  limpiarCatalogoSesion=cerrarCatalogo;
  function abrirCatalogo(){
    if(!autorizado)return;
    document.querySelectorAll("[data-seccion]").forEach(b=>b.setAttribute("aria-pressed",String(b===navCatalogo)));
    for(const id of ["admin-resumen","admin-denuncias","admin-historial"]){const s=document.getElementById(id);if(s)s.hidden=true;}
    catalogo.hidden=false;cargarCatalogo();
  }
  function textoCatalogo(v){return typeof v==="string"&&v.trim()?v:"Sin información";}
  function generosCatalogo(v){return Array.isArray(v)?v.filter(x=>typeof x==="string").join(", ")||"Sin géneros":textoCatalogo(v);}
  function portadaCatalogo(obra){
    const caja=document.createElement("div");caja.className="catalogo-portada";caja.textContent="Sin portada";
    try{const url=new URL(obra.portada_url);if(url.protocol!=="https:"&&url.protocol!=="http:")return caja;
      const img=document.createElement("img");img.alt="Portada de "+textoCatalogo(obra.titulo);img.loading="lazy";img.referrerPolicy="no-referrer";img.addEventListener("error",()=>{caja.textContent="Sin portada";});caja.replaceChildren(img);img.src=url.href;
    }catch{}return caja;
  }
  function abrirFichaCatalogo(obra,boton){
    if(!autorizado||catalogo.hidden||!boton.isConnected)return;
    fichaCatalogo.replaceChildren();const h=document.createElement("h3");h.textContent=textoCatalogo(obra.titulo);
    const volver=crearBoton("Volver al listado","",()=>{cerrarFichaCatalogo();boton.focus();});
    fichaCatalogo.append(h,portadaCatalogo(obra),crearParrafo("","ID: "+String(obra.id)),crearParrafo("","Autor/a: "+textoCatalogo(obra.autor)),crearParrafo("","Géneros: "+generosCatalogo(obra.generos)),crearParrafo("","Sinopsis: "+textoCatalogo(obra.sinopsis)),crearParrafo("","Sección: "+textoCatalogo(obra.seccion)),crearParrafo("","Clasificación: "+(obra.es_18===true?"18+":obra.es_18===false?"General":"Sin información")),crearParrafo("","Fecha de creación: "+textoCatalogo(obra.created_at)),crearBoton("Editar información (simulación)","",()=>editarObraCatalogo(obra,boton)),volver);
    obrasCatalogo.hidden=true;filtrosCatalogo.hidden=true;barraCatalogo.hidden=true;indicadorCatalogo.hidden=true;fichaCatalogo.hidden=false;volver.focus();
  }
  function editarObraCatalogo(obra,boton){
    if(!autorizado||catalogo.hidden||fichaCatalogo.hidden||!boton.isConnected)return;
    const turno=turnoCatalogo;
    const original={titulo:obra.titulo??null,autor:obra.autor??null,sinopsis:obra.sinopsis??null,generos:Array.isArray(obra.generos)?obra.generos.slice():obra.generos??null,seccion:obra.seccion??null,es_18:obra.es_18??null};
    const campos=[["titulo","Título",300],["autor","Autor/a",300],["sinopsis","Sinopsis",10000],["generos","Géneros (uno por línea)",4000],["seccion","Sección",120],["es_18","Clasificación por edad",0]];
    const editor=document.createElement("form");editor.id="catalogo-editor";editor.className="catalogo-editor";
    const h=document.createElement("h3");h.textContent="Editar información (simulación)";
    const aviso=crearParrafo("","Los cambios son temporales. No se guardan en Supabase ni modifican el listado.");
    const estadoEditor=crearParrafo("","");estadoEditor.setAttribute("role","status");
    const controlesEditor={};const inicial={};
    function valorCampo(k,v){return k==="es_18"?(v===true?"true":v===false?"false":"null"):k==="generos"&&Array.isArray(v)?v.join("\n"):typeof v==="string"?v:"";}
    for(const [k,n,max] of campos){
      const label=document.createElement("label");label.textContent=n;
      const input=document.createElement(k==="es_18"?"select":k==="sinopsis"||k==="generos"?"textarea":"input");
      if(k==="es_18"){for(const [v,t] of [["null","Sin información"],["false","General"],["true","18+"]]){const o=document.createElement("option");o.value=v;o.textContent=t;input.append(o);}}
      else{input.maxLength=max;if(k==="sinopsis"||k==="generos")input.rows=5;}
      inicial[k]=valorCampo(k,original[k]);input.value=inicial[k];controlesEditor[k]=input;label.append(input);editor.append(label);
    }
    const comparacion=document.createElement("div");comparacion.id="catalogo-comparacion";
    const preview=document.createElement("section");preview.id="catalogo-vista-previa";preview.hidden=true;
    const vigente=()=>autorizado&&!catalogo.hidden&&!fichaCatalogo.hidden&&turno===turnoCatalogo&&editor.isConnected;
    function leer(){
      const datos={...original};
      for(const [k,,max] of campos){const v=controlesEditor[k].value;if(max&&v.length>max)throw Error("El campo supera el límite permitido.");if(v===inicial[k])continue;
        datos[k]=k==="es_18"?v==="true"?true:v==="false"?false:null:k==="generos"?v.split("\n").map(x=>x.trim()).filter(Boolean):v.trim();
      }
      if(typeof datos.titulo!=="string"||!datos.titulo.trim())throw Error("El título es obligatorio.");
      return datos;
    }
    function mostrar(k,v){return k==="es_18"?(v===true?"18+":v===false?"General":"Sin información"):k==="generos"?generosCatalogo(v):textoCatalogo(v);}
    function actualizar(ver=false){
      if(!vigente())return;comparacion.replaceChildren();preview.replaceChildren();preview.hidden=true;estadoEditor.textContent="";
      try{const datos=leer();let cambios=0;
        for(const [k,n] of campos){if(JSON.stringify(datos[k])===JSON.stringify(original[k]))continue;cambios++;const fila=document.createElement("div");fila.className="catalogo-cambio";fila.append(crearParrafo("",n),crearParrafo("","Original: "+mostrar(k,original[k])),crearParrafo("","Modificado: "+mostrar(k,datos[k])));comparacion.append(fila);}
        estadoEditor.textContent=cambios?cambios+" campos modificados.":"Sin cambios.";
        if(ver){const titulo=document.createElement("h4");titulo.textContent="Vista previa simulada";preview.append(titulo,portadaCatalogo({...obra,titulo:datos.titulo}));for(const [k,n] of campos)preview.append(crearParrafo("",n+": "+mostrar(k,datos[k])));preview.hidden=false;}
      }catch(e){estadoEditor.textContent=e.message;}
    }
    editor.addEventListener("input",()=>actualizar());editor.addEventListener("change",()=>actualizar());
    editor.addEventListener("submit",e=>{e.preventDefault();actualizar(true);});
    const acciones=document.createElement("div");acciones.className="admin-secciones";
    acciones.append(crearBoton("Vista previa simulada","",()=>actualizar(true)),crearBoton("Restaurar originales","",()=>{if(!vigente())return;for(const [k] of campos)controlesEditor[k].value=inicial[k];actualizar();}),crearBoton("Cancelar edición","",()=>{if(vigente())abrirFichaCatalogo(obra,boton);}));
    editor.append(acciones,estadoEditor,comparacion,preview);fichaCatalogo.replaceChildren(h,aviso,editor);controlesEditor.titulo.focus();actualizar();
  }
  function renderObrasCatalogo(filas){
    obrasCatalogo.replaceChildren();
    for(const obra of filas){const tarjeta=document.createElement("article");tarjeta.className="catalogo-obra";
      const cuerpo=document.createElement("div");const h=document.createElement("h3");h.textContent=textoCatalogo(obra.titulo);
      const boton=crearBoton("Ver ficha","",()=>abrirFichaCatalogo(obra,boton));boton.setAttribute("aria-label","Ver ficha de "+textoCatalogo(obra.titulo));
      cuerpo.append(h,crearParrafo("","Autor/a: "+textoCatalogo(obra.autor)),crearParrafo("","Géneros: "+generosCatalogo(obra.generos)),boton);tarjeta.append(portadaCatalogo(obra),cuerpo);obrasCatalogo.append(tarjeta);
    }
  }
  async function cargarCatalogo(){
    if(!autorizado||catalogo.hidden)return;
    const turno=++turnoCatalogo;cerrarFichaCatalogo();obrasCatalogo.replaceChildren();indicadorCatalogo.textContent="";catalogo.setAttribute("aria-busy","true");recargarCatalogo.disabled=previoCatalogo.disabled=proximoCatalogo.disabled=true;estadoCatalogo.textContent="Cargando catálogo...";
    const vigente=()=>turno===turnoCatalogo&&autorizado&&!catalogo.hidden;
    try{
      const {count,error}=await consultaCatalogo(supabaseClient.from("recomendaciones").select("id",{count:"exact",head:true}));
      if(!vigente())return;
      if(error||!Number.isSafeInteger(count)||count<0)throw Error("Conteo no disponible");
      totalCatalogo=count;paginaCatalogo=Math.min(paginaCatalogo,Math.max(0,Math.ceil(count/50)-1));
      if(count){
        const {data,error}=await ordenarCatalogo(consultaCatalogo(supabaseClient.from("recomendaciones").select("id,titulo,autor,generos,portada_url,sinopsis,seccion,es_18,created_at"))).range(paginaCatalogo*50,paginaCatalogo*50+49);
        if(!vigente())return;
        if(error||!Array.isArray(data)||data.length>50||data.some(x=>!x||x.id==null))throw Error("Listado no disponible");
        renderObrasCatalogo(data);
        indicadorCatalogo.textContent="Página "+(paginaCatalogo+1)+" de "+Math.ceil(count/50);
      }
      estadoCatalogo.textContent=count===0?(Object.values(filtrosAplicadosCatalogo).some((v)=>v)&&["texto","seccion","genero","edad"].some(k=>filtrosAplicadosCatalogo[k])?"No hay obras que coincidan con los filtros.":"El catálogo está vacío."):count+" obras registradas.";
      previoCatalogo.disabled=paginaCatalogo===0;proximoCatalogo.disabled=(paginaCatalogo+1)*50>=count;
    }catch{
      if(vigente())estadoCatalogo.textContent="No se pudo cargar el catálogo. Intentá nuevamente.";
    }finally{
      if(vigente()){catalogo.removeAttribute("aria-busy");recargarCatalogo.disabled=false;}
    }
  }
  document.querySelectorAll('[data-seccion="resumen"],[data-seccion="denuncias"]').forEach(b=>b.addEventListener("click",cerrarCatalogo));
  const controles = document.createElement("div");
  controles.className = "admin-secciones";
  const orden = document.createElement("select");
  orden.setAttribute("aria-label", "Orden de denuncias");
  for (const [valor, texto] of [["recientes","Más recientes"],["antiguas","Más antiguas"]]) {
    const opcion = document.createElement("option");
    opcion.value = valor; opcion.textContent = texto; orden.appendChild(opcion);
  }
  const anterior = crearBoton("Anterior", "", () => { if (pagina > 0) { pagina--; cargarDenuncias(); } });
  const siguiente = crearBoton("Siguiente", "", () => { pagina++; cargarDenuncias(); });
  const indicador = crearParrafo("", "Página 1");
  indicador.setAttribute("role", "status");
  const buscar = document.createElement("input");
  buscar.type = "search"; buscar.maxLength = 120; buscar.placeholder = "Buscar denuncias";
  buscar.setAttribute("aria-label", "Buscar denuncias");
  function filtro(nombre, opciones) {
    const s = document.createElement("select"); s.setAttribute("aria-label", nombre);
    for (const [valor, texto] of [["","Todos"], ...Object.entries(opciones)]) {
      const o = document.createElement("option"); o.value = valor; o.textContent = texto; s.append(o);
    }
    return s;
  }
  const moderadoresDemo=Object.freeze({"demo-1":"Moderador de prueba A","demo-2":"Moderador de prueba B","demo-3":"Moderador de prueba C"});
  const claveAsignaciones="yw_admin_asignaciones_v1:"+sesion.user.id;
  const filtroResponsable=filtro("Responsable simulado",{sin:"Sin responsable",...moderadoresDemo});
  function leerAsignaciones(){
    const datos=JSON.parse(localStorage.getItem(claveAsignaciones)||"[]");
    if(!Array.isArray(datos)||datos.length>1000||datos.some(r=>!r||typeof r.denuncia!=="string"||!Object.hasOwn(moderadoresDemo,r.responsable)||r.autor!==sesion.user.id||!Number.isFinite(Date.parse(r.fecha)))||new Set(datos.map(r=>r.denuncia)).size!==datos.length)throw Error("Asignaciones inválidas");
    return datos;
  }
  function crearAsignacion(denuncia){
    const caja=document.createElement("div");caja.className="den-asignacion";
    const turno=solicitud;
    const id=String(denuncia.id);
    let datos;
    try{datos=leerAsignaciones();}catch{caja.append(crearParrafo("","Asignaciones locales inaccesibles. No se sobrescribirán."));return caja;}
    const actual=datos.find(r=>r.denuncia===id);
    const selector=filtro("Responsable simulado de denuncia",moderadoresDemo);
    selector.options[0].textContent="Sin responsable";selector.value=actual?.responsable||"";
    const aviso=crearParrafo("","");aviso.setAttribute("role","status");
    caja.append(crearParrafo("","Asignación simulada, privada y local. No concede permisos ni notifica a usuarios."),crearParrafo("den-responsable",actual?moderadoresDemo[actual.responsable]+" · "+new Date(actual.fecha).toLocaleString("es"):"Sin responsable"),selector,crearBoton("Guardar responsable","",()=>{
      if(!autorizado||turno!==solicitud||!caja.isConnected)return;
      const valor=selector.value;
      if(valor&&!Object.hasOwn(moderadoresDemo,valor)){aviso.textContent="Responsable inválido.";return;}
      try{
        const anteriores=leerAsignaciones();
        const previo=anteriores.find(r=>r.denuncia===id);
        if((previo?.responsable||"")===valor){aviso.textContent="Sin cambios.";return;}
        const siguientes=anteriores.filter(r=>r.denuncia!==id);
        if(valor)siguientes.push({denuncia:id,responsable:valor,autor:sesion.user.id,fecha:new Date().toISOString()});
        if(siguientes.length>1000)throw Error("Límite");
        localStorage.setItem(claveAsignaciones,JSON.stringify(siguientes));aplicar();
      }catch{aviso.textContent="No se pudo guardar la asignación local. Se conservaron los datos anteriores.";}
    }),aviso);
    return caja;
  }
  const tipoFiltro = filtro("Tipo de denuncia", TIPOS);
  const motivoFiltro = filtro("Motivo de denuncia", MOTIVOS);
  const desde = document.createElement("input"); desde.type = "date"; desde.setAttribute("aria-label","Desde");
  const hasta = document.createElement("input"); hasta.type = "date"; hasta.setAttribute("aria-label","Hasta");
  const alcance = filtro("Buscar en", {detalle:"Detalle", usuarios:"Usuarios", contenido:"Contenido"});
  alcance.remove(0);
  const zona = crearParrafo("", "Fechas: " + Intl.DateTimeFormat().resolvedOptions().timeZone);
  function aplicar() { pagina = 0; cargarDenuncias(); }
  const aplicarBoton = crearBoton("Buscar y filtrar", "", aplicar);
  const limpiar = crearBoton("Limpiar filtros", "", () => {
    buscar.value = tipoFiltro.value = motivoFiltro.value = desde.value = hasta.value = filtroResponsable.value = ""; aplicar();
  });
  buscar.addEventListener("keydown", e => { if (e.key === "Enter") aplicar(); });
  controles.style.flexWrap = "wrap";
  const agrupar = document.createElement("input"); agrupar.type = "checkbox";
  const etiquetaGrupo = document.createElement("label"); etiquetaGrupo.append(agrupar, " Agrupar por contenido");
  const clavePrioridades = "yw_admin_prioridades_v1:"+sesion.user.id;
  let manuales = new Map();
  try {
    const guardado=JSON.parse(localStorage.getItem(clavePrioridades)||"[]");
    if(Array.isArray(guardado)) manuales=new Map(guardado.filter(x=>Array.isArray(x)&&typeof x[0]==="string"&&Number.isInteger(x[1])&&x[1]>=0&&x[1]<=3));
  } catch {}
  const claveGrupo = d=>JSON.stringify([d.tipo,d.objeto_id]);
  const niveles=["Normal","Media","Alta","Urgente"];
  const prioridad = ds=>manuales.get(claveGrupo(ds[0])) ?? (ds.some(d=>d.motivo==="acoso"||d.motivo==="contenido_inapropiado") ? 2 : new Set(ds.map(d=>d.denunciante_id).filter(Boolean)).size>=3 ? 1 : 0);
  agrupar.addEventListener("change", aplicar);
  controles.append(etiquetaGrupo, buscar, alcance, zona, tipoFiltro, motivoFiltro, filtroResponsable, desde, hasta, aplicarBoton, limpiar, orden, anterior, siguiente, indicador);
  lista.before(controles);
  orden.addEventListener("change", () => { ascendente = orden.value === "antiguas"; pagina = 0; cargarDenuncias(); });

  function crearParrafo(clase, texto) {
    const parrafo = document.createElement("p");
    if (clase) parrafo.className = clase;
    parrafo.textContent = texto;
    return parrafo;
  }

  function agregarImagen(contenedor, direccion) {
    if (!direccion) return;
    const imagen = document.createElement("img");
    imagen.src = direccion;
    imagen.alt = "Imagen del contenido denunciado";
    imagen.loading = "lazy";
    contenedor.appendChild(imagen);
  }

  async function borrarArchivo(bucket, direccion) {
    if (!direccion) return;
    const partes = direccion.split("/" + bucket + "/");
    if (partes.length !== 2) return;
    await supabaseClient.storage.from(bucket).remove([decodeURIComponent(partes[1])]);
  }

  function direccionVer(denuncia, objeto) {
    if (denuncia.tipo === "publicacion") {
      return "publicacion.html?id=" + encodeURIComponent(denuncia.objeto_id);
    }
    if (denuncia.tipo === "comentario") {
      return objeto ? "publicacion.html?id=" + encodeURIComponent(objeto.publicacion_id) : null;
    }
    if (denuncia.tipo === "perfil") {
      return "perfil.html?id=" + encodeURIComponent(denuncia.objeto_id);
    }
    return "recomendacion.html?id=" + encodeURIComponent(denuncia.objeto_id);
  }

  async function actualizarConteos() {
    const turno = ++solicitudConteos;
    if (!autorizado) return;
    const estados = ["pendiente", "revisada", "descartada"];
    for (const nombre of estados) {
      const { count, error } = await supabaseClient
        .from("denuncias")
        .select("id", { count: "exact", head: true })
        .eq("estado", nombre);
      if (!autorizado || turno !== solicitudConteos) return;
      const valor = error || count == null ? "—" : String(count);
      document.getElementById("conteo-" + nombre).textContent = valor;
      document.getElementById("resumen-" + nombre).textContent = valor;
    }
  }

  async function recargar() {
    await Promise.all([cargarDenuncias(), actualizarConteos()]);
  }

  const claveResoluciones="yw_admin_resoluciones_v1:"+sesion.user.id;
  const motivosResolucion={
    revisada:["Infracción confirmada","Contenido corregido","Revisión completada"],
    descartada:["Sin infracción","Denuncia duplicada","Información insuficiente"],
    pendiente:["Nueva evidencia","Revisión adicional necesaria","Resolución anterior incorrecta"]
  };
  const resolviendo=new Set();
  function leerResoluciones(){
    const datos=JSON.parse(localStorage.getItem(claveResoluciones)||"[]");
    if(!Array.isArray(datos)||datos.length>1000||datos.some(r=>!r||r.autor!==sesion.user.id||typeof r.denuncia!=="string"||!Object.hasOwn(motivosResolucion,r.estado)||!Object.hasOwn(motivosResolucion,r.anterior)||typeof r.motivo!=="string"||!r.motivo.trim()||r.motivo.length>1000||!Number.isFinite(Date.parse(r.fecha))))throw Error("Registro inválido");
    return datos;
  }
  // Vista de solo lectura: conserva el formato y la clave de los registros existentes.
  const historial=document.createElement("section");historial.id="admin-historial";historial.hidden=true;
  historial.setAttribute("aria-label","Historial de resoluciones");
  const navHistorial=crearBoton("Historial de resoluciones","",()=>abrirHistorial());
  navHistorial.dataset.seccion="historial";navHistorial.setAttribute("aria-pressed","false");
  contenido.querySelector("nav").append(navHistorial);
  contenido.append(historial);
  const tituloHistorial=document.createElement("h2");tituloHistorial.textContent="Historial de resoluciones";
  const buscarHistorial=document.createElement("input");buscarHistorial.type="search";buscarHistorial.maxLength=120;buscarHistorial.setAttribute("aria-label","Buscar resoluciones");
  const idHistorial=document.createElement("input");idHistorial.maxLength=120;idHistorial.setAttribute("aria-label","ID exacto de denuncia");
  const estadosHistorial={pendiente:"Pendiente",revisada:"Revisada",descartada:"Descartada"};
  const anteriorHistorial=filtro("Estado anterior",estadosHistorial);
  const nuevoHistorial=filtro("Estado nuevo",estadosHistorial);
  const inicioHistorial=document.createElement("input");inicioHistorial.type="date";inicioHistorial.setAttribute("aria-label","Resoluciones desde");
  const finHistorial=document.createElement("input");finHistorial.type="date";finHistorial.setAttribute("aria-label","Resoluciones hasta");
  const ordenHistorial=filtro("Orden del historial",{recientes:"Más recientes",antiguas:"Más antiguas"});ordenHistorial.remove(0);
  const resultadosHistorial=document.createElement("div");resultadosHistorial.className="historial-resultados";
  const estadoHistorial=crearParrafo("","");estadoHistorial.setAttribute("role","status");
  let paginaHistorial=0;
  const prevHistorial=crearBoton("Anterior historial","",()=>{if(paginaHistorial>0){paginaHistorial--;renderHistorial();}});
  const nextHistorial=crearBoton("Siguiente historial","",()=>{paginaHistorial++;renderHistorial();});
  const aplicarHistorial=()=>{paginaHistorial=0;renderHistorial();};
  const filtrosHistorial=document.createElement("div");filtrosHistorial.className="admin-secciones";filtrosHistorial.style.flexWrap="wrap";
  filtrosHistorial.append(buscarHistorial,idHistorial,anteriorHistorial,nuevoHistorial,inicioHistorial,finHistorial,ordenHistorial,crearBoton("Filtrar historial","",aplicarHistorial),crearBoton("Limpiar historial","",()=>{buscarHistorial.value=idHistorial.value=anteriorHistorial.value=nuevoHistorial.value=inicioHistorial.value=finHistorial.value="";ordenHistorial.value="recientes";aplicarHistorial();}));
  historial.append(tituloHistorial,crearParrafo("","Solo registros locales de esta cuenta y navegador. No constituye una auditoría completa."),filtrosHistorial,prevHistorial,nextHistorial,estadoHistorial,resultadosHistorial);
  function abrirHistorial(id=""){
    if(!autorizado)return;
    document.querySelectorAll("[data-seccion]").forEach(b=>b.setAttribute("aria-pressed",String(b===navHistorial)));
    document.getElementById("admin-resumen").hidden=true;
    document.getElementById("admin-denuncias").hidden=true;
    cerrarCatalogo();historial.hidden=false;idHistorial.value=id;aplicarHistorial();
  }
  function renderHistorial(){
    if(!autorizado||historial.hidden)return;
    resultadosHistorial.replaceChildren();prevHistorial.disabled=nextHistorial.disabled=true;
    if(inicioHistorial.value&&finHistorial.value&&inicioHistorial.value>finHistorial.value){estadoHistorial.textContent="Intervalo de fechas inválido.";return;}
    let datos;
    try{datos=leerResoluciones();}catch{estadoHistorial.textContent="Historial local inaccesible. Los registros se conservaron.";return;}
    const normal=s=>String(s).normalize("NFC").toLocaleLowerCase("es");
    const q=normal(buscarHistorial.value.trim());
    const desde=inicioHistorial.value?new Date(inicioHistorial.value+"T00:00:00").getTime():-Infinity;
    const hasta=finHistorial.value?new Date(finHistorial.value+"T00:00:00"):null;if(hasta)hasta.setDate(hasta.getDate()+1);
    const filas=datos.map((r,i)=>({r,i})).filter(({r})=>(!idHistorial.value.trim()||r.denuncia===idHistorial.value.trim())&&(!anteriorHistorial.value||r.anterior===anteriorHistorial.value)&&(!nuevoHistorial.value||r.estado===nuevoHistorial.value)&&Date.parse(r.fecha)>=desde&&(!hasta||Date.parse(r.fecha)<hasta.getTime())&&[r.motivo,r.autor,r.denuncia].some(v=>normal(v).includes(q)));
    const signo=ordenHistorial.value==="antiguas"?1:-1;
    filas.sort((a,b)=>signo*(Date.parse(a.r.fecha)-Date.parse(b.r.fecha)||a.i-b.i));
    paginaHistorial=Math.min(paginaHistorial,Math.max(0,Math.ceil(filas.length/25)-1));
    estadoHistorial.textContent=filas.length+" resoluciones · Página "+(paginaHistorial+1)+" de "+Math.max(1,Math.ceil(filas.length/25));
    prevHistorial.disabled=paginaHistorial===0;nextHistorial.disabled=(paginaHistorial+1)*25>=filas.length;
    for(const {r} of filas.slice(paginaHistorial*25,(paginaHistorial+1)*25)){
      const fila=document.createElement("article");fila.className="den-historial-registro";
      fila.append(crearParrafo("","Denuncia: "+r.denuncia),crearParrafo("","Estado: "+estadosHistorial[r.anterior]+" → "+estadosHistorial[r.estado]),crearParrafo("", "Motivo: "+r.motivo),crearParrafo("","Autor: "+r.autor),crearParrafo("","Fecha local: "+new Date(r.fecha).toLocaleString("es")));
      resultadosHistorial.append(fila);
    }
  }
  document.querySelectorAll('[data-seccion="resumen"],[data-seccion="denuncias"]').forEach(b=>b.addEventListener("click",()=>{historial.hidden=true;resultadosHistorial.replaceChildren();}));
  limpiarHistorialSesion=()=>{historial.hidden=true;resultadosHistorial.replaceChildren();estadoHistorial.textContent="";buscarHistorial.value=idHistorial.value="";};
  function solicitarResolucion(denuncia,nuevoEstado,tarjeta){
    if(!autorizado||!tarjeta.isConnected||resolviendo.has(denuncia.id)||tarjeta.querySelector(".den-resolucion-form"))return;
    const turno=solicitud;
    const caja=document.createElement("div");caja.className="den-resolucion-form";
    const selector=filtro("Motivo de resolución",Object.fromEntries(motivosResolucion[nuevoEstado].map(m=>[m,m])));
    selector.options[0].textContent="Seleccioná un motivo";
    const otro=document.createElement("option");otro.value="personalizado";otro.textContent="Personalizado";selector.append(otro);
    const entrada=document.createElement("textarea");entrada.maxLength=1000;entrada.hidden=true;entrada.setAttribute("aria-label","Motivo personalizado");
    selector.addEventListener("change",()=>{entrada.hidden=selector.value!=="personalizado";});
    const aviso=crearParrafo("","");aviso.setAttribute("role","status");
    const confirmar=crearBoton("Confirmar resolución","principal",async()=>{
      if(!autorizado||turno!==solicitud||!caja.isConnected||resolviendo.has(denuncia.id))return;
      const motivo=selector.value==="personalizado"?entrada.value.trim():selector.value;
      if(!motivo||motivo.length>1000||(selector.value!=="personalizado"&&!motivosResolucion[nuevoEstado].includes(motivo))){aviso.textContent="Seleccioná o ingresá un motivo válido (hasta 1000 caracteres).";return;}
      let registro;
      try{registro=leerResoluciones();if(registro.length>=1000)throw Error("Límite");}catch{aviso.textContent="Registro local inaccesible o lleno. No se cambió el estado.";return;}
      resolviendo.add(denuncia.id);confirmar.disabled=true;cancelar.disabled=true;
      try{
        const {error}=await supabaseClient.from("denuncias").update({estado:nuevoEstado}).eq("id",denuncia.id);
        if(error){aviso.textContent="No se pudo actualizar la denuncia.";return;}
        if(!autorizado){alert("Estado actualizado; motivo local no guardado por cambio de sesión.");return;}
        try{const actual=leerResoluciones();if(actual.length>=1000)throw Error("Límite");localStorage.setItem(claveResoluciones,JSON.stringify([...actual,{denuncia:String(denuncia.id),anterior:denuncia.estado,estado:nuevoEstado,motivo,autor:sesion.user.id,fecha:new Date().toISOString()}]));}
        catch{alert("El estado cambió, pero no se pudo guardar el motivo local.");}
        await recargar();
      }catch{aviso.textContent="No se pudo confirmar el resultado de la operación.";}
      finally{resolviendo.delete(denuncia.id);confirmar.disabled=false;cancelar.disabled=false;}
    });
    const cancelar=crearBoton("Cancelar resolución","",()=>caja.remove());
    caja.append(crearParrafo("","Cambiar estado a "+nuevoEstado+". El motivo se guarda solo en este navegador."),selector,entrada,confirmar,cancelar,aviso);tarjeta.append(caja);
  }
  function mostrarResolucion(denuncia,tarjeta){
    try{const r=leerResoluciones().filter(x=>x.denuncia===String(denuncia.id)).pop();if(r)tarjeta.append(crearParrafo("den-resolucion","Última resolución local: "+r.estado+" — "+r.motivo+" · Autor: "+r.autor+" · "+new Date(r.fecha).toLocaleString("es")));}catch{tarjeta.append(crearParrafo("","Registro local de resoluciones no disponible."));}
  }

  async function borrarContenido(denuncia, objeto) {
    if (!autorizado) return;
    const tabla = TABLAS[denuncia.tipo];
    if (!tabla) return;

    if (!confirm("¿Borrar este contenido de forma definitiva? No se puede deshacer.")) return;

    const { data: borrados, error } = await supabaseClient
      .from(tabla)
      .delete()
      .eq("id", objeto.id)
      .select("id");

    if (error || !borrados || borrados.length === 0) {
      alert("No se pudo borrar el contenido. Revisá que tu cuenta tenga permisos de administrador.");
      return;
    }

    if (denuncia.tipo === "publicacion") {
      await borrarArchivo("muro", objeto.imagen_url);
      if (!objeto.recomendacion_id) {
        await borrarArchivo("portadas", objeto.rec_portada_url);
      }
    }

    if (denuncia.tipo === "recomendacion") {
      await borrarArchivo("portadas", objeto.portada_url);
    }

    await supabaseClient
      .from("denuncias")
      .update({ estado: "revisada" })
      .eq("tipo", denuncia.tipo)
      .eq("objeto_id", denuncia.objeto_id);

    await recargar();
  }

  function crearBoton(texto, clase, accion) {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "den-boton " + clase;
    boton.textContent = texto;
    boton.addEventListener("click", accion);
    return boton;
  }

  function crearVistaObjeto(denuncia, objeto, nombres) {
    const caja = document.createElement("div");
    caja.className = "den-objeto";

    if (!objeto) {
      caja.appendChild(crearParrafo("den-ausente", "El contenido ya no existe."));
      return caja;
    }

    if (denuncia.tipo === "publicacion") {
      caja.appendChild(crearParrafo("", "@" + (nombres[objeto.user_id] || "usuario") + " publicó:"));
      const texto = objeto.contenido || objeto.titulo;
      if (texto) caja.appendChild(crearParrafo("", texto));
      if (objeto.rec_titulo) caja.appendChild(crearParrafo("", "Recomendación: " + objeto.rec_titulo));
      agregarImagen(caja, objeto.imagen_url || objeto.rec_portada_url);
    }

    if (denuncia.tipo === "comentario") {
      caja.appendChild(crearParrafo("", "@" + (nombres[objeto.user_id] || "usuario") + " comentó:"));
      caja.appendChild(crearParrafo("", objeto.texto));
    }

    if (denuncia.tipo === "perfil") {
      caja.appendChild(crearParrafo("", "@" + objeto.username));
      if (objeto.descripcion) caja.appendChild(crearParrafo("", objeto.descripcion));
    }

    if (denuncia.tipo === "recomendacion") {
      caja.appendChild(crearParrafo("", objeto.titulo + " — de " + objeto.autor));
      caja.appendChild(
        crearParrafo("", "Recomendada por @" + (nombres[objeto.user_id] || "usuario"))
      );
      agregarImagen(caja, objeto.portada_url);
    }

    return caja;
  }

  const claveNotas="yw_admin_notas_v1:"+sesion.user.id;
  const maxNota=2000, maxNotas=1000;
  function leerNotas(){
    const raw=localStorage.getItem(claveNotas);
    const datos=raw===null?[]:JSON.parse(raw);
    if(!Array.isArray(datos)||datos.length>maxNotas||datos.some(n=>!n||typeof n.id!=="string"||typeof n.denuncia!=="string"||n.autor!==sesion.user.id||typeof n.texto!=="string"||!n.texto.trim()||n.texto.length>maxNota||!Number.isFinite(Date.parse(n.creada))||!Number.isFinite(Date.parse(n.editada)))||new Set(datos.map(n=>n.id)).size!==datos.length)throw Error("Notas inválidas");
    return datos;
  }
  function crearNotas(denuncia){
    const caja=document.createElement("details");caja.className="den-notas";
    const resumen=document.createElement("summary");resumen.textContent="Notas administrativas privadas (locales)";
    caja.append(resumen);
    const cuerpo=document.createElement("div");caja.append(cuerpo);
    const turno=solicitud;
    const vigente=()=>autorizado&&turno===solicitud&&caja.isConnected;
    function mostrar(){
      cuerpo.replaceChildren();
      if(!vigente())return;
      let notas;
      try{notas=leerNotas();}catch{cuerpo.append(crearParrafo("","No se pudieron leer las notas locales. No se sobrescribirán los datos."));return;}
      const aviso=crearParrafo("","");aviso.setAttribute("role","status");
      const entrada=document.createElement("textarea");entrada.maxLength=maxNota;entrada.rows=3;entrada.setAttribute("aria-label","Nueva nota administrativa");
      function guardar(cambio){
        if(!vigente())return false;
        try{const siguientes=cambio(leerNotas());if(siguientes.length>maxNotas)throw Error("Límite");localStorage.setItem(claveNotas,JSON.stringify(siguientes));mostrar();return true;}
        catch{aviso.textContent="No se pudo guardar el cambio local. Se conservaron los datos anteriores.";return false;}
      }
      cuerpo.append(crearParrafo("","Solo en este navegador y cuenta. Evitá incluir datos sensibles."),entrada,crearBoton("Añadir nota","",()=>{
        const texto=entrada.value.trim();if(!texto||texto.length>maxNota){aviso.textContent="Ingresá una nota de 1 a 2000 caracteres.";return;}
        const ahora=new Date().toISOString();
        guardar(ns=>[...ns,{id:crypto.randomUUID(),denuncia:String(denuncia.id),autor:sesion.user.id,texto,creada:ahora,editada:ahora}]);
      }),aviso);
      for(const nota of notas.filter(n=>n.denuncia===String(denuncia.id))){
        const item=document.createElement("div");item.className="den-nota";
        const texto=crearParrafo("den-nota-texto",nota.texto);
        item.append(texto,crearParrafo("","Autor: "+nota.autor+" · Creada: "+new Date(nota.creada).toLocaleString("es")+" · Editada: "+new Date(nota.editada).toLocaleString("es")));
        item.append(crearBoton("Editar nota","",()=>{
          if(!vigente()||item.querySelector("textarea"))return;
          const editor=document.createElement("textarea");editor.value=nota.texto;editor.maxLength=maxNota;editor.setAttribute("aria-label","Editar nota administrativa");
          const acciones=document.createElement("div");
          acciones.append(crearBoton("Guardar nota","",()=>{const t=editor.value.trim();if(!t||t.length>maxNota){aviso.textContent="Ingresá una nota de 1 a 2000 caracteres.";return;}guardar(ns=>ns.map(n=>n.id===nota.id?{...n,texto:t,editada:new Date().toISOString()}:n));}),crearBoton("Cancelar edición","",()=>{editor.remove();acciones.remove();}));
          item.append(editor,acciones);
        }),crearBoton("Eliminar nota","",()=>{if(vigente()&&confirm("¿Eliminar esta nota local?"))guardar(ns=>ns.filter(n=>n.id!==nota.id));}));
        cuerpo.append(item);
      }
    }
    caja.addEventListener("toggle",()=>{if(caja.open)mostrar();});
    return caja;
  }

  function crearDenuncia(denuncia, objeto, nombres) {
    const tarjeta = document.createElement("article");
    tarjeta.className = "denuncia";

    const cabecera = document.createElement("div");
    cabecera.className = "den-cabecera";

    const tipo = document.createElement("span");
    tipo.className = "den-tipo";
    tipo.textContent = TIPOS[denuncia.tipo] || denuncia.tipo;

    const motivo = document.createElement("span");
    motivo.className = "den-motivo";
    motivo.textContent = MOTIVOS[denuncia.motivo] || denuncia.motivo;

    const fecha = document.createElement("span");
    fecha.className = "den-fecha";
    fecha.textContent = new Date(denuncia.created_at).toLocaleString("es");

    cabecera.appendChild(tipo);
    cabecera.appendChild(motivo);
    cabecera.appendChild(fecha);
    tarjeta.appendChild(cabecera);

    tarjeta.appendChild(
      crearParrafo(
        "den-por",
        "Denunciada por @" + (nombres[denuncia.denunciante_id] || "usuario")
      )
    );

    if (denuncia.detalle) {
      tarjeta.appendChild(crearParrafo("den-detalle", denuncia.detalle));
    }

    tarjeta.appendChild(crearVistaObjeto(denuncia, objeto, nombres));

    const botones = document.createElement("div");
    botones.className = "den-botones";

    const direccion = direccionVer(denuncia, objeto);
    if (direccion) {
      const ver = document.createElement("a");
      ver.className = "den-boton";
      ver.href = direccion;
      ver.target = "_blank";
      ver.rel = "noopener";
      ver.textContent = "Ver";
      botones.appendChild(ver);
    }

    if (objeto && TABLAS[denuncia.tipo]) {
      botones.appendChild(
        crearBoton("Borrar contenido", "peligro", function () {
          borrarContenido(denuncia, objeto);
        })
      );
    }

    if (denuncia.estado === "pendiente") {
      botones.appendChild(
        crearBoton("Marcar como revisada", "principal", function () {
          solicitarResolucion(denuncia, "revisada", tarjeta);
        })
      );
      botones.appendChild(
        crearBoton("Descartar", "", function () {
          solicitarResolucion(denuncia, "descartada", tarjeta);
        })
      );
    } else {
      botones.appendChild(
        crearBoton("Volver a pendiente", "", function () {
          solicitarResolucion(denuncia, "pendiente", tarjeta);
        })
      );
    }

    tarjeta.appendChild(botones);
    tarjeta.appendChild(crearNotas(denuncia));
    mostrarResolucion(denuncia,tarjeta);
    tarjeta.append(crearBoton("Ver historial de denuncia","",()=>abrirHistorial(String(denuncia.id))));
    tarjeta.append(crearAsignacion(denuncia));
    return tarjeta;
  }

  async function cargarDenuncias() {
    if (!autorizado) return;
    const turno = ++solicitud;
    anterior.disabled = siguiente.disabled = true;
    indicador.textContent = "Página " + (pagina + 1);
    lista.textContent = "Cargando denuncias...";

    if (desde.value && hasta.value && desde.value > hasta.value) { lista.textContent = "El intervalo de fechas no es válido."; return; }
    let consulta = supabaseClient
      .from("denuncias")
      .select("id, tipo, objeto_id, motivo, detalle, estado, created_at, denunciante_id")
      .eq("estado", estadoActual);
    if (tipoFiltro.value) consulta = consulta.eq("tipo", tipoFiltro.value);
    if (motivoFiltro.value) consulta = consulta.eq("motivo", motivoFiltro.value);
    if (buscar.value.trim() && alcance.value === "detalle") consulta = consulta.ilike("detalle", "%" + buscar.value.trim().replace(/[\\%_]/g, m => "\\" + m) + "%");
    if (desde.value) consulta = consulta.gte("created_at", new Date(desde.value + "T00:00:00").toISOString());
    if (hasta.value) { const fin = new Date(hasta.value + "T00:00:00"); fin.setDate(fin.getDate()+1); consulta = consulta.lt("created_at", fin.toISOString()); }
    let denuncias, error, limiteAlcanzado = false;
    const termino = buscar.value.trim();
    const agrupada=agrupar.checked;
    const responsable=filtroResponsable.value;
    let asignaciones=new Map();
    if(responsable){try{asignaciones=new Map(leerAsignaciones().map(r=>[r.denuncia,r.responsable]));}catch{lista.textContent="No se pudieron leer las asignaciones locales.";return;}}
    const coincideResponsable=d=>!responsable||(responsable==="sin"?!asignaciones.has(String(d.id)):asignaciones.get(String(d.id))===responsable);
    let gruposPagina=[];
    if (termino && alcance.value !== "detalle") {
      // Buscar por lotes en las denuncias autorizadas, sin depender de nuevas relaciones SQL.
      const modo = alcance.value;
      const coincidencias = [];
      const normal = s => String(s ?? "").normalize("NFC").toLocaleLowerCase("es");
      const texto = normal(termino.replace(modo === "usuarios" ? /^@/ : /$^/, ""));
      const contiene = s => normal(s).includes(texto);
      for (let offset = 0; ; offset += 50) {
        const lote = await consulta.order("created_at", { ascending: ascendente }).order("id", { ascending: ascendente }).range(offset, offset+49);
        if (turno !== solicitud || !autorizado) return;
        if (lote.error || !Array.isArray(lote.data)) { error = true; break; }
        const objetos = new Map(), usuarios = new Set(lote.data.map(d=>d.denunciante_id).filter(Boolean));
        for (const [tipo,tabla,campos] of [
          ["publicacion","muro_publicaciones","id,user_id,titulo,contenido,rec_titulo"],
          ["comentario","respuestas","id,user_id,texto"],
          ["perfil","profiles","id,username,descripcion"],
          ["recomendacion","recomendaciones","id,user_id,titulo,autor"]
        ]) {
          const ids = [...new Set(lote.data.filter(d=>d.tipo===tipo).map(d=>d.objeto_id))];
          if (!ids.length) continue;
          const r = await supabaseClient.from(tabla).select(campos).in("id",ids);
          if (turno !== solicitud || !autorizado) return;
          if (r.error) { error=true; break; }
          for (const o of r.data || []) { objetos.set(tipo+":"+o.id,o); if(o.user_id) usuarios.add(o.user_id); }
        }
        if (error) break;
        const nombres = new Map();
        if (modo === "usuarios" && usuarios.size) {
          const r = await supabaseClient.from("profiles").select("id,username").in("id",[...usuarios]);
          if (turno !== solicitud || !autorizado) return;
          if(r.error){error=true;break;}
          for(const p of r.data||[]) nombres.set(p.id,p.username);
        }
        for(const d of lote.data){
          const o=objetos.get(d.tipo+":"+d.objeto_id)||{};
          const campos=modo==="usuarios"?[nombres.get(d.denunciante_id),nombres.get(o.user_id),o.username]:[o.titulo,o.contenido,o.rec_titulo,o.texto,o.descripcion,o.autor,o.username];
          if(coincideResponsable(d)&&campos.some(v=>v!=null&&contiene(v))) coincidencias.push(d);
        }
        if((!agrupada && coincidencias.length > (pagina+1)*tamano) || lote.data.length<50) break;
        if(offset>=9950){
          const extra=await consulta.range(10000,10000);
          if(turno!==solicitud||!autorizado)return;
          if(extra.error||!Array.isArray(extra.data)){error=true;break;}
          limiteAlcanzado=extra.data.length>0;
          break;
        }
      }
      denuncias=agrupada?coincidencias:coincidencias.slice(pagina*tamano,(pagina+1)*tamano+1);
    } else if (agrupada || responsable) {
      denuncias=[];
      for(let offset=0;offset<=10000;offset+=50){
        const r=await consulta.order("created_at",{ascending:ascendente}).order("id",{ascending:ascendente}).range(offset,Math.min(offset+49,10000));
        if(turno!==solicitud||!autorizado)return;
        if(r.error||!Array.isArray(r.data)){error=true;break;}
        if(offset===10000){limiteAlcanzado=r.data.length>0;break;}
        denuncias.push(...r.data.filter(coincideResponsable));
        if((!agrupada&&denuncias.length>(pagina+1)*tamano)||r.data.length<50)break;
      }
      if(!agrupada)denuncias=denuncias.slice(pagina*tamano,(pagina+1)*tamano+1);
    } else {
      ({data:denuncias,error}=await consulta.order("created_at", { ascending: ascendente }).order("id", { ascending: ascendente }).range(pagina*tamano,pagina*tamano+tamano));
    }

    if (turno !== solicitud || !autorizado) return;
    if (error) {
      lista.textContent = "No se pudieron cargar las denuncias.";
      return;
    }

    if(agrupada){
      const grupos=new Map();
      for(const d of denuncias){const k=claveGrupo(d);if(!grupos.has(k))grupos.set(k,[]);grupos.get(k).push(d);}
      const todos=[...grupos.values()].sort((a,b)=>prioridad(b)-prioridad(a));
      gruposPagina=todos.slice(pagina*tamano,(pagina+1)*tamano);
      siguiente.disabled=todos.length<=(pagina+1)*tamano;
      denuncias=gruposPagina.flat();
      indicador.textContent+=" — "+todos.length+" grupos encontrados";
    }else siguiente.disabled = denuncias.length <= tamano;
    anterior.disabled = pagina === 0;
    if (limiteAlcanzado) indicador.textContent += " — Búsqueda parcial: límite de 10.000 denuncias. Acotá los filtros.";
    if(!agrupada) denuncias.splice(tamano);
    if (denuncias.length === 0) {
      lista.textContent = limiteAlcanzado ? "No hay coincidencias en las primeras 10.000 denuncias examinadas." : "No hay denuncias en esta lista.";
      return;
    }

    const idsPorTipo = { publicacion: [], comentario: [], perfil: [], recomendacion: [] };
    denuncias.forEach(function (denuncia) {
      const grupo = idsPorTipo[denuncia.tipo];
      if (grupo && !grupo.includes(denuncia.objeto_id)) grupo.push(denuncia.objeto_id);
    });

    const objetos = { publicacion: {}, comentario: {}, perfil: {}, recomendacion: {} };

    if (idsPorTipo.publicacion.length > 0) {
      const { data } = await supabaseClient
        .from("muro_publicaciones")
        .select("id, user_id, titulo, contenido, imagen_url, rec_titulo, rec_portada_url, recomendacion_id")
        .in("id", idsPorTipo.publicacion);
      if (turno !== solicitud || !autorizado) return;
      (data || []).forEach(function (fila) {
        objetos.publicacion[fila.id] = fila;
      });
    }

    if (idsPorTipo.comentario.length > 0) {
      const { data } = await supabaseClient
        .from("respuestas")
        .select("id, user_id, texto, publicacion_id")
        .in("id", idsPorTipo.comentario);
      if (turno !== solicitud || !autorizado) return;
      (data || []).forEach(function (fila) {
        objetos.comentario[fila.id] = fila;
      });
    }

    if (idsPorTipo.perfil.length > 0) {
      const { data } = await supabaseClient
        .from("profiles")
        .select("id, username, descripcion")
        .in("id", idsPorTipo.perfil);
      if (turno !== solicitud || !autorizado) return;
      (data || []).forEach(function (fila) {
        objetos.perfil[fila.id] = fila;
      });
    }

    if (idsPorTipo.recomendacion.length > 0) {
      const { data } = await supabaseClient
        .from("recomendaciones")
        .select("id, user_id, titulo, autor, portada_url")
        .in("id", idsPorTipo.recomendacion);
      if (turno !== solicitud || !autorizado) return;
      (data || []).forEach(function (fila) {
        objetos.recomendacion[fila.id] = fila;
      });
    }

    const idsUsuarios = [];
    function sumarUsuario(id) {
      if (id && !idsUsuarios.includes(id)) idsUsuarios.push(id);
    }
    denuncias.forEach(function (denuncia) {
      sumarUsuario(denuncia.denunciante_id);
    });
    ["publicacion", "comentario", "recomendacion"].forEach(function (tipo) {
      Object.keys(objetos[tipo]).forEach(function (id) {
        sumarUsuario(objetos[tipo][id].user_id);
      });
    });

    const nombres = {};
    if (idsUsuarios.length > 0) {
      const { data: perfiles } = await supabaseClient
        .from("profiles")
        .select("id, username")
        .in("id", idsUsuarios);
      if (turno !== solicitud || !autorizado) return;
      (perfiles || []).forEach(function (perfil) {
        nombres[perfil.id] = perfil.username;
      });
    }

    const fragmento = document.createDocumentFragment();
    function tarjeta(d) { return crearDenuncia(d,objetos[d.tipo]?.[d.objeto_id],nombres); }
    if (!agrupada) denuncias.forEach(d=>fragmento.appendChild(tarjeta(d)));
    else for(const ds of gruposPagina){
      const grupo=document.createElement("details");grupo.className="den-grupo";
      const resumen=document.createElement("summary");
      const clave=claveGrupo(ds[0]);
      const cantidad=new Set(ds.map(d=>d.denunciante_id).filter(Boolean)).size;
      resumen.textContent=(TIPOS[ds[0].tipo]||ds[0].tipo)+" — "+ds.length+" denuncias coincidentes · "+cantidad+" denunciantes distintos · Prioridad "+(manuales.has(clave)?"manual local: ":"orientativa: ")+niveles[prioridad(ds)];
      grupo.append(resumen);
      const selector=filtro("Prioridad manual local",{"0":"Normal","1":"Media","2":"Alta","3":"Urgente"});
      selector.options[0].textContent="Automática";
      selector.value=manuales.has(clave)?String(manuales.get(clave)):"";
      selector.addEventListener("change",()=>{
        if(!autorizado||turno!==solicitud)return;
        const copia=new Map(manuales);
        if(selector.value==="")copia.delete(clave);else copia.set(clave,Number(selector.value));
        try{localStorage.setItem(clavePrioridades,JSON.stringify([...copia]));manuales=copia;aplicar();}
        catch{selector.value=manuales.has(clave)?String(manuales.get(clave)):"";alert("No se pudo guardar la prioridad local.");}
      });
      grupo.append(selector);
      ds.forEach(d=>grupo.append(tarjeta(d)));
      fragmento.append(grupo);
    }
    if (turno === solicitud && autorizado) lista.replaceChildren(fragmento);
  }

  botonesPestana.forEach(function (boton) {
    boton.addEventListener("click", function () {
      estadoActual = boton.dataset.estado;
      pagina = 0;
      botonesPestana.forEach(function (otro) {
        otro.classList.toggle("activa", otro === boton);
      });
      cargarDenuncias();
    });
  });

  await recargar();
})().catch(() => {
  document.getElementById("contenido-admin").hidden = true;
  const estado = document.getElementById("estado-admin");
  estado.hidden = false;
  estado.textContent = "No se pudo inicializar el panel. Recargá la página.";
});
