(async function () {
  const titulo = document.getElementById("bib-titulo");
  const sub = document.getElementById("bib-sub");
  const nav = document.getElementById("bib-estados");
  const lista = document.getElementById("bib-lista");
  const volver = document.getElementById("bib-volver");

  const { pestanas: PESTANAS, etiquetas: ETIQUETAS, filtrar } = window.YW_BIBLIOTECA;

  const organizacionValida=v=>v===undefined||(v&&typeof v.categoria==="string"&&v.categoria.length<=80&&Number.isSafeInteger(v.orden)&&v.orden>=0&&typeof v.autorFavorito==="boolean"&&typeof v.artista==="string"&&v.artista.length<=100);
  const favoritoValido=v=>v===undefined||typeof v==="boolean";
  const extras={en_pausa:"En pausa",releyendo:"Releyendo",en_espera:"En espera",por_comenzar:"Por comenzar"};
  const estadoValido=v=>v===undefined||v===""||Object.hasOwn(extras,v);
  const unidades={capitulos:"Capítulos",tomos:"Tomos",episodios:"Episodios"};
  const progresoValido=p=>p===undefined || (p && Object.hasOwn(unidades,p.unidad) && Number.isSafeInteger(p.actual) && p.actual>=0 && Number.isSafeInteger(p.total) && p.total>=0 && (!p.total||p.actual<=p.total));
  const fechaValida=s=>typeof s==="string" && (s==="" || (/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s));
  const entero=n=>Number.isSafeInteger(n)&&n>=0;
  const seguimientoValido=s=>s===undefined||(s&&fechaValida(s.inicio)&&fechaValida(s.fin)&&(!s.inicio||!s.fin||s.inicio<=s.fin)&&fechaValida(s.recordatorio)&&entero(s.meta)&&entero(s.relecturas)&&(s.ciclos===undefined||(Array.isArray(s.ciclos)&&s.ciclos.length<=500&&s.ciclos.every(c=>c&&fechaValida(c.inicio)&&c.inicio&&fechaValida(c.fin)&&(!c.fin||c.fin>=c.inicio))))&&Array.isArray(s.historial)&&s.historial.length<=500&&s.historial.every(h=>h&&fechaValida(h.fecha)&&h.fecha&&h.progreso&&progresoValido(h.progreso))&&Array.isArray(s.sesiones)&&s.sesiones.length<=500&&s.sesiones.every(h=>h&&fechaValida(h.fecha)&&h.fecha&&entero(h.minutos)&&h.minutos>0&&entero(h.cantidad)&&Object.hasOwn(unidades,h.unidad))&&Array.isArray(s.adaptaciones)&&s.adaptaciones.length<=50&&s.adaptaciones.every(h=>h&&typeof h.nombre==="string"&&h.nombre.trim()&&h.nombre.length<=100&&h.progreso&&progresoValido(h.progreso)));
  const hoy=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
  const seguimientoVacio=()=>({inicio:"",fin:"",recordatorio:"",meta:0,relecturas:0,historial:[],sesiones:[],adaptaciones:[]});
  const tiposHistorial=["historial","sesiones","ciclos"];
  const uuidValido=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
  function asignarIds(datos){for(const r of Object.values(datos))for(const t of tiposHistorial){const vistos=new Set();for(const h of r.seguimiento?.[t]||[]){if(!uuidValido(h.id)||vistos.has(h.id))h.id=crypto.randomUUID();vistos.add(h.id);}}}
  const codificar=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
  const decodificar=s=>{if(typeof s!=="string"||s.length%2||!/^[0-9a-f]+$/i.test(s))throw Error("Cifrado inválido.");return Uint8Array.from(s.match(/../g),v=>parseInt(v,16));};
  async function claveHistorial(password,salt){const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
  let filas = [];
  let activa = "todas";
  let esMia = false;

  function mensaje(texto) {
    const parrafo = document.createElement("p");
    parrafo.className = "ex-vacio";
    parrafo.textContent = texto;
    return parrafo;
  }

  const { data: datosSesion } = await supabaseClient.auth.getSession();
  const miId = datosSesion.session ? datosSesion.session.user.id : null;

  let id = new URLSearchParams(window.location.search).get("id");
  if (!id) id = miId;

  if (!id) {
    lista.replaceChildren(mensaje("Iniciá sesión para ver tu biblioteca."));
    return;
  }

  // Si volvés con "atrás", la lista (Leyendo, Completadas…) queda como estaba.
  const memoria = window.YW_MEMORIA ? window.YW_MEMORIA.leer("biblioteca_" + id) : null;
  if (memoria && (PESTANAS.some(function (par) { return par[0] === memoria.activa; }) || (id===miId && (memoria.activa==="favoritos"||memoria.activa==="creadores"||Object.hasOwn(extras,memoria.activa))))) {
    activa = memoria.activa;
  }

  esMia = id === miId;
  volver.href = "perfil.html?id=" + encodeURIComponent(id);

  const { data: perfil } = await supabaseClient
    .from("profiles")
    .select("username")
    .eq("id", id)
    .maybeSingle();

  if (!perfil) {
    lista.replaceChildren(mensaje("No se encontró el perfil."));
    return;
  }

  titulo.textContent = "Biblioteca de @" + perfil.username;

  // Fetch metadata in bounded batches; render only one page at a time.
  const lote = 100;
  let offset = 0;
  const registros = new Map();
  while (true) {
    const {data,error} = await supabaseClient.from("biblioteca")
      .select("estado, updated_at, recomendacion_id, recomendaciones(id, titulo, autor, portada_url)")
      .eq("user_id", id).order("updated_at",{ascending:false})
      .order("recomendacion_id",{ascending:true}).range(offset,offset+lote-1);
    if (error || !Array.isArray(data)) {
      lista.replaceChildren(mensaje("No se pudo cargar la biblioteca completa. Probá de nuevo."));
      return;
    }
    for (const fila of data) if (fila.recomendaciones) registros.set(fila.recomendacion_id,fila);
    if (data.length < lote) break;
    offset += data.length;
  }
  filas = Array.from(registros.values());
  const clavePersonal = "yw_bib_personal_v1:"+id;
  let personales = Object.create(null);
  if(esMia) try {
    const guardado=JSON.parse(localStorage.getItem(clavePersonal)||"{}");
    for(const [k,v] of Object.entries(guardado)) if(v && typeof v.nota==="string" && v.nota.length<=2000 && Number.isInteger(v.puntuacion) && v.puntuacion>=0 && v.puntuacion<=10 && estadoValido(v.estado) && progresoValido(v.progreso) && seguimientoValido(v.seguimiento) && favoritoValido(v.favorito) && organizacionValida(v.organizacion)) personales[k]=v;
  } catch(e) {}
  function guardarPersonal(nuevo){
    try {asignarIds(nuevo);localStorage.setItem(clavePersonal,JSON.stringify(nuevo));personales=nuevo;}
    catch(e){alert("No se pudieron guardar los datos locales.");return false;}
    actualizarHistorial();actualizarObjetivos();return true;
  }
  if(esMia){try{const copia=structuredClone(personales);asignarIds(copia);if(JSON.stringify(copia)!==JSON.stringify(personales)){localStorage.setItem(clavePersonal,JSON.stringify(copia));personales=copia;}}catch(e){console.warn("No se pudo migrar el historial local.");}}
  let pagina = memoria && Number.isInteger(memoria.pagina) ? Math.max(0,memoria.pagina) : 0;
  const tamano = 50;
  const paginas = document.createElement("nav");
  paginas.className = "bib-estados";
  paginas.setAttribute("aria-label","Páginas de biblioteca");
  lista.after(paginas);

  // Controls operate on the loaded rows, without additional backend requests.
  const controles = document.createElement("div");
  controles.className = "bib-estados bib-controles";
  const buscar = document.createElement("input");
  buscar.type = "search";
  buscar.placeholder = "Buscar título o autor/a";
  buscar.setAttribute("aria-label", buscar.placeholder);
  const orden = document.createElement("select");
  orden.setAttribute("aria-label", "Orden de obras");
  for (const [valor, texto] of [["reciente","Actividad reciente"],["az","Título A–Z"],["za","Título Z–A"],["autor","Autor/a"]]) {
    orden.add(new Option(texto, valor));
  }
  if(esMia)orden.add(new Option("Orden personalizado","personal"));
  const vista = document.createElement("select");
  vista.setAttribute("aria-label","Vista de biblioteca");
  vista.add(new Option("Lista","lista"));
  vista.add(new Option("Cuadrícula","cuadricula"));
  if (memoria && memoria.vista === "cuadricula") vista.value = "cuadricula";
  if (memoria && typeof memoria.busqueda === "string") buscar.value = memoria.busqueda;
  if (memoria && Array.from(orden.options).some(o=>o.value===memoria.orden)) orden.value=memoria.orden;
  vista.addEventListener("change",pintar);
  const categoriaFiltro=document.createElement("select");
  categoriaFiltro.setAttribute("aria-label","Categoría de favoritos");
  function actualizarCategorias(){const anterior=categoriaFiltro.value;categoriaFiltro.replaceChildren(new Option("Todas las categorías",""));for(const c of [...new Set(Object.values(personales).map(v=>v.organizacion?.categoria).filter(Boolean))].sort())categoriaFiltro.add(new Option(c,c));categoriaFiltro.value=[...categoriaFiltro.options].some(o=>o.value===anterior)?anterior:"";}
  actualizarCategorias();categoriaFiltro.addEventListener("change",()=>{pagina=0;pintar();});
  controles.append(buscar, orden, vista);if(esMia)controles.append(categoriaFiltro);
  const preferenciasValidas=p=>p&&typeof p.mostrar==="boolean"&&Array.isArray(p.creadores)&&p.creadores.length<=500&&p.creadores.every(x=>x&&["autor","artista"].includes(x.tipo)&&typeof x.nombre==="string"&&x.nombre.trim()&&x.nombre.length<=100);
  let leerPreferencias=()=>({mostrar:false,creadores:[]}), restaurarPreferencias=()=>{};
  nav.before(controles);
  let actualizarHistorial=()=>{};

  let actualizarObjetivos=()=>{};
  if(esMia){
    const clave="yw_objetivos_v1:"+id;
    const unidadesMeta={...unidades,obras:"Obras completadas"};
    const periodos={diario:"Diario",semanal:"Semanal",mensual:"Mensual",anual:"Anual",personal:"Personalizado"};
    const valido=g=>g&&uuidValido(g.id)&&typeof g.nombre==="string"&&g.nombre.trim()&&g.nombre.length<=100&&Object.hasOwn(unidadesMeta,g.unidad)&&Object.hasOwn(periodos,g.periodo)&&Number.isSafeInteger(g.meta)&&g.meta>0&&g.meta<=1000000&&fechaValida(g.inicio)&&g.inicio&&fechaValida(g.fin)&&(!g.fin||g.fin>=g.inicio)&&typeof g.unidad==="string"&&typeof g.periodo==="string"&&typeof g.pausa==="boolean"&&(g.renovar===undefined||typeof g.renovar==="boolean")&&fechaValida(g.recordatorio);
    const validarLista=x=>Array.isArray(x)&&x.length<=200&&x.every(valido)&&new Set(x.map(g=>g.id)).size===x.length;
    let objetivos=[],bloqueado=false;
    const archivoHistorico=clave+":historial";
    const claveAtomica=clave+":estado";
    let historico=[];
    const historialValido=h=>Array.isArray(h)&&h.length<=10000&&h.every(x=>x&&valido(x.objetivo)&&fechaValida(x.fecha)&&x.fecha&&Number.isSafeInteger(x.cantidad)&&x.cantidad>=x.objetivo.meta);
    try{const h=JSON.parse(localStorage.getItem(archivoHistorico)||"[]");if(!historialValido(h))throw Error();historico=h;}catch(e){bloqueado=true;}
    const renovar=document.createElement("input");renovar.type="checkbox";renovar.setAttribute("aria-label","Renovar automáticamente");
    const historialMetas=document.createElement("div");
    const fechaSiguiente=f=>{const d=new Date(f+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
    const finPeriodo=(f,p)=>{const d=new Date(f+"T00:00:00Z");if(p==="semanal")d.setUTCDate(d.getUTCDate()+6);else if(p==="mensual"||p==="anual"){const dia=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+(p==="anual"?12:1));const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(dia,max+1));d.setUTCDate(d.getUTCDate()-1);}return d.toISOString().slice(0,10);};
    try{const raw=localStorage.getItem(claveAtomica);const x=raw?JSON.parse(raw):{datos:JSON.parse(localStorage.getItem(clave)||"[]"),historial:historico};if(!validarLista(x.datos)||!historialValido(x.historial))throw Error();objetivos=x.datos;historico=x.historial;}catch(e){bloqueado=true;}
    const panel=document.createElement("details");panel.className="bib-controles";
    const resumen=document.createElement("summary");resumen.textContent="Mis objetivos y retos (privados)";
    const estado=document.createElement("p");estado.setAttribute("role","status");
    const contenido=document.createElement("div");
    const boton=(texto,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=texto;b.addEventListener("click",fn);return b;};
    const campo=(nombre,tipo)=>{const e=document.createElement("input");e.type=tipo;e.setAttribute("aria-label",nombre);return e;};
    const nombre=campo("Nombre del objetivo","text"),meta=campo("Cantidad objetivo","number"),inicio=campo("Inicio del objetivo","date"),fin=campo("Fin del objetivo","date"),recordatorio=campo("Recordatorio del objetivo","date");
    nombre.maxLength=100;meta.min=1;meta.max=1000000;meta.step=1;inicio.value=hoy();
    const unidad=document.createElement("select"),periodo=document.createElement("select");
    unidad.setAttribute("aria-label","Unidad del objetivo");periodo.setAttribute("aria-label","Período del objetivo");
    for(const [k,v] of Object.entries(unidadesMeta))unidad.add(new Option(v,k));
    for(const [k,v] of Object.entries(periodos))periodo.add(new Option(v,k));
    periodo.value="personal";
    const calcularFin=()=>{if(inicio.value&&periodo.value!=="personal")fin.value=finPeriodo(inicio.value,periodo.value);};
    inicio.addEventListener("change",calcularFin);periodo.addEventListener("change",calcularFin);
    let editando=null;
    const persistir=(x,h)=>{localStorage.setItem(claveAtomica,JSON.stringify({datos:x,historial:h}));objetivos=x;historico=h;};
    const guardar=x=>{if(bloqueado||!validarLista(x)){estado.textContent="Objetivos inválidos o almacenamiento bloqueado.";return false;}try{persistir(x,historico);actualizarObjetivos();return true;}catch(e){estado.textContent="No se pudieron guardar los objetivos.";return false;}};
    const limpiar=()=>{editando=null;nombre.value="";meta.value="";inicio.value=hoy();fin.value="";recordatorio.value="";periodo.value="personal";renovar.checked=false;};
    const formulario=document.createElement("div");
    for(const [t,e] of [["Nombre",nombre],["Unidad",unidad],["Cantidad",meta],["Período",periodo],["Inicio",inicio],["Fin opcional",fin],["Recordatorio",recordatorio],["Renovación automática",renovar]]){const l=document.createElement("label");l.append(t+" ",e);formulario.append(l);}
    formulario.append(boton("Guardar objetivo",()=>{calcularFin();const anterior=objetivos.find(g=>g.id===editando);const g={id:editando||crypto.randomUUID(),nombre:nombre.value.trim(),unidad:unidad.value,meta:meta.valueAsNumber,periodo:periodo.value,inicio:inicio.value,fin:fin.value,recordatorio:recordatorio.value,pausa:anterior?.pausa||false,renovar:renovar.checked&&periodo.value!=="personal"};if(!valido(g)){estado.textContent="Revisá los campos del objetivo.";return;}if(guardar(anterior?objetivos.map(x=>x.id===g.id?g:x):[...objetivos,g])){limpiar();estado.textContent="Objetivo guardado.";}}),boton("Cancelar edición de objetivo",limpiar));
    const progreso=g=>{let n=0;const dentro=f=>f&&f>=g.inicio&&(!g.fin||f<=g.fin)&&f<=hoy();for(const r of Object.values(personales)){const s=r.seguimiento;if(!s)continue;if(g.unidad==="obras"){if(dentro(s.fin))n++;}else for(const h of s.sesiones)if(h.unidad===g.unidad&&dentro(h.fecha))n=Math.min(Number.MAX_SAFE_INTEGER,n+h.cantidad);}return n;};
    const revisar=()=>{
      if(bloqueado)return;
      let nuevos=objetivos.map(g=>({...g})),h=[...historico],cambio=false;
      for(let i=0;i<nuevos.length;i++){
        let g=nuevos[i];if(g.pausa)continue;
        for(let j=0;j<366;j++){
          const n=progreso(g);
          if(n>=g.meta&&!h.some(x=>x.objetivo.id===g.id&&x.objetivo.inicio===g.inicio)&&h.length<10000){h.push({objetivo:{...g},fecha:hoy(),cantidad:n});cambio=true;}
          if(!g.renovar||g.periodo==="personal"||!g.fin||g.fin>=hoy())break;
          const inicio=fechaSiguiente(g.fin);g={...g,inicio,fin:finPeriodo(inicio,g.periodo),recordatorio:""};nuevos[i]=g;cambio=true;
        }
      }
      if(cambio)try{persistir(nuevos,h);}catch(e){estado.textContent="No se pudo guardar la renovación o el historial.";}
    };
    const avisar=()=>{if(bloqueado||!("Notification" in window)||Notification.permission!=="granted")return;for(const g of objetivos){if(g.pausa||!g.recordatorio||g.recordatorio>hoy()||progreso(g)>=g.meta)continue;const k=clave+":aviso:"+g.id+":"+g.recordatorio;try{if(!localStorage.getItem(k)){new Notification("Yuriworld",{body:"Tenés un objetivo pendiente: "+g.nombre});localStorage.setItem(k,"1");}}catch(e){}}};
    actualizarObjetivos=()=>{revisar();avisar();if(!panel.open)return;historialMetas.replaceChildren();const encabezado=document.createElement("h3");encabezado.textContent="Historial de objetivos cumplidos";historialMetas.append(encabezado);for(const x of historico.slice(-100).reverse()){const p=document.createElement("p");p.textContent=x.objetivo.nombre+" · "+x.cantidad+"/"+x.objetivo.meta+" · "+x.fecha;historialMetas.append(p);}contenido.replaceChildren();if(!objetivos.length)contenido.append(mensaje("Todavía no hay objetivos."));for(const g of objetivos){const n=progreso(g),p=document.createElement("p"),barra=document.createElement("progress");barra.max=g.meta;barra.value=Math.min(n,g.meta);barra.setAttribute("aria-label","Progreso de "+g.nombre);p.textContent=g.nombre+" · "+n+"/"+g.meta+" "+unidadesMeta[g.unidad]+" · "+(n>=g.meta?"Cumplido":g.pausa?"Pausado":g.fin&&g.fin<hoy()?"Vencido":"Activo")+(g.recordatorio&&g.recordatorio<=hoy()&&n<g.meta&&!g.pausa?" · Recordatorio pendiente":"");const item=document.createElement("div");item.append(p,barra,boton("Editar objetivo: "+g.nombre,()=>{editando=g.id;nombre.value=g.nombre;unidad.value=g.unidad;meta.value=g.meta;periodo.value=g.periodo;inicio.value=g.inicio;fin.value=g.fin;recordatorio.value=g.recordatorio;renovar.checked=!!g.renovar;}),boton((g.pausa?"Reanudar":"Pausar")+" objetivo: "+g.nombre,()=>guardar(objetivos.map(x=>x.id===g.id?{...x,pausa:!x.pausa}:x))),boton("Eliminar objetivo: "+g.nombre,()=>{if(confirm("¿Eliminar objetivo?"))guardar(objetivos.filter(x=>x.id!==g.id));}));contenido.append(item);}};
    const archivo=campo("Archivo de objetivos JSON","file");archivo.accept=".json,application/json";
    archivo.addEventListener("change",async()=>{const f=archivo.files[0];archivo.value="";if(!f)return;try{if(f.size>1000000)throw Error();const x=JSON.parse(await f.text());if(x.formato!=="yuriworld-objetivos"||x.version!==1||x.cuenta!==id||!validarLista(x.datos))throw Error();const m=new Map(objetivos.map(g=>[g.id,g]));for(const g of x.datos){if(m.has(g.id)&&JSON.stringify(m.get(g.id))!==JSON.stringify(g))throw Error();m.set(g.id,g);}if(!historialValido(x.historial||[]))throw Error();const hm=new Map(historico.map(h=>[h.objetivo.id+":"+h.objetivo.inicio,h]));for(const h of x.historial||[]){const k=h.objetivo.id+":"+h.objetivo.inicio;if(hm.has(k)&&JSON.stringify(hm.get(k))!==JSON.stringify(h))throw Error();hm.set(k,h);}if(!historialValido([...hm.values()])||!validarLista([...m.values()])||bloqueado)throw Error();if(confirm("¿Recuperar objetivos?")){persistir([...m.values()],[...hm.values()]);actualizarObjetivos();estado.textContent="Objetivos recuperados."; }}catch(e){estado.textContent="Copia de objetivos rechazada."; }});
    panel.append(resumen,formulario,boton("Activar notificaciones de objetivos",async()=>{if(!("Notification" in window)){estado.textContent="Notificaciones no disponibles.";return;}try{const p=await Notification.requestPermission();estado.textContent=p==="granted"?"Notificaciones activadas.":"Permiso no concedido.";avisar();}catch(e){estado.textContent="No se pudieron activar las notificaciones.";}}),boton("Exportar objetivos JSON",()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({formato:"yuriworld-objetivos",version:1,cuenta:id,datos:objetivos,historial:historico})],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="yuriworld-objetivos.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}),archivo,estado,contenido,historialMetas);
    if(bloqueado)estado.textContent="Datos de objetivos inválidos; se conserva el original.";
    panel.addEventListener("toggle",actualizarObjetivos);nav.before(panel);actualizarObjetivos();window.addEventListener("focus",actualizarObjetivos);setInterval(actualizarObjetivos,60000);
  }

  if(esMia){
    const panel=document.createElement("details");panel.className="bib-controles";
    const resumen=document.createElement("summary");resumen.textContent="Mi historial de actividad (privado)";
    const listaHistorial=document.createElement("div");
    const mas=document.createElement("button");mas.type="button";mas.textContent="Mostrar más actividad";
    const busqueda=document.createElement("input");busqueda.type="search";busqueda.placeholder="Buscar obra en historial";busqueda.setAttribute("aria-label","Buscar obra en historial");
    const tipo=document.createElement("select");tipo.setAttribute("aria-label","Tipo de actividad");
    for(const [v,t] of [["","Todas"],["historial","Progreso"],["sesiones","Sesiones"],["ciclos","Relecturas"]])tipo.add(new Option(t,v));
    const desde=document.createElement("input"),hasta=document.createElement("input");desde.type=hasta.type="date";desde.setAttribute("aria-label","Historial desde");hasta.setAttribute("aria-label","Historial hasta");
    const filtros=document.createElement("div");
    for(const [t,e] of [["Obra",busqueda],["Actividad",tipo],["Desde",desde],["Hasta",hasta]]){const l=document.createElement("label");l.append(t+" ",e);filtros.append(l);}
    let limite=50;
    for(const e of [busqueda,tipo,desde,hasta])e.addEventListener("input",()=>{limite=50;actualizarHistorial();});
    actualizarHistorial=()=>{
      if(!panel.open)return;
      const obras=new Map(filas.map(f=>[String(f.recomendaciones.id),f.recomendaciones.titulo]));
      const eventos=[];
      for(const [obra,r] of Object.entries(personales)){
        const s=r.seguimiento;if(!s)continue;
        for(const [i,h] of s.historial.entries())eventos.push({obra,i,tipo:"historial",fecha:h.fecha,texto:"Progreso: "+h.progreso.actual+"/"+(h.progreso.total||"?")+" "+unidades[h.progreso.unidad]});
        for(const [i,h] of s.sesiones.entries())eventos.push({obra,i,tipo:"sesiones",fecha:h.fecha,texto:"Sesión: "+h.minutos+" min · "+h.cantidad+" "+unidades[h.unidad]});
        for(const [i,h] of (s.ciclos||[]).entries()){eventos.push({obra,i,tipo:"ciclos",fecha:h.inicio,texto:"Inicio de relectura"});if(h.fin)eventos.push({obra,i,tipo:"ciclos",fecha:h.fin,texto:"Fin de relectura"});}
      }
      const visibles=eventos.filter(e=>(!tipo.value||e.tipo===tipo.value)&&(!desde.value||e.fecha>=desde.value)&&(!hasta.value||e.fecha<=hasta.value)&&(obras.get(e.obra)||"Obra "+e.obra).toLocaleLowerCase().includes(busqueda.value.trim().toLocaleLowerCase()));
      visibles.sort((a,b)=>b.fecha.localeCompare(a.fecha));
      listaHistorial.replaceChildren();
      let fecha="";
      for(const e of visibles.slice(0,limite)){
        if(fecha!==e.fecha){fecha=e.fecha;const h=document.createElement("h3");h.textContent=fecha;listaHistorial.append(h);}
        const p=document.createElement("p"),a=document.createElement("a");a.href="recomendacion.html?id="+encodeURIComponent(e.obra);a.textContent=obras.get(e.obra)||"Obra "+e.obra;p.append(a,document.createTextNode(" · "+e.texto));const borrar=document.createElement("button");borrar.type="button";borrar.textContent="Eliminar registro";borrar.setAttribute("aria-label","Eliminar actividad: "+e.texto+" · "+a.textContent);
        borrar.onclick=()=>{if(!confirm((e.tipo==="ciclos"?"Eliminar el ciclo completo de relectura?":"Eliminar este registro histórico?")+" Se perderán los cambios de formularios sin guardar."))return;
          const nuevo=structuredClone(personales);const registros=nuevo[e.obra]?.seguimiento?.[e.tipo];if(!registros||!registros[e.i])return;registros.splice(e.i,1);if(guardarPersonal(nuevo))pintar();};
        p.append(" ",borrar);listaHistorial.append(p);
      }
      if(!visibles.length)listaHistorial.textContent=eventos.length?"No hay actividad que coincida con los filtros.":"Todavía no hay actividad registrada.";
      mas.hidden=visibles.length<=limite;
    };
    mas.onclick=()=>{limite+=50;actualizarHistorial();};
    panel.addEventListener("toggle",actualizarHistorial);
    const exportar=document.createElement("button"),importar=document.createElement("button"),archivo=document.createElement("input"),estado=document.createElement("p");
    exportar.type=importar.type="button";exportar.textContent="Exportar historial JSON";importar.textContent="Importar historial JSON";archivo.type="file";archivo.accept=".json,application/json";archivo.hidden=true;archivo.setAttribute("aria-label","Archivo de historial JSON");estado.setAttribute("role","status");
    const tipos=["historial","sesiones","ciclos"];
    const contenido=(t,h)=>t==="historial"?{fecha:h.fecha,progreso:{unidad:h.progreso.unidad,actual:h.progreso.actual,total:h.progreso.total}}:t==="sesiones"?{fecha:h.fecha,minutos:h.minutos,cantidad:h.cantidad,unidad:h.unidad}:{inicio:h.inicio,fin:h.fin};
    const normalizar=(t,h)=>({...contenido(t,h),...(uuidValido(h.id)?{id:h.id}:{})});
    const valido=(t,h)=>h&&typeof h==="object"&&!Array.isArray(h)&&(h.id===undefined||uuidValido(h.id))&&(t==="historial"?typeof h.progreso?.unidad==="string":t==="sesiones"?typeof h.unidad==="string":true)&&seguimientoValido({...seguimientoVacio(),[t]:[h]});
    const cifrar=document.createElement("button");cifrar.type="button";cifrar.textContent="Exportar historial cifrado";
    const exportarDatos=async(cifrado)=>{try{
      const datos=Object.create(null);
      for(const [k,r] of Object.entries(personales)){if(!r.seguimiento)continue;const s=Object.fromEntries(tipos.map(t=>[t,(r.seguimiento[t]||[]).map(h=>normalizar(t,h))]));if(tipos.some(t=>s[t].length))datos[k]=s;}
      let copia={formato:"yuriworld-historial",version:1,cuenta:id,datos};
      if(cifrado){const password=prompt("Contraseña de la copia (mínimo 12 caracteres).");if(password===null)return;if(password.length<12)throw Error("Contraseña demasiado corta.");if(prompt("Repetí la contraseña.")!==password)throw Error("Las contraseñas no coinciden.");const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const key=await claveHistorial(password,salt);const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(copia)));copia={formato:"yuriworld-historial-cifrado",version:1,salt:codificar(salt),iv:codificar(iv),datos:codificar(bytes)};}
      const blob=new Blob([JSON.stringify(copia,null,2)],{type:"application/json"});if(blob.size>10*1024*1024)throw Error("La copia supera 10 MB.");
      const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="yuriworld-historial-"+hoy()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);estado.textContent=cifrado?"Historial cifrado exportado.":"Historial exportado. El archivo contiene datos privados sin cifrar.";
    }catch(e){estado.textContent="Exportación rechazada: "+e.message;}};
    exportar.onclick=()=>exportarDatos(false);cifrar.onclick=()=>exportarDatos(true);
    importar.onclick=()=>archivo.click();
    archivo.onchange=async()=>{
      const file=archivo.files[0];archivo.value="";if(!file)return;
      try{
        if(file.size>10*1024*1024)throw Error("Archivo demasiado grande.");
        let x=JSON.parse(await file.text());
        if(x?.formato==="yuriworld-historial-cifrado"){if(x.version!==1||x.salt?.length!==32||x.iv?.length!==24)throw Error("Cifrado inválido.");const password=prompt("Contraseña de la copia cifrada.");if(password===null){estado.textContent="Importación cancelada.";return;}const key=await claveHistorial(password,decodificar(x.salt));try{x=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:decodificar(x.iv)},key,decodificar(x.datos))));}catch(e){throw Error("Contraseña incorrecta o archivo alterado.");}}
        if(x?.formato!=="yuriworld-historial"||x.version!==1||x.cuenta!==id||!x.datos||typeof x.datos!=="object"||Array.isArray(x.datos))throw Error("Formato o cuenta inválidos.");
        const nuevo=Object.assign(Object.create(null),structuredClone(personales));let agregados=0;
        for(const [k,s] of Object.entries(x.datos)){
          if(!/^[a-zA-Z0-9_-]{1,128}$/.test(k)||!s||!tipos.every(t=>Array.isArray(s[t])&&s[t].length<=500&&s[t].every(h=>valido(t,h))))throw Error("Registro inválido.");
          const r=Object.hasOwn(nuevo,k)?nuevo[k]:{nota:"",puntuacion:0};const seg=r.seguimiento||seguimientoVacio();
          for(const t of tipos){const lista=seg[t]||[],conteo=new Map(),ids=new Map();for(const h of lista){const key=JSON.stringify(contenido(t,h));conteo.set(key,(conteo.get(key)||0)+1);if(h.id)ids.set(h.id,key);}const recibidos=new Set();for(const h of s[t]){const limpio=normalizar(t,h),key=JSON.stringify(contenido(t,h)),n=conteo.get(key)||0;if(limpio.id){if(recibidos.has(limpio.id))throw Error("UUID repetido en la copia.");recibidos.add(limpio.id);if(ids.has(limpio.id)){if(ids.get(limpio.id)!==key)throw Error("Conflicto de UUID: se conservan los datos actuales.");continue;}}else if(n){conteo.set(key,n-1);continue;}limpio.id=limpio.id||crypto.randomUUID();ids.set(limpio.id,key);lista.push(limpio);agregados++;}if(lista.length>500)throw Error("Se supera el límite de 500 registros por tipo y obra.");seg[t]=lista;}
          r.seguimiento=seg;nuevo[k]=r;
        }
        if(!agregados){estado.textContent="No hay registros nuevos.";return;}
        if(!confirm("Recuperar "+agregados+" registros? Se perderán los cambios de formularios sin guardar.")){estado.textContent="Importación cancelada.";return;}
        if(!guardarPersonal(nuevo)){estado.textContent="No se pudo recuperar el historial.";return;}
        pintar();estado.textContent="Historial recuperado: "+agregados+" registros.";
      }catch(e){estado.textContent="Importación rechazada: "+e.message;}
    };
    panel.append(resumen,filtros,exportar,cifrar,importar,archivo,estado,listaHistorial,mas);nav.before(panel);
  }

  if(esMia){
    const claveColecciones="yw_colecciones_v1:"+id;
    let colecciones=[];
    const idValido=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
    const valida=c=>c&&idValido(c.id)&&typeof c.nombre==="string"&&c.nombre.trim()&&c.nombre.length<=80&&typeof c.descripcion==="string"&&c.descripcion.length<=500&&Array.isArray(c.obras)&&c.obras.length<=10000&&c.obras.every(idValido)&&new Set(c.obras).size===c.obras.length&&(c.portada===undefined||c.portada===""||idValido(c.portada))&&(c.etiquetas===undefined||Array.isArray(c.etiquetas)&&c.etiquetas.length<=20&&c.etiquetas.every(t=>typeof t==="string"&&t.length<=40))&&(c.destacada===undefined||typeof c.destacada==="boolean");
    let datosDanados=false;
    try{const x=JSON.parse(localStorage.getItem(claveColecciones)||"[]");if(!Array.isArray(x))throw Error("Formato inválido");const vistos=new Set();for(const item of x){if(colecciones.length>=100||!valida(item)||vistos.has(item.id)){datosDanados=true;continue;}vistos.add(item.id);colecciones.push(item);}}catch(e){datosDanados=true;}

    const panel=document.createElement("section");panel.className="bib-controles";
    const h=document.createElement("h2");h.textContent="Mis colecciones privadas";panel.append(h);
    const nombre=document.createElement("input");nombre.maxLength=80;nombre.placeholder="Nombre de colección";nombre.setAttribute("aria-label","Nombre de colección");
    const descripcion=document.createElement("textarea");descripcion.maxLength=500;descripcion.placeholder="Descripción opcional";descripcion.setAttribute("aria-label","Descripción de colección");
    const crear=document.createElement("button");crear.type="button";crear.className="bib-btn";crear.textContent="Crear colección";
    const filtroColecciones=document.createElement("input");filtroColecciones.type="search";filtroColecciones.placeholder="Buscar colecciones o etiquetas";filtroColecciones.setAttribute("aria-label","Buscar colecciones");filtroColecciones.addEventListener("input",()=>renderColecciones());
    const filtroTipo=document.createElement("select");filtroTipo.setAttribute("aria-label","Filtrar colecciones");for(const [v,t] of [["","Todas"],["con","Con obras"],["sin","Vacías"],["destacadas","Destacadas"],["portada","Con portada"]])filtroTipo.add(new Option(t,v));filtroTipo.addEventListener("change",()=>renderColecciones());
    const exportar=document.createElement("button");exportar.textContent="Exportar colecciones JSON";exportar.type="button";
    const importar=document.createElement("input");importar.type="file";importar.accept=".json,application/json";importar.setAttribute("aria-label","Importar colecciones JSON");
    const aviso=document.createElement("p");aviso.setAttribute("aria-live","polite");
    if(datosDanados)aviso.textContent="Se omitieron datos locales inválidos. El original se conserva hasta guardar cambios.";
    exportar.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({formato:"yuriworld-colecciones",version:1,cuenta:id,colecciones})],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="yuriworld-colecciones.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    importar.onchange=async()=>{try{const archivo=importar.files[0];if(!archivo)return;if(archivo.size>10000000)throw Error("Archivo demasiado grande");const x=JSON.parse(await archivo.text());if(x.formato!=="yuriworld-colecciones"||x.version!==1||x.cuenta!==id||!Array.isArray(x.colecciones)||x.colecciones.length>100||!x.colecciones.every(valida)||new Set(x.colecciones.map(c=>c.id)).size!==x.colecciones.length)throw Error("Copia inválida o de otra cuenta");const mapa=new Map(colecciones.map(c=>[c.id,c]));for(const c of x.colecciones)mapa.set(c.id,{id:c.id,nombre:c.nombre,descripcion:c.descripcion,obras:c.obras,portada:c.portada||"",etiquetas:c.etiquetas||[],destacada:c.destacada===true});if(mapa.size>100)throw Error("Límite de colecciones");if(!confirm("Importar colecciones y reemplazar las que tengan el mismo identificador?"))return;aviso.textContent=guardarColecciones([...mapa.values()])?"Colecciones recuperadas.":"No se pudo guardar la copia.";}catch(e){aviso.textContent="Copia rechazada: "+e.message;}finally{importar.value="";}};
    const listado=document.createElement("div");
    function guardarColecciones(n){try{localStorage.setItem(claveColecciones,JSON.stringify(n));colecciones=n;renderColecciones();return true;}catch(e){alert("No se pudieron guardar las colecciones.");return false;}}
    function renderColecciones(){
      listado.replaceChildren();
      for(const c of colecciones.filter(c=>(!filtroTipo.value||filtroTipo.value==="con"&&c.obras.length>0||filtroTipo.value==="sin"&&!c.obras.length||filtroTipo.value==="destacadas"&&c.destacada||filtroTipo.value==="portada"&&c.portada)&&[c.nombre,c.descripcion,...(c.etiquetas||[])].join(" ").toLowerCase().includes(filtroColecciones.value.trim().toLowerCase()))){
        const d=document.createElement("details"),s=document.createElement("summary");s.textContent=c.nombre+" ("+c.obras.length+")";d.append(s);
        const p=document.createElement("p");p.textContent=c.descripcion;d.append(p);
        const selector=document.createElement("select");selector.setAttribute("aria-label","Obra para "+c.nombre);selector.add(new Option("Elegir obra",""));
        for(const f of filas){const r=f.recomendaciones;if(!c.obras.includes(String(r.id)))selector.add(new Option(r.titulo,String(r.id)));}
        function boton(t,fn){const b=document.createElement("button");b.type="button";b.className="bib-btn";b.textContent=t;b.addEventListener("click",fn);d.append(b);}
        const portada=filas.find(f=>String(f.recomendaciones.id)===c.portada)?.recomendaciones;
        if(portada?.portada_url){const img=document.createElement("img");img.src=portada.portada_url;img.alt="Portada de "+c.nombre;img.loading="lazy";img.width=80;d.append(img);}
        const tags=document.createElement("p");tags.textContent=(c.etiquetas||[]).join(" · ");d.append(tags);
        const portadaSelect=document.createElement("select");portadaSelect.setAttribute("aria-label","Portada de colección "+c.nombre);portadaSelect.add(new Option("Sin portada",""));for(const f of filas){const r=f.recomendaciones;portadaSelect.add(new Option(r.titulo,String(r.id)));}portadaSelect.value=c.portada||"";portadaSelect.addEventListener("change",()=>guardarColecciones(colecciones.map(x=>x.id===c.id?{...x,portada:portadaSelect.value}:x)));d.append(portadaSelect);
        boton("Editar etiquetas",()=>{const t=prompt("Etiquetas separadas por comas",(c.etiquetas||[]).join(", "));if(t===null)return;const etiquetas=[...new Set(t.split(",").map(x=>x.trim()).filter(x=>x&&x.length<=40))].slice(0,20);guardarColecciones(colecciones.map(x=>x.id===c.id?{...x,etiquetas}:x));});
        boton(c.destacada?"Quitar colección destacada":"Destacar colección",()=>guardarColecciones(colecciones.map(x=>x.id===c.id?{...x,destacada:!x.destacada}:x)));
        boton("Duplicar colección",()=>{if(colecciones.length<100)guardarColecciones([...colecciones,{...structuredClone(c),id:crypto.randomUUID(),nombre:(c.nombre+" (copia)").slice(0,80)}]);});
        d.append(selector);boton("Añadir obra",()=>{if(selector.value)guardarColecciones(colecciones.map(x=>x.id===c.id?{...x,obras:[...x.obras,selector.value]}:x));});
        for(const obra of c.obras){const r=filas.find(f=>String(f.recomendaciones.id)===obra)?.recomendaciones;const a=document.createElement("a");a.href="recomendacion.html?id="+encodeURIComponent(obra);a.textContent=r?.titulo||"Obra "+obra;d.append(a);for(const [texto,delta] of [["Subir ",-1],["Bajar ",1]]){const i=c.obras.indexOf(obra);if(i+delta>=0&&i+delta<c.obras.length)boton(texto+a.textContent,()=>{const obras=[...c.obras];[obras[i],obras[i+delta]]=[obras[i+delta],obras[i]];guardarColecciones(colecciones.map(x=>x.id===c.id?{...x,obras}:x));});}boton("Quitar "+a.textContent,()=>guardarColecciones(colecciones.map(x=>x.id===c.id?{...x,obras:x.obras.filter(o=>o!==obra)}:x)));}
        boton("Editar colección",()=>{const n=prompt("Nombre",c.nombre);if(n===null||!n.trim()||n.trim().length>80)return;const desc=prompt("Descripción",c.descripcion);if(desc===null||desc.length>500)return;guardarColecciones(colecciones.map(x=>x.id===c.id?{...x,nombre:n.trim(),descripcion:desc}:x));});
        boton("Eliminar colección",()=>{if(confirm("¿Eliminar "+c.nombre+"? Las obras permanecerán en tu biblioteca."))guardarColecciones(colecciones.filter(x=>x.id!==c.id));});listado.append(d);
      }
    }
    crear.addEventListener("click",()=>{const n=nombre.value.trim();if(!n||colecciones.length>=100)return;if(guardarColecciones([...colecciones,{id:crypto.randomUUID(),nombre:n,descripcion:descripcion.value.trim(),obras:[]}])){nombre.value="";descripcion.value="";}});
    panel.append(nombre,descripcion,crear,filtroColecciones,filtroTipo,exportar,importar,aviso,listado);renderColecciones();nav.before(panel);
  }
  if(esMia){
    const panel=document.createElement("section");panel.className="bib-controles";
    const titulo=document.createElement("h2");titulo.textContent="Creadores y destacados";panel.append(titulo);
    const clave="yw_fav_preferencias_v1:"+id;
    let preferencias={mostrar:false,creadores:[]};
    try{const p=JSON.parse(localStorage.getItem(clave));if(p&&typeof p.mostrar==="boolean"&&Array.isArray(p.creadores))preferencias={mostrar:p.mostrar,creadores:p.creadores.filter(x=>x&&["autor","artista"].includes(x.tipo)&&typeof x.nombre==="string"&&x.nombre.length<=100).slice(0,500)};}catch(e){}
    function guardarPreferencias(p){try{localStorage.setItem(clave,JSON.stringify(p));preferencias=p;render();}catch(e){alert("No se pudieron guardar las preferencias.");}}
    const privacidad=document.createElement("label"), check=document.createElement("input");check.type="checkbox";check.checked=preferencias.mostrar;privacidad.append(check," Mostrar destacados en mi propio perfil (solo este dispositivo)");panel.append(privacidad);
    check.addEventListener("change",()=>{guardarPreferencias({...preferencias,mostrar:check.checked});check.checked=preferencias.mostrar;});
    const tipo=document.createElement("select");tipo.setAttribute("aria-label","Tipo de creador favorito");tipo.add(new Option("Autor/a","autor"));tipo.add(new Option("Artista","artista"));
    const nombre=document.createElement("input");nombre.maxLength=100;nombre.placeholder="Nombre del creador";nombre.setAttribute("aria-label","Nombre del creador favorito");
    const agregar=document.createElement("button");agregar.type="button";agregar.className="bib-btn";agregar.textContent="Añadir creador independiente";
    const listaCreadores=document.createElement("div");
    function render(){listaCreadores.replaceChildren();preferencias.creadores.forEach((x,i)=>{const fila=document.createElement("div");fila.textContent=(x.tipo==="autor"?"Autor/a: ":"Artista: ")+x.nombre+" ";const b=document.createElement("button");b.type="button";b.textContent="Eliminar";b.setAttribute("aria-label","Eliminar creador "+x.nombre);b.addEventListener("click",()=>guardarPreferencias({...preferencias,creadores:preferencias.creadores.filter((_,j)=>j!==i)}));fila.append(b);listaCreadores.append(fila);});}
    agregar.addEventListener("click",()=>{const n=nombre.value.trim();if(!n||preferencias.creadores.length>=500||preferencias.creadores.some(x=>x.tipo===tipo.value&&x.nombre.toLowerCase()===n.toLowerCase()))return;guardarPreferencias({...preferencias,creadores:[...preferencias.creadores,{tipo:tipo.value,nombre:n}]});nombre.value="";});
    leerPreferencias=()=>preferencias;
    restaurarPreferencias=p=>{localStorage.setItem(clave,JSON.stringify(p));preferencias=p;check.checked=p.mostrar;render();};
    panel.append(tipo,nombre,agregar,listaCreadores);render();nav.before(panel);
  }
  if(esMia){
    const copias=document.createElement("div");
    copias.className="bib-estados bib-controles";
    const estado=document.createElement("p");
    estado.setAttribute("role","status");
    const exportar=document.createElement("button");
    exportar.type="button";exportar.className="bib-btn";exportar.textContent="Exportar copia JSON";
    const importar=document.createElement("button");
    importar.type="button";importar.className="bib-btn";importar.textContent="Importar copia JSON";
    const archivo=document.createElement("input");
    archivo.type="file";archivo.accept=".json,application/json";archivo.hidden=true;
    archivo.setAttribute("aria-label","Archivo de copia JSON");
    exportar.addEventListener("click",()=>{
      const copia={formato:"yuriworld-biblioteca-personal",version:1,cuenta:id,fecha:new Date().toISOString(),datos:personales,preferencias:leerPreferencias()};
      const url=URL.createObjectURL(new Blob([JSON.stringify(copia,null,2)],{type:"application/json"}));
      const a=document.createElement("a");a.href=url;a.download="yuriworld-biblioteca-"+new Date().toISOString().slice(0,10)+".json";
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      estado.textContent="Copia preparada. Contiene notas, puntuaciones y estados y progreso locales privados, sin cifrar.";
    });
    importar.addEventListener("click",()=>archivo.click());
    archivo.addEventListener("change",async()=>{
      const file=archivo.files[0];archivo.value="";
      if(!file)return;
      importar.disabled=true;
      try{
        if(file.size>10*1024*1024)throw new Error("Archivo demasiado grande (máximo 10 MB).");
        const copia=JSON.parse(await file.text());
        if(!copia||copia.formato!=="yuriworld-biblioteca-personal"||copia.version!==1||copia.cuenta!==id||!copia.datos||typeof copia.datos!=="object"||Array.isArray(copia.datos))throw new Error("Formato, versión o cuenta incorrectos.");
        if(copia.preferencias!==undefined&&!preferenciasValidas(copia.preferencias))throw new Error("Preferencias inválidas.");
        const entradas=Object.entries(copia.datos);
        const nuevo=Object.assign(Object.create(null),personales);
        let conflictos=0;
        for(const [k,v] of entradas){
          if(!/^[a-zA-Z0-9_-]{1,128}$/.test(k)||!v||typeof v.nota!=="string"||v.nota.length>2000||!Number.isInteger(v.puntuacion)||v.puntuacion<0||v.puntuacion>10||!estadoValido(v.estado)||!progresoValido(v.progreso)||!seguimientoValido(v.seguimiento)||!favoritoValido(v.favorito)||!organizacionValida(v.organizacion))throw new Error("Datos personales inválidos.");
          if(Object.hasOwn(personales,k)&&(personales[k].nota!==v.nota||personales[k].puntuacion!==v.puntuacion||(personales[k].estado||"")!==(v.estado||"")||JSON.stringify(personales[k].progreso)!==JSON.stringify(v.progreso)||JSON.stringify(personales[k].seguimiento)!==JSON.stringify(v.seguimiento)||!!personales[k].favorito!==!!v.favorito||JSON.stringify(personales[k].organizacion)!==JSON.stringify(v.organizacion)))conflictos++;
          nuevo[k]={nota:v.nota,puntuacion:v.puntuacion,...(v.estado?{estado:v.estado}:{}),...(v.progreso?{progreso:{unidad:v.progreso.unidad,actual:v.progreso.actual,total:v.progreso.total}}:{}),...(v.seguimiento?{seguimiento:v.seguimiento}:{}),...(v.favorito?{favorito:true}:{}),...(v.organizacion?{organizacion:v.organizacion}:{}),...(v.destacado===true&&v.favorito===true&&typeof v.tituloDestacado==="string"&&v.tituloDestacado.length<=300?{destacado:true,tituloDestacado:v.tituloDestacado}:{})};
        }
        if(!confirm("Importar "+entradas.length+" registros locales. Se reemplazarán "+conflictos+" registros diferentes. Los demás se conservarán. Las preferencias incluidas reemplazarán las actuales. Los cambios sin guardar se perderán.")){estado.textContent="Importación cancelada.";return;}
        const anteriores=structuredClone(leerPreferencias());
        let preferenciasEscritas=false;
        try{
          if(copia.preferencias!==undefined){restaurarPreferencias(copia.preferencias);preferenciasEscritas=true;}
          if(!guardarPersonal(nuevo))throw new Error("No se pudo guardar la biblioteca.");
        }catch(error){
          if(preferenciasEscritas){
            try{restaurarPreferencias(anteriores);}catch(e){throw new Error("Falló la restauración de preferencias. Conservá tu copia JSON y revisá el almacenamiento.");}
          }
          throw error;
        }
        pintar();estado.textContent="Copia recuperada: "+entradas.length+" registros.";
      }catch(e){estado.textContent="Copia rechazada: "+(e instanceof SyntaxError?"JSON inválido.":e.message);}
      finally{importar.disabled=false;}
    });
    copias.append(exportar,importar,archivo,estado);controles.after(copias);
  }
  buscar.addEventListener("input", () => {pagina=0;pintar();});
  orden.addEventListener("change", () => {pagina=0;pintar();});
  const normalizar = valor => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function buscarFilas(estado) {
    const palabras = normalizar(buscar.value).trim().split(/\s+/);
    return filas.filter(fila=>!esMia||!categoriaFiltro.value||personales[String(fila.recomendaciones.id)]?.organizacion?.categoria===categoriaFiltro.value).filter(fila => estado==="todas" || (estado==="creadores" ? esMia && (personales[String(fila.recomendaciones.id)]?.organizacion?.autorFavorito||personales[String(fila.recomendaciones.id)]?.organizacion?.artista) : estado==="favoritos" ? esMia && personales[String(fila.recomendaciones.id)]?.favorito : (esMia && personales[String(fila.recomendaciones.id)]?.estado || fila.estado)===estado)).filter(fila => {
      const rec = fila.recomendaciones;
      const texto = normalizar(rec.titulo + " " + (rec.autor || ""));
      return palabras.every(palabra => texto.includes(palabra));
    });
  }
  function contar(estado) {
    return buscarFilas(estado).length;
  }

  function crearFila(fila) {
    const rec = fila.recomendaciones;

    const enlace = document.createElement("a");
    enlace.className = "ex-obra";
    enlace.href = "recomendacion.html?id=" + encodeURIComponent(rec.id);

    const portada = document.createElement("img");
    portada.className = "ex-portada";
    portada.src = rec.portada_url;
    portada.alt = "Portada de " + rec.titulo;
    portada.loading = "lazy";

    const info = document.createElement("div");
    info.className = "ex-info";

    const nombre = document.createElement("p");
    nombre.className = "ex-obra-titulo";
    nombre.textContent = rec.titulo;

    const autor = document.createElement("p");
    autor.className = "ex-obra-datos";
    autor.textContent = "de " + rec.autor;

    const etiqueta = document.createElement("span");
    etiqueta.className = "bib-etiqueta " + fila.estado;
    const local=esMia && personales[String(rec.id)]?.estado;
    etiqueta.textContent = local ? extras[local]+" (local)" : ETIQUETAS[fila.estado] || fila.estado;

    info.appendChild(nombre);
    info.appendChild(autor);
    info.appendChild(etiqueta);

    enlace.appendChild(portada);
    enlace.appendChild(info);
    if(!esMia) return enlace;
    const tarjeta=document.createElement("article");
    tarjeta.className="bib-personal";
    const detalle=document.createElement("details");
    const resumen=document.createElement("summary");
    const previo=personales[String(rec.id)]||{nota:"",puntuacion:0};
    resumen.textContent="Datos personales (locales)"+(previo.puntuacion?" · "+previo.puntuacion+"/10":"");
    const nota=document.createElement("textarea");
    nota.maxLength=2000;nota.value=previo.nota;nota.setAttribute("aria-label","Nota de "+rec.titulo);
    const puntuacion=document.createElement("select");
    puntuacion.setAttribute("aria-label","Puntuación de "+rec.titulo);
    for(let n=0;n<=10;n++) puntuacion.add(new Option(n?String(n)+"/10":"Sin puntuación",String(n)));
    puntuacion.value=String(previo.puntuacion);
    const estadoLocal=document.createElement("select");
    estadoLocal.setAttribute("aria-label","Estado local de "+rec.titulo);
    estadoLocal.add(new Option("Usar estado sincronizado",""));
    for(const [k,v] of Object.entries(extras)) estadoLocal.add(new Option(v+" (local)",k));
    estadoLocal.value=previo.estado||"";
    const unidad=document.createElement("select");
    unidad.setAttribute("aria-label","Unidad de progreso de "+rec.titulo);
    for(const [k,v] of Object.entries(unidades)) unidad.add(new Option(v,k));
    const actual=document.createElement("input"), total=document.createElement("input");
    for(const [campo,label] of [[actual,"Progreso actual"],[total,"Total (0 si se desconoce)"]]){
      campo.type="number";campo.min="0";campo.step="1";campo.required=true;
      campo.setAttribute("aria-label",label+" de "+rec.titulo);
    }
    unidad.value=previo.progreso?.unidad||"capitulos";
    actual.value=previo.progreso?.actual??0;total.value=previo.progreso?.total??0;
    const avance=document.createElement("p");
    function mostrarAvance(p){avance.textContent=p?unidades[p.unidad]+": "+p.actual+(p.total?" / "+p.total+" · "+Math.round(p.actual/p.total*100)+"%":" · Total desconocido"):"Sin progreso registrado";}
    mostrarAvance(previo.progreso);
    const seguimiento=document.createElement("fieldset");
    const leyenda=document.createElement("legend");leyenda.textContent="Seguimiento avanzado";seguimiento.append(leyenda);
    let avanzado=structuredClone(previo.seguimiento||seguimientoVacio());
    function campo(nombre,tipo,valor){
      const label=document.createElement("label");label.textContent=nombre;
      const input=document.createElement("input");input.type=tipo;input.value=valor;
      input.setAttribute("aria-label",nombre+" de "+rec.titulo);
      if(tipo==="number"){input.min="0";input.step="1";}
      label.append(input);seguimiento.append(label);return input;
    }
    const inicio=campo("Fecha de inicio","date",avanzado.inicio), fin=campo("Fecha de finalización","date",avanzado.fin);
    const meta=campo("Objetivo de unidades","number",avanzado.meta), recordatorio=campo("Recordatorio","date",avanzado.recordatorio);
    const relecturas=campo("Relecturas completadas","number",avanzado.relecturas);
    const minutos=campo("Minutos de sesión","number",0), cantidad=campo("Unidades de sesión","number",0);
    const nombreAdaptacion=campo("Nombre de adaptación","text","");
    nombreAdaptacion.maxLength=100;
    const unidadAdaptacion=document.createElement("select");unidadAdaptacion.setAttribute("aria-label","Unidad de adaptación de "+rec.titulo);
    for(const [k,v] of Object.entries(unidades))unidadAdaptacion.add(new Option(v,k));
    seguimiento.append(unidadAdaptacion);
    const avanceAdaptacion=campo("Progreso de adaptación","number",0), totalAdaptacion=campo("Total de adaptación","number",0);
    const registro=document.createElement("div");registro.setAttribute("aria-label","Historial de seguimiento de "+rec.titulo);
    const cicloInicio=campo("Inicio de relectura","date",hoy()), cicloFin=campo("Fin de relectura","date","");
    function mostrarRegistro(){
      registro.replaceChildren();
      const linea=(t,coleccion,i,editar)=>{const el=document.createElement("div");el.textContent=t;registro.append(el);
        if(!coleccion)return;
        for(const [nombre,accion] of [["Editar",editar],["Eliminar",()=>{if(confirm("¿Eliminar este registro?")){coleccion.splice(i,1);mostrarRegistro();}}]]){
          if(!accion)continue;
          const b=document.createElement("button");b.type="button";b.className="bib-btn";b.textContent=nombre;b.setAttribute("aria-label",nombre+" "+t);b.addEventListener("click",accion);el.append(b);
        }
      };
      const pedir=(label,valor)=>prompt(label,String(valor));
      function editarProgreso(h){
        const fecha=pedir("Fecha (AAAA-MM-DD)",h.fecha);if(fecha===null)return;
        const a=pedir("Progreso actual",h.progreso.actual);if(a===null||!a.trim())return;
        const t=pedir("Total (0 desconocido)",h.progreso.total);if(t===null||!t.trim())return;
        const p={...h.progreso,actual:Number(a),total:Number(t)};
        if(!fecha||!fechaValida(fecha)||!progresoValido(p)){alert("Registro inválido.");return;}
        h.fecha=fecha;h.progreso=p;mostrarRegistro();
      }
      function editarSesion(h){
        const fecha=pedir("Fecha (AAAA-MM-DD)",h.fecha);if(fecha===null)return;
        const m=pedir("Minutos",h.minutos);if(m===null||!m.trim())return;
        const n=pedir("Unidades",h.cantidad);if(n===null||!n.trim())return;
        if(!fecha||!fechaValida(fecha)||!entero(Number(m))||Number(m)===0||!entero(Number(n))){alert("Sesión inválida.");return;}
        Object.assign(h,{fecha,minutos:Number(m),cantidad:Number(n)});mostrarRegistro();
      }
      linea("Objetivo: "+(avanzado.meta?actual.value+"/"+avanzado.meta:"Sin objetivo"));
      if(avanzado.recordatorio&&avanzado.recordatorio<=hoy())linea("Recordatorio pendiente: "+avanzado.recordatorio);
      avanzado.historial.forEach((h,i)=>linea(h.fecha+" · "+unidades[h.progreso.unidad]+": "+h.progreso.actual+"/"+(h.progreso.total||"?"),avanzado.historial,i,()=>editarProgreso(h)));
      avanzado.sesiones.forEach((h,i)=>linea(h.fecha+" · "+h.minutos+" min · "+h.cantidad+" "+unidades[h.unidad],avanzado.sesiones,i,()=>editarSesion(h)));
      avanzado.adaptaciones.forEach((h,i)=>linea(h.nombre+" · "+unidades[h.progreso.unidad]+": "+h.progreso.actual+"/"+(h.progreso.total||"?"),avanzado.adaptaciones,i));
      (avanzado.ciclos||[]).forEach((h,i)=>linea("Relectura "+(i+1)+": "+h.inicio+" — "+(h.fin||"En curso"),avanzado.ciclos,i,()=>{const fin=prompt("Fin de relectura (vacío si sigue en curso)",h.fin);if(fin===null)return;if(!fechaValida(fin)||(fin&&fin<h.inicio)){alert("Fecha inválida.");return;}h.fin=fin;mostrarRegistro();}));
    }
    function botonAvanzado(texto,accion){const b=document.createElement("button");b.type="button";b.className="bib-btn";b.textContent=texto;b.addEventListener("click",accion);seguimiento.append(b);}
    botonAvanzado("Añadir sesión",()=>{
      if(!entero(minutos.valueAsNumber)||minutos.valueAsNumber===0||!entero(cantidad.valueAsNumber)||avanzado.sesiones.length>=500){alert("Sesión inválida o límite alcanzado.");return;}
      avanzado.sesiones.push({fecha:hoy(),minutos:minutos.valueAsNumber,cantidad:cantidad.valueAsNumber,unidad:unidad.value});minutos.value=0;cantidad.value=0;mostrarRegistro();
    });
    botonAvanzado("Añadir o actualizar adaptación",()=>{
      const nombre=nombreAdaptacion.value.trim(), progreso={unidad:unidadAdaptacion.value,actual:avanceAdaptacion.valueAsNumber,total:totalAdaptacion.valueAsNumber};
      const i=avanzado.adaptaciones.findIndex(a=>a.nombre===nombre);
      if(!nombre||nombre.length>100||!progresoValido(progreso)||(i<0&&avanzado.adaptaciones.length>=50)){alert("Adaptación inválida o límite alcanzado.");return;}
      if(i<0)avanzado.adaptaciones.push({nombre,progreso});else avanzado.adaptaciones[i]={nombre,progreso};
      mostrarRegistro();
    });
    botonAvanzado("Añadir relectura",()=>{
      const ciclo={inicio:cicloInicio.value,fin:cicloFin.value};
      if(!ciclo.inicio||!fechaValida(ciclo.inicio)||!fechaValida(ciclo.fin)||(ciclo.fin&&ciclo.fin<ciclo.inicio)||(avanzado.ciclos||[]).length>=500){alert("Relectura inválida o límite alcanzado.");return;}
      (avanzado.ciclos||(avanzado.ciclos=[])).push(ciclo);mostrarRegistro();
    });
    seguimiento.append(registro);mostrarRegistro();
    const org=previo.organizacion||{categoria:"",orden:0,autorFavorito:false,artista:""};
    const categoria=campo("Categoría de favorito","text",org.categoria);categoria.maxLength=80;
    const prioridad=campo("Orden personalizado","number",org.orden);
    const autorFav=campo("Autor/a favorito/a","checkbox","");autorFav.checked=org.autorFavorito;
    const artista=campo("Artista favorito/a (nombre manual)","text",org.artista);artista.maxLength=100;
    const guardar=document.createElement("button");
    guardar.type="button";guardar.className="bib-btn";guardar.textContent="Guardar datos personales";
    guardar.addEventListener("click",()=>{
      const progreso={unidad:unidad.value,actual:actual.valueAsNumber,total:total.valueAsNumber};
      if(!progresoValido(progreso)){alert("Revisá el progreso: debe ser entero, no negativo y no superar el total conocido.");return;}
      const nuevo=Object.assign(Object.create(null),personales);
      const siguiente=structuredClone(avanzado);
      Object.assign(siguiente,{inicio:inicio.value,fin:fin.value,meta:meta.valueAsNumber,recordatorio:recordatorio.value,relecturas:relecturas.valueAsNumber});
      const anterior=personales[String(rec.id)]?.progreso;
      if(JSON.stringify(anterior)!==JSON.stringify(progreso)&&(anterior||progreso.actual||progreso.total||progreso.unidad!=="capitulos")){
        if(siguiente.historial.length>=500){alert("Historial lleno: exportá y eliminá registros antes de guardar otro progreso.");return;}siguiente.historial.push({fecha:hoy(),progreso,id:crypto.randomUUID()});
      }
      if(!seguimientoValido(siguiente)){alert("Revisá las fechas y cantidades del seguimiento.");return;}
      const organizacion={categoria:categoria.value.trim(),orden:prioridad.valueAsNumber,autorFavorito:autorFav.checked,artista:artista.value.trim()};
      if(!organizacionValida(organizacion)){alert("Organización inválida.");return;}
      const incluirOrganizacion=organizacion.categoria||organizacion.orden||organizacion.autorFavorito||organizacion.artista;
      const incluirSeguimiento=JSON.stringify(siguiente)!==JSON.stringify(seguimientoVacio());
      const incluirProgreso=previo.progreso||progreso.actual||progreso.total||progreso.unidad!=="capitulos";
      nuevo[String(rec.id)]={nota:nota.value,puntuacion:Number(puntuacion.value),...(estadoLocal.value?{estado:estadoLocal.value}:{}),...(incluirProgreso?{progreso}:{}),...(incluirSeguimiento?{seguimiento:siguiente}:{}),...(personales[String(rec.id)]?.favorito?{favorito:true}:{}),...(incluirOrganizacion?{organizacion}:{}),...(personales[String(rec.id)]?.destacado?{destacado:true,tituloDestacado:personales[String(rec.id)].tituloDestacado}:{})};
      if(guardarPersonal(nuevo) && (previo.estado||"")!==estadoLocal.value){pintar();return;}
      if(personales===nuevo){avanzado=siguiente;mostrarRegistro();actualizarCategorias();pintarPestanas();}
      if(personales===nuevo) mostrarAvance(nuevo[String(rec.id)].progreso);
      if(personales===nuevo) resumen.textContent="Datos personales (locales)"+(Number(puntuacion.value)?" · "+puntuacion.value+"/10":"")+" · Guardado";
    });
    detalle.append(resumen,nota,puntuacion,estadoLocal,avance,unidad,actual,total,seguimiento,guardar);
    const favorito=document.createElement("button");
    favorito.type="button";favorito.className="bib-btn";
    function mostrarFavorito(){const marcado=!!personales[String(rec.id)]?.favorito;favorito.textContent=marcado?"★ Quitar de favoritos":"☆ Añadir a favoritos";favorito.setAttribute("aria-pressed",String(marcado));favorito.setAttribute("aria-label",(marcado?"Quitar de favoritos: ":"Añadir a favoritos: ")+rec.titulo);}
    mostrarFavorito();
    favorito.addEventListener("click",()=>{
      const nuevo=Object.assign(Object.create(null),personales);
      const registro={...(personales[String(rec.id)]||{nota:"",puntuacion:0})};
      if(registro.favorito){delete registro.favorito;delete registro.destacado;delete registro.tituloDestacado;}else registro.favorito=true;
      nuevo[String(rec.id)]=registro;
      if(guardarPersonal(nuevo)){if(activa==="favoritos")pintar();else{mostrarFavorito();mostrarDestacado();pintarPestanas();}}
    });
    const destacar=document.createElement("button");destacar.type="button";destacar.className="bib-btn";
    function mostrarDestacado(){const marcado=!!personales[String(rec.id)]?.destacado;destacar.textContent=marcado?"Quitar destacado":"Destacar en mi perfil";destacar.setAttribute("aria-pressed",String(marcado));destacar.setAttribute("aria-label",destacar.textContent+": "+rec.titulo);}
    mostrarDestacado();destacar.addEventListener("click",()=>{const nuevo=Object.assign(Object.create(null),personales);const r={...(personales[String(rec.id)]||{nota:"",puntuacion:0})};if(r.destacado){delete r.destacado;delete r.tituloDestacado;}else{r.destacado=true;r.tituloDestacado=String(rec.titulo).slice(0,300);r.favorito=true;}nuevo[String(rec.id)]=r;if(guardarPersonal(nuevo)){mostrarDestacado();mostrarFavorito();pintarPestanas();}});
    tarjeta.append(enlace,favorito,destacar,detalle);
    return tarjeta;
  }

  function pintarPestanas() {
    nav.replaceChildren();
    (esMia?PESTANAS.concat(Object.entries(extras),[["favoritos","Favoritos"],["creadores","Creadores favoritos"]]):PESTANAS).forEach(function (par) {
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "bib-btn" + (par[0] === activa ? " activo" : "");
      boton.textContent = par[1] + " (" + contar(par[0]) + ")";
      boton.addEventListener("click", function () {
        activa = par[0];
        pagina = 0;
        pintar();
      });
      nav.appendChild(boton);
    });
  }

  function pintar() {
    lista.classList.toggle("bib-cuadricula",vista.value==="cuadricula");
    actualizarCategorias();pintarPestanas();

    const visibles = buscarFilas(activa);
    if(orden.value==="personal"&&esMia){visibles.sort((a,b)=>(personales[String(a.recomendaciones.id)]?.organizacion?.orden||Number.MAX_SAFE_INTEGER)-(personales[String(b.recomendaciones.id)]?.organizacion?.orden||Number.MAX_SAFE_INTEGER));}
    else if (orden.value !== "reciente") {
      const campo = orden.value === "autor" ? "autor" : "titulo";
      const sentido = orden.value === "za" ? -1 : 1;
      visibles.sort((a,b) => sentido * String(a.recomendaciones[campo] || "").localeCompare(String(b.recomendaciones[campo] || ""), "es", {sensitivity:"base"}));
    }

    sub.textContent = filas.length + (filas.length === 1 ? " obra guardada" : " obras guardadas") + " · " + visibles.length + " visibles";

    paginas.replaceChildren();
    const total = Math.max(1,Math.ceil(visibles.length/tamano));
    pagina = Math.min(pagina,total-1);
    for (const [texto,delta] of [["Anterior",-1],["Siguiente",1]]) {
      const b = document.createElement("button");
      b.type="button"; b.className="bib-btn"; b.textContent=texto;
      b.disabled=pagina+delta<0 || pagina+delta>=total;
      b.addEventListener("click",()=>{pagina+=delta;pintar();});
      paginas.append(b);
    }
    const indicador=document.createElement("span");
    indicador.textContent="Página "+(pagina+1)+" de "+total;
    paginas.insertBefore(indicador,paginas.lastChild);
    if (visibles.length === 0) {
      lista.replaceChildren(
        mensaje(
          filas.length === 0
            ? esMia
              ? "Todavía no guardaste ninguna obra. Abrí una obra y elegí «Quiero leer», «Leyendo», «Completada» o «Abandonada»."
              : "Esta persona todavía no guardó obras."
            : "No hay obras en esta lista."
        )
      );
      return;
    }

    lista.replaceChildren.apply(lista, visibles.slice(pagina*tamano,(pagina+1)*tamano).map(crearFila));
  }

  pintar();

  if (window.YW_MEMORIA) {
    window.YW_MEMORIA.vigilar("biblioteca_" + id, function () {
      return { activa, pagina, vista:vista.value, busqueda:buscar.value, orden:orden.value };
    });
    if (memoria && memoria.y > 0) {
      window.YW_MEMORIA.restaurarPosicion(memoria.y);
    }
  }
})();
    
