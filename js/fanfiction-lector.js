// La URL identifica el capítulo. Solo la RPC decide si puede mostrarse.
function iniciarLector(id, el, usuario, leer, cerrarSesion, biblioteca) {
  const dialogo=id("lector"), prefijo="yw.ff6."+usuario+".";
  const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
  const opciones={
    tema:["Tema",["Claro","Oscuro","Sepia"]],
    fuente:["Tipografía",["Georgia","Sistema","Verdana"]],
    letra:["Tamaño (px)",[16,18,20,22,24,28,32]],
    alto:["Interlineado",[1.4,1.6,1.8,2,2.2]],
    ancho:["Ancho (caracteres)",[48,58,68,78,88]],
    margen:["Márgenes (px)",[12,20,28,40]],
    alinear:["Alineación",["Izquierda","Justificada","Centrada"]]
  };
  const base={tema:document.documentElement.dataset.theme==="dark"?"Oscuro":"Claro",
    fuente:"Georgia",letra:20,alto:1.8,ancho:68,margen:20,alinear:"Izquierda"};
  const config={...base};
  let activo,turno=0,fin=false,temporal=false;
  const memoria=new Map();
  biblioteca?.registrar({limpiar(h,c){
    for(const k of memoria.keys())if(uuid.test(k)&&(!h||k===h))memoria.delete(k);
    activo?.limpiar(h,c);
  }});
  function obtener(k){
    try{return memoria.get(k)??JSON.parse(localStorage.getItem(prefijo+k))??{};}
    catch{return {};}
  }
  function guardar(k,v){
    memoria.set(k,v);
    try{localStorage.setItem(prefijo+k,JSON.stringify(v));}
    catch{temporal=true;}
  }
  const local=obtener("preferencias");
  for(const [k,[,valores]] of Object.entries(opciones))
    if(valores.includes(local[k]))config[k]=local[k];

  function aplicar(){
    const s=dialogo.style;
    dialogo.dataset.papel=config.tema;
    s.setProperty("--letra",config.letra+"px");
    s.setProperty("--alto",config.alto);
    s.setProperty("--ancho",config.ancho+"ch");
    s.setProperty("--margen",config.margen+"px");
    s.setProperty("--fuente",config.fuente==="Sistema"?"system-ui":config.fuente);
    s.setProperty("--alinear",({Izquierda:"left",Justificada:"justify",Centrada:"center"})[config.alinear]);
  }
  function boton(p,t,fn){
    const b=el(p,"button",t);
    b.onclick=fn;
    return b;
  }
  function bloque(p,clase,tag="div"){
    const n=el(p,tag,"");
    n.className=clase;
    return n;
  }
  async function pedir(h,c=null,pagina=null,ultimo=null){
    const {data,error}=await supabaseClient.rpc("fanfic_lector",{
      p_historia:h,p_capitulo:c,p_pagina:pagina,p_ultimo:ultimo
    });
    if(error){
      if(["42501","PGRST301","PGRST303"].includes(error.code))cerrarSesion();
      throw error;
    }
    return data;
  }
  function ficha(h,pagina){
    const ultimo=obtener(h).ultimo;
    return pedir(h,null,pagina,uuid.test(ultimo)?ultimo:null);
  }
  function destino(h,c){
    const filtros=location.hash.split("?")[1];
    return (h?"#leer/"+h+"/"+c:"#catalogo")+(filtros?"?"+filtros:"");
  }
  function enlace(p,h,c,t){
    const a=el(p,"a",t);
    a.href=destino(h,c);
    if(a.hash===location.hash)a.onclick=()=>id("vista").close();
    return a;
  }
  function indice(p,h,r,actual){
    const progreso=obtener(h);
    if(!actual&&r.ultimo)enlace(p,h,r.ultimo,"Continuar leyendo").className="bib-btn ff6-continuar";
    const lista=bloque(p,"ff6-indice","ol");
    lista.start=r.pagina*30+1;
    for(const item of r.indice){
      const a=enlace(el(lista,"li",""),h,item.id,item.titulo);
      if(progreso[item.id]?.leido)el(a,"small"," ✓ Leído");
      if(item.id===actual)a.setAttribute("aria-current","page");
    }
  }
  function detener(){
    turno++;
    activo?.salir();
    activo=null;
    dialogo.replaceChildren();
  }
  function volver(){location.hash=destino();}
  dialogo.oncancel=e=>{e.preventDefault();volver();};
  function ruta(abrir){
    detener();
    const [tipo,h,c,extra]=location.hash.split("?")[0].toLowerCase().split("/");
    if(tipo!=="#leer"){
      dialogo.close();
      return false;
    }
    aplicar();
    if(!dialogo.open)dialogo.showModal();
    cargar(h,c,extra,abrir,turno);
    return true;
  }
  async function cargar(h,c,extra,abrir,n){
    const estado=el(dialogo,"p","Cargando capítulo…");
    estado.role="status";
    boton(dialogo,"Volver al catálogo",volver);
    try{
      const r=uuid.test(h)&&uuid.test(c)&&extra===undefined?await pedir(h,c):null;
      if(fin||n!==turno)return;
      if(!r?.capitulo){
        estado.textContent="Este capítulo no está disponible.";
        return;
      }
      dialogo.replaceChildren();
      mostrar(h,c,r,abrir,n);
    }catch{
      if(fin||n!==turno)return;
      dialogo.replaceChildren();
      el(dialogo,"p","No se pudo cargar el capítulo. Revisá la conexión.").role="alert";
      boton(dialogo,"Reintentar",()=>ruta(abrir));
      boton(dialogo,"Volver al catálogo",volver);
    }
  }
  function mostrar(h,c,r,abrir,n){
    const cap=r.capitulo, progreso={...obtener(h)};
    const marca={...progreso[c]};
    let sync,cambio=false;
    let timer,posicionRestaurada=null,reiniciado=false;
    const barra=bloque(dialogo,"ff6-barra","nav");
    barra.setAttribute("aria-label","Lectura");
    boton(barra,"Catálogo",volver);
    boton(barra,"Ficha",()=>abrir(h,r.pagina));
    const panel=bloque(dialogo,"ff6-panel");
    panel.hidden=true;
    const medidor=el(dialogo,"progress","");
    medidor.max=1;
    medidor.setAttribute("aria-label","Progreso de lectura");
    const zona=bloque(dialogo,"ff6-scroll");
    zona.tabIndex=0;
    zona.setAttribute("aria-label","Texto del capítulo");
    const pagina=bloque(zona,"ff6-pagina");
    const cab=bloque(pagina,"ff6-cab","header");
    el(cab,"strong",cap.historia);
    el(cab,"p","Por "+cap.autor+" · "+cap.edad);
    if(cap.avisos)el(cab,"p","Advertencias · "+cap.avisos).className="notaCap";
    el(cab,"small","Capítulo "+cap.numero+" de "+r.total);
    el(cab,"h2",cap.titulo);
    const cuerpo=bloque(pagina,"ff6-texto");
    leer(cuerpo,cap);
    const meta=cuerpo.querySelector(".lecturaCap > small");
    if(meta?.textContent==="Capítulo")meta.remove();
    const palabras=cuerpo.textContent.match(/\S+/g)?.length||0;
    el(cab,"small",Math.max(1,Math.ceil(palabras/220))+" min de lectura");
    const pie=bloque(pagina,"ff6-pie");
    boton(pie,"Comentarios y votos",()=>barra.querySelector("[data-social]").click());
    const marcar=boton(pie,"",()=>{
      marca.leido=!marca.leido;
      marca.manual=!marca.leido;
      reiniciado=false;
      actualizar();
      guardarPosicion(true);
    });
    const acciones=bloque(dialogo,"ff6-barra ff6-acciones");
    if(cap.anterior)enlace(acciones,h,cap.anterior,"← Anterior").className="bib-btn";
    const porcentaje=el(acciones,"span","");
    boton(acciones,"Inicio",()=>{zona.scrollTop=0;zona.focus();});
    if(cap.siguiente)enlace(acciones,h,cap.siguiente,"Siguiente →").className="bib-btn";
    const max=()=>Math.max(0,zona.scrollHeight-zona.clientHeight);
    function actualizar(){
      medidor.value=max()?zona.scrollTop/max():0;
      porcentaje.textContent=Math.round(medidor.value*100)+" %";
      marcar.textContent=marca.leido?"Marcar como no leído":"Marcar como leído";
    }
    function guardarPosicion(manual=false){
      clearTimeout(timer);
      if(reiniciado)return;
      if(posicionRestaurada!==zona.scrollTop)marca.pos=max()?zona.scrollTop/max():0;
      progreso[c]=marca;
      progreso.ultimo=c;
      guardar(h,progreso);
      if(manual===true||cambio)sync?.guardar(marca,manual===true);
      cambio=false;
    }
    function restaurar(pos){
      zona.scrollTop=max()*Math.min(1,Math.max(0,Number(pos)||0));
      posicionRestaurada=zona.scrollTop;
      actualizar();
    }
    zona.onscroll=()=>{
      // Ignorar solo el desplazamiento que produjo la restauración.
      if(zona.scrollTop===posicionRestaurada)return;
      cambio=true;
      posicionRestaurada=null;
      reiniciado=false;
      if(zona.scrollTop>0&&zona.scrollTop>=max()-2&&!marca.manual)marca.leido=true;
      actualizar();
      clearTimeout(timer);
      timer=setTimeout(guardarPosicion,400);
    };
    function ajustar(fn){
      const pos=max()?zona.scrollTop/max():0;
      fn();
      restaurar(pos);
    }
    function preferencias(){
      const grid=bloque(panel,"ff6-ajustes");
      for(const [k,[titulo,valores]] of Object.entries(opciones)){
        const sel=el(el(grid,"label",titulo),"select","");
        for(const v of valores)sel.add(new Option(v,v));
        sel.value=config[k];
        sel.onchange=()=>ajustar(()=>{
          config[k]=valores[sel.selectedIndex];
          guardar("preferencias",config);
          aplicar();
        });
      }
      boton(panel,"Restablecer preferencias",()=>ajustar(()=>{
        Object.assign(config,base);
        guardar("preferencias",config);
        aplicar();
        panel.replaceChildren();
        preferencias();
      }));
      boton(panel,"Reiniciar progreso de esta historia",()=>{
        if(!confirm("¿Borrar la posición y las marcas de esta historia en este dispositivo?"))return;
        clearTimeout(timer);
        for(const k of Object.keys(progreso))delete progreso[k];
        for(const k of Object.keys(marca))delete marca[k];
        sync?.cancelar();
        guardar(h,{});
        reiniciado=true;
        ocultar();
        restaurar(0);
      });
      el(panel,"small",temporal?"Almacenamiento no disponible. Progreso temporal.":"Preferencias locales. Configurá la sincronización en Mi biblioteca · Privacidad.");
    }
    let solicitud=0;
    const cache=new Map([[r.pagina,r]]);
    async function mostrarIndice(i=r.pagina){
      const turnoIndice=++solicitud;
      panel.textContent="Cargando índice…";
      try{
        const datos=cache.get(i)||await pedir(h,c,i);
        if(turnoIndice!==solicitud||turno!==n)return;
        cache.set(i,datos);
        panel.replaceChildren();
        indice(panel,h,datos,c);
        if(i)boton(panel,"Página anterior",()=>mostrarIndice(i-1));
        if((i+1)*30<datos.total)boton(panel,"Página siguiente",()=>mostrarIndice(i+1));
        panel.scrollTop=0;
      }catch{
        if(turnoIndice===solicitud&&turno===n)panel.textContent="No se pudo cargar el índice.";
      }
    }
    function ocultar(){
      solicitud++;
      panel.hidden=true;
      panel.replaceChildren();
      for(const b of barra.querySelectorAll("[aria-expanded]"))b.setAttribute("aria-expanded","false");
      zona.focus({preventScroll:true});
    }
    for(const [nombre,fn] of [["Índice",mostrarIndice],["Ajustes",preferencias],["Comunidad",()=>fanficSocial(panel,h,c)]]){
      const b=boton(barra,nombre,()=>{
        const abrirPanel=b.getAttribute("aria-expanded")==="false";
        ocultar();
        if(abrirPanel){
          panel.hidden=false;
          b.setAttribute("aria-expanded","true");
          fn();
          b.focus();
        }
      });
      b.setAttribute("aria-expanded","false");
      if(nombre==="Comunidad")b.dataset.social="";
    }
    const foco=boton(barra,"Enfoque",()=>{
      ocultar();
      ajustar(()=>{
        const solo=dialogo.classList.toggle("ff6-solo");
        foco.textContent=solo?"Salir del enfoque":"Enfoque";
        foco.setAttribute("aria-pressed",String(solo));
      });
    });
    foco.setAttribute("aria-pressed","false");
    dialogo.onkeydown=e=>{
      if(e.altKey||e.metaKey||e.ctrlKey||e.target.closest("select,input,textarea"))return;
      if(e.key==="Escape"&&(!panel.hidden||dialogo.classList.contains("ff6-solo"))){
        e.preventDefault();
        if(!panel.hidden)ocultar();else foco.click();
        return;
      }
      const ir=e.key==="ArrowLeft"?cap.anterior:e.key==="ArrowRight"?cap.siguiente:null;
      if(ir&&!e.repeat){e.preventDefault();location.hash=destino(h,ir);}
    };
    // Validar al regresar a la pestaña sin volver a descargar el texto.
    async function comprobar(){
      if(document.hidden){guardarPosicion();return;}
      try{
        const datos=await pedir(h,c,r.pagina,c);
        if(turno!==n)return;
        if(datos?.ultimo===c){
          cache.clear();
          cache.set(r.pagina,datos);
          return;
        }
      }catch{
        if(turno!==n)return;
        ruta(abrir);
        return;
      }
      id("vista").close();
      detener();
      el(dialogo,"p","Este capítulo no está disponible.").role="status";
      boton(dialogo,"Volver al catálogo",volver);
    }
    document.addEventListener("visibilitychange",comprobar);
    activo={guardarPosicion,limpiar(hh,cc){
      if(hh&&hh!==h)return;
      if(cc)delete progreso[cc];else for(const k of Object.keys(progreso))delete progreso[k];
      if(!cc||cc===c){
        sync?.cancelar();reiniciado=true;clearTimeout(timer);
        for(const k of Object.keys(marca))delete marca[k];
        restaurar(0);
      }
    },salir(){
      document.removeEventListener("visibilitychange",comprobar);
      guardarPosicion();
      sync?.salir();
      dialogo.onkeydown=null;
      dialogo.classList.remove("ff6-solo");
      zona.onscroll=null;
    }};
    zona.focus({preventScroll:true});
    restaurar(marca.pos);
    guardarPosicion();
    sync=biblioteca?.conectar(h,c,barra,(pos,leido)=>{
      if(turno!==n)return;
      reiniciado=false;marca.pos=pos;marca.leido=leido;marca.manual=!leido;cambio=false;
      restaurar(pos);guardarPosicion();
    },()=>({...marca}));
    for(const img of cuerpo.querySelectorAll("img")){
      if(!img.complete)img.onload=()=>{if(turno===n&&!zona.scrollTop)restaurar(marca.pos);};
    }
  }
  const persistir=()=>activo?.guardarPosicion();
  window.addEventListener("pagehide",persistir);
  return {ruta,indice,ficha,cerrar(){
    fin=true;
    detener();
    dialogo.close();
    window.removeEventListener("pagehide",persistir);
    memoria.clear();
  }};
}
