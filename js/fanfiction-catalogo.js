function iniciarCatalogo(id, el, fichas, cargarEditor, cerrarEditor, lector, biblioteca, estudio, eventos) {
  const raiz=id("catalogoFF"), nav=id("rutasFF"), modal=id("vista");
  const secciones={nuevas:"Publicadas recientemente",recientes:"Actualizadas recientemente",
    completada:"Historias completadas",en_curso:"Historias en curso"};
  const campos={fandom:"Fandom",generos:"Género",parejas:"Pareja",idioma:"Idioma",
    edad:"Clasificación por edad",estado:"Estado narrativo",formato:"Formato",au:"Universo alternativo",
    crossover:"Crossover",avisos:"Advertencia de contenido",min:"Capítulos desde",max:"Capítulos hasta"};
  const opciones=Object.fromEntries(Object.values(fichas.secciones).flat().map(([k,,v])=>[k,v]));
  const ordenes={publicada:"Publicación reciente",actualizada:"Última actualización",az:"Título A-Z",
    za:"Título Z-A",mas:"Más capítulos",menos:"Menos capítulos"};
  const inicio="#catalogo";
  let turno=0, detalle=0, cerrado=false, vista="cuadricula";
  nav.hidden=false;
  const boton=(padre,nombre,accion)=>{
    const b=el(padre,"button",nombre);
    b.onclick=accion;
    return b;
  };
  function ir(datos) {
    const hash=inicio+"?"+new URLSearchParams(datos);
    if(location.hash===hash) ruta();
    else location.hash=hash;
  }
  function campo(padre,k,label,tipo,valor) {
    const l=el(padre,"label",label);
    const input=el(l,typeof tipo==="string"?"input":"select","");
    input.name=k;
    if(input.tagName==="SELECT"){
      if(k!=="orden") input.add(new Option("Todos",""));
      const valores=tipo===true?{true:"Sí",false:"No"}:Array.isArray(tipo)?Object.fromEntries(tipo.map(x=>[x,x])):tipo;
      for(const [key,t] of Object.entries(valores)) input.add(new Option(t,key));
    } else {
      input.type=tipo;
      input.maxLength=500;
      if(tipo==="number"){input.min=1;input.max=2147483647;}
    }
    if(valor) input.value=valor;
    return input;
  }
  function buscar(params){
    const form=el(raiz,"form","");
    form.className="bloque";
    const fila=el(form,"div","");
    fila.className="ff5-buscar";
    campo(fila,"q","Buscar historias","search",params.q).placeholder="Título, autora, fandom…";
    campo(fila,"orden","Ordenar por",ordenes,params.orden);
    const enviar=el(fila,"button","Buscar");
    enviar.type="submit";
    const filtros=el(form,"details","");
    const activos=Object.keys(campos).filter(k=>params[k]).length;
    el(filtros,"summary",activos?"Filtros · "+activos:"Filtros avanzados");
    const grid=el(filtros,"div","");
    grid.className="campos";
    for(const [k,label] of Object.entries(campos))
      campo(grid,k,label,["min","max"].includes(k)?"number":opciones[k]||"text",params[k]);
    if(location.hash!==inicio) boton(form,"Limpiar todo",()=>location.hash=inicio);
    form.onsubmit=e=>{
      e.preventDefault();
      const f=Object.fromEntries([...new FormData(form)].filter(([,v])=>v.trim()));
      if(f.min && f.max && +f.min>+f.max){
        filtros.open=true;
        form.elements.max.setCustomValidity("El máximo debe ser igual o mayor que el mínimo.");
        form.reportValidity();
        return;
      }
      ir(f);
    };
    form.oninput=()=>form.elements.max.setCustomValidity("");
  }
  function paginas(padre,pagina,mas,cambiar){
    if(!pagina&&!mas)return;
    const fila=el(padre,"div","");
    fila.className="fila";
    if(pagina) boton(fila,"Anterior",()=>cambiar(pagina-1));
    el(fila,"span","Página "+(pagina+1));
    if(mas) boton(fila,"Siguiente",()=>cambiar(pagina+1));
  }
  function datos(h){return {...h.ficha,fandom:h.fandom,estado:h.estado_obra,etiquetas:h.etiquetas.join(", ")};}
  async function consultar(p){
    const {data,error}=await supabaseClient.rpc("fanfic_catalogo",{p});
    if(["PGRST301","PGRST303","42501"].includes(error?.code)) cerrarEditor();
    if(error||!data) throw Error();
    return data;
  }
  modal.addEventListener("close",()=>{if(!modal.open)detalle++;});
  async function abrir(clave,pagina=0){
    const n=++detalle, contenido=id("resumen");
    contenido.replaceChildren();
    el(contenido,"p","Cargando ficha…").role="status";
    if(!modal.open) modal.showModal();
    try{
      const r=await lector.ficha(clave,pagina);
      if(n!==detalle||cerrado||!modal.open)return;
      const h=r.obras[clave];
      if(!h){contenido.textContent="Esta historia ya no está disponible.";return;}
      fichas.ver(h.titulo,h.sinopsis,datos(h),h.portada_webp,h.autor);
      biblioteca?.ficha(contenido,clave);
      const social=el(contenido,"details","");
      social.className="ff7-ficha";
      el(social,"summary","Reseñas y seguimiento");
      social.ontoggle=()=>{if(social.open&&social.childElementCount===1)fanficSocial(social,clave);};
      const hilo=el(contenido,"details","");
      hilo.className="ff7-ficha ff7-comentarios";
      el(hilo,"summary","Comentarios de la historia");
      hilo.ontoggle=()=>{if(hilo.open&&hilo.childElementCount===1)fanficSocial(hilo,clave,null,true);};
      el(contenido,"h3","Capítulos publicados · "+h.cantidad);
      lector.indice(contenido,clave,r);
      paginas(contenido,pagina,h.cantidad>(pagina+1)*30,x=>abrir(clave,x));
      if(r.afines?.length){
        el(contenido,"h3","Historias relacionadas");
        for(const k of r.afines)boton(contenido,r.obras[k].titulo,()=>abrir(k));
      }
    }catch{
      if(n===detalle&&!cerrado)contenido.textContent="No se pudo cargar la ficha. Cerrá y volvé a intentarlo.";
    }
  }
  function tarjetas(padre,ids,obras){
    const grupo=el(padre,"div","");
    grupo.className="ff5-obras";
    for(const k of ids){
      const h=obras[k], a=el(grupo,"article","");
      fichas.ficha(a,h.titulo,h.sinopsis,datos(h),h.portada_webp,h.autor);
      const info=a.querySelector(".libro > div:last-child");
      el(info,"span",[h.ficha.parejas?.split(",")[0],h.ficha.generos].filter(Boolean).join(" · "));
      const fecha=new Date(h.actualizada).toLocaleDateString("es");
      el(a,"small",h.cantidad+(h.cantidad===1?" capítulo":" capítulos")+" · Actualizada el "+fecha);
      boton(a,"Ver ficha",()=>abrir(k)).setAttribute("aria-label","Ver ficha de "+h.titulo);
    }
  }
  async function ruta(){
    if(cerrado)return;
    if(estudio && !estudio.salir()) return;
    if(eventos && !eventos.salir()) return;
    const n=++turno;
    detalle++;
    modal.close();
    if(lector?.ruta(abrir))return;
    raiz.replaceChildren();
    const [rutaActual,query]=location.hash.split("?");
    const personal=rutaActual==="#biblioteca";
    const espacio=rutaActual==="#estudio";
    const agenda=rutaActual==="#eventos" && !!eventos;
    const catalogo=agenda||espacio||personal||rutaActual===inicio;
    id("editor").hidden=catalogo;
    id("piloto").hidden=catalogo;
    raiz.hidden=!catalogo;
    for(const a of nav.children)a.classList.toggle("activo",a.hash.split("?")[0]===(catalogo?rutaActual:"#historias"));
    if(agenda){
      raiz.setAttribute("aria-label","Eventos literarios");
      return eventos.mostrar(raiz,query,abrir);
    }
    if(!catalogo)return cargarEditor();
    raiz.setAttribute?.("aria-label",personal?"Mi biblioteca":"Catálogo");
    if(espacio){raiz.setAttribute("aria-label","Estudio de escritores");return estudio.mostrar(raiz,query);}
    if(personal)return biblioteca.mostrar(raiz,abrir);
    nav.firstElementChild.href=location.hash;
    const params=Object.fromEntries(new URLSearchParams(query));
    const pagina=Number(params.pagina)||0;
    const cab=el(raiz,"div","");
    cab.className="fila";
    el(cab,"h2",query?"Resultados":"Descubrí historias");
    const toggle=boton(cab,"",()=>{vista=vista==="lista"?"cuadricula":"lista";alternar();});
    function alternar(){
      raiz.classList.toggle("ff5-lista",vista==="lista");
      toggle.textContent=vista==="lista"?"Ver cuadrícula":"Ver lista";
    }
    alternar();
    buscar(params);
    const ficha=params.ficha;delete params.ficha;
    if(ficha&&/^[a-f0-9-]{36}$/.test(ficha))abrir(ficha);
    const msg=el(raiz,"p","Cargando historias…");
    msg.role="status";
    try{
      const r=await consultar({...params,modo:query?"lista":"inicio",pagina});
      if(n!==turno||cerrado)return;
      msg.textContent=Object.keys(r.obras).length?"":query?"Sin resultados. Probá otros filtros.":"Todavía no hay historias publicadas.";
      if(query){
        tarjetas(raiz,r.lista||[],r.obras);
        paginas(raiz,pagina,r.mas,x=>ir({...params,pagina:x}));
      }else{
        for(const [k,nombre] of Object.entries(secciones)){
          if(!r.inicio?.[k]?.length)continue;
          const fila=el(raiz,"div","");
          fila.className="fila";
          el(fila,"h2",nombre);
          boton(fila,"Ver todas",()=>ir(k==="nuevas"||k==="recientes"?{orden:k==="nuevas"?"publicada":"actualizada"}:{estado:k}));
          tarjetas(raiz,r.inicio[k],r.obras);
        }
        for(const [k,items] of Object.entries(r.explorar||{})){
          el(raiz,"h2","Explorar por "+campos[k].toLowerCase());
          const fila=el(raiz,"div","");
          fila.className="fila";
          for(const v of items)boton(fila,v,()=>ir({[k]:v}));
        }
      }
    }catch{
      if(n!==turno||cerrado)return;
      msg.textContent="No se pudo cargar el catálogo. Comprobá tu sesión y conexión.";
      boton(raiz,"Reintentar",ruta);
    }
  }
  window.addEventListener("hashchange",ruta);
  return {ruta,cerrar(){
    cerrado=true;turno++;detalle++;
    estudio?.salir(true);
    eventos?.salir(true);
    biblioteca?.cerrar();
    lector?.cerrar();
    window.removeEventListener("hashchange",ruta);
    raiz.replaceChildren();
    nav.hidden=raiz.hidden=true;
  }};
}
