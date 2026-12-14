function configurarFichas(id, nodo, form, aviso) {
  const obras = {en_curso:"En curso", completada:"Completada", pausada:"En pausa", abandonada:"Abandonada"};
  const estados = {borrador:"Borrador", pendiente:"Pendiente de aprobación", publicada:"Publicada", retirada:"Retirada"};
  const secciones = {
    "Información general": [
      ["idioma","Idioma",null,"Español"], ["formato","Formato",["One-shot","Serie","Relato corto","Novela"]],
      ["estado","Estado de la obra",obras], ["edad","Clasificación por edad",["ATP","13+","16+","18+"]]
    ],
    "Obra y personajes": [
      ["fandom","Fandom principal"], ["otros","Otros fandoms",null,"",true],
      ["personajes","Personajes"], ["parejas","Parejas o ships",null,"",true],
      ["canon","Fidelidad al canon",["Fiel","Divergente","Libre"]], ["relacion","Tipo de relación"],
      ["au","Universo alternativo (AU)",true], ["crossover","Crossover",true]
    ],
    "Clasificación": [
      ["generos","Géneros"], ["etiquetas","Etiquetas",null,"",true], ["avisos","Advertencias de contenido",null,"",true]
    ]
  };
  const campos = Object.values(secciones).flat();
  function opciones(select, valores) {
    if (Array.isArray(valores)) valores = Object.fromEntries(valores.map(x=>[x,x]));
    for (const [k,v] of Object.entries(valores)) select.add(new Option(v,k));
  }
  opciones(id("obra"),obras);
  opciones(id("publicacion"),estados);
  for (const [nombre,grupo] of Object.entries(secciones)) {
    nodo(id("secciones"),"h3",nombre);
    if (nombre !== "Información general") nodo(id("secciones"),"p","Separá los valores con comas.");
    const div = nodo(id("secciones"),"div","");
    div.className = "campos";
    for (const [k,label,tipo,inicial,opcional] of grupo) {
      const l = nodo(div,"label",label + (opcional ? " (opcional)" : ""));
      const el = nodo(l,tipo && tipo!==true ? "select" : "input","");
      el.name = k;
      if (tipo===true) { el.type="checkbox"; l.prepend(el); }
      else {
        el.required = !opcional;
        if (tipo) opciones(el,tipo);
        else {
          el.maxLength = k==="fandom" ? 200 : 500;
          el.defaultValue = inicial || "";
          el.pattern = ".*[^,\\s].*";
        }
      }
    }
  }
  const f = form.elements;
  f.crossover.onchange = () => { f.otros.required = f.crossover.checked; };
  let portada, cambio, pendiente, generacion=0;
  function cubierta(padre, imagen) {
    const el=nodo(padre,imagen?"img":"div",imagen?"":"♡");
    el.className="cubierta";
    if (imagen) { el.alt="Portada"; el.src="data:image/webp;base64,"+imagen; }
  }
  function mostrar(imagen) {
    portada=imagen;
    id("muestra").replaceChildren();
    cubierta(id("muestra"),imagen);
    id("quitar").disabled=!imagen;
  }
  function reset(h) {
    generacion++;
    pendiente=false;
    cambio=null;
    mostrar(h?.portada_webp);
    if (h) {
      const datos={...h.ficha,fandom:h.fandom,estado:h.estado_obra,
        etiquetas:h.etiquetas.filter(x=>x!=="Yuri/GL").join(", ")};
      for (const [k,,tipo] of campos) {
        if (tipo===true) f[k].checked=!!datos[k];
        else if (datos[k]!=null) f[k].value=datos[k];
      }
    }
    f.crossover.onchange();
  }
  id("quitar").onclick=()=>{
    generacion++; pendiente=false;
    cambio=""; mostrar(null); id("archivo").value="";
    form.dispatchEvent(new Event("input"));
  };
  // Chromium añade un perfil ICC. Conservar únicamente el fotograma VP8 del lienzo.
  function fotograma(base64) {
    const raw=atob(base64);
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    const view=new DataView(bytes.buffer);
    for (let i=12;i+8<=raw.length;) {
      const tam=view.getUint32(i+4,true);
      const fin=i+8+tam+(tam%2);
      if (raw.slice(i,i+4)==="VP8 " && fin<=raw.length) {
        const n=fin-i+4;
        return btoa("RIFF"+String.fromCharCode(n&255,(n>>8)&255,(n>>16)&255,0)+"WEBP"+raw.slice(i,fin));
      }
      i=fin;
    }
    throw Error("El navegador no pudo codificar la portada.");
  }
  id("archivo").onchange=async e=>{
    const file=e.target.files[0];
    if (!file) return;
    const actual=++generacion;
    pendiente=true;
    aviso.textContent="Optimizando portada…";
    let img;
    try {
      if (!["image/jpeg","image/webp","image/png"].includes(file.type) || file.size>5242880)
        throw Error("Elegí un JPG, PNG o WebP de hasta 5 MB.");
      const sig=new Uint8Array(await file.slice(0,12).arrayBuffer());
      const hex=Array.from(sig,x=>x.toString(16).padStart(2,"0")).join("");
      if (!/^(ffd8ff|89504e470d0a1a0a|52494646.{8}57454250)/.test(hex)) throw Error("Archivo inválido.");
      img=await createImageBitmap(file);
      if (actual!==generacion) return;
      if (img.width*img.height>24000000) throw Error("La imagen supera los 24 megapíxeles.");
      const canvas=document.createElement("canvas");
      canvas.width=480; canvas.height=720;
      const ctx=canvas.getContext("2d",{alpha:false});
      const escala=Math.max(480/img.width,720/img.height);
      const w=img.width*escala, h=img.height*escala;
      ctx.drawImage(img,(480-w)/2,(720-h)/2,w,h);
      for (const calidad of [.84,.68,.48,.3]) {
        const url=canvas.toDataURL("image/webp",calidad);
        if (url.startsWith("data:image/webp;base64,") && url.length<=240023) {
          cambio=fotograma(url.split(",")[1]); mostrar(cambio); aviso.textContent="Portada lista para guardar."; return;
        }
      }
      throw Error("No se pudo optimizar la portada.");
    } catch(err) {
      if (actual===generacion) aviso.textContent=err.name==="Error"?err.message:"La imagen no es válida.";
    } finally {
      img?.close();
      if (actual===generacion) { pendiente=false; e.target.value=""; }
    }
  };
  function recoger() {
    if (pendiente) { aviso.textContent="Esperá a que termine la carga."; return; }
    const datos={derivada:f.derivada.checked};
    for (const [k,,tipo] of campos) datos[k]=tipo===true?f[k].checked:f[k].value.trim();
    return {p_datos:datos,p_portada:cambio};
  }
  function ficha(padre,titulo,texto,datos,imagen,estado) {
    const bloque=nodo(padre,"div","");
    bloque.className="libro";
    cubierta(bloque,imagen);
    const info=nodo(bloque,"div","");
    nodo(info,"span",estado).className="sello";
    nodo(info,"h3",titulo || "Sin título");
    nodo(info,"strong",[datos.fandom,datos.edad].filter(Boolean).join(" · "));
    nodo(info,"p",[obras[datos.estado],datos.formato].filter(Boolean).join(" · "));
    const sinopsis=nodo(padre,"p",texto);
    if (padre!==id("resumen")) sinopsis.className="extracto";
  }
  function ver(titulo,texto,datos,imagen,estado) {
    const destino=id("resumen");
    destino.replaceChildren();
    ficha(destino,titulo,texto,datos,imagen,estado);
    for (const [k,label] of campos) {
      if (datos[k] && !["fandom","edad","estado","formato"].includes(k))
        nodo(destino,"p",label+" · "+(datos[k]===true?"Sí":datos[k]));
    }
    // En fichas largas, abrir al principio sin desplazar la vista al botón Cerrar.
    const tituloVista = destino.querySelector("h3");
    tituloVista.tabIndex = -1;
    tituloVista.autofocus = true;
    id("vista").showModal();
    id("vista").scrollTop = 0;
  }
  id("prever").onclick=()=>{
    const actual=recoger();
    if (actual) ver(f.titulo.value,f.texto.value,actual.p_datos,portada,"Vista previa");
  };
  function tarjeta(grupo,h) {
    const datos={...h.ficha,estado:h.estado_obra,fandom:h.fandom,etiquetas:h.etiquetas.join(", ")};
    const args=[h.titulo,h.sinopsis,datos,h.portada_webp,estados[h.visibilidad]];
    ficha(grupo,...args);
    nodo(grupo,"button","Ver ficha").onclick=()=>ver(...args);
  }
  function filtrar(filas,usuario) {
    const contiene=(s,k)=>s.toLowerCase().includes(id(k).value.trim().toLowerCase());
    const orden=id("orden").value;
    return filas.filter(h=>(id("alcance").value==="todas" || h.autor_id===usuario)
      && contiene(h.titulo,"buscar") && contiene([h.fandom,h.ficha?.otros].join(", "),"fandomFiltro")
      && contiene(h.ficha?.generos||"","generoFiltro")
      && (!id("obra").value || h.estado_obra===id("obra").value)
      && (!id("publicacion").value || h.visibilidad===id("publicacion").value))
      .sort((a,b)=>orden==="titulo"?a.titulo.localeCompare(b.titulo,"es"):Date.parse(b[orden])-Date.parse(a[orden]));
  }
  return {reset,recoger,tarjeta,filtrar};
}

(function () {
  const menu=document.getElementById("drawer"), fondo=document.getElementById("drawer-fondo");
  const abrir=document.getElementById("boton-menu"), cerrar=document.getElementById("cerrar-menu");
  function cambiar(activo) {
    menu.inert=fondo.hidden=!activo;
    menu.classList.toggle("abierto",activo);
    menu.setAttribute("aria-hidden",String(!activo));
    abrir.setAttribute("aria-expanded",String(activo));
    (activo?cerrar:abrir).focus();
  }
  abrir.onclick=()=>cambiar(true);
  cerrar.onclick=fondo.onclick=()=>cambiar(false);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!menu.inert)cambiar(false);});
  const nav=menu.querySelector("nav");
  new MutationObserver(()=>{
    const bib=nav.querySelector("[data-biblioteca]"), ff=nav.querySelector("[data-fanfiction]");
    if (bib && ff && bib.nextElementSibling!==ff) bib.after(ff);
  }).observe(nav,{childList:true});
})();
