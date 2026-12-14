// Quill 2.0.3 (BSD). Solo se almacenan operaciones Delta, nunca HTML.
function crearTaller(id,nodo,usuario,recargar,cerrarSesion) {
  const panel=id("taller"), estado=id("estadoCap"), modal=id("modalCap"), contenido=id("contenidoModal");
  const campos=["tipo","volumen","parte","inicio","fin"];
  const Delta=Quill.import("delta");
  class Escena extends Quill.import("blots/block/embed") {
    static blotName="escena";
    static tagName="hr";
    static value(){return true;}
  }
  Quill.register(Escena);
  const formatos=["bold","italic","underline","strike","header","align","list","blockquote","link","image","escena"];
  const opciones={formats:formatos,modules:{toolbar:false,history:{userOnly:true,maxStack:60},uploader:{handler(){}}}};
  const q=new Quill(id("papel"),{...opciones,placeholder:"Empezá a escribir tu capítulo…"});
  q.root.setAttribute("aria-label","Contenido del capítulo");
  q.root.setAttribute("role","textbox");
  q.root.setAttribute("aria-multiline","true");
  const aviso=texto=>{estado.textContent=texto;};
  const boton=(padre,label,fn)=>{
    const b=nodo(padre,"button",label);
    b.onclick=fn;
    return b;
  };
  const red=e=>/fetch|network/i.test(e.message)?"Sin conexión. Reintentá al volver la red.":e.message;
  function error(e){
    if(["42501","PGRST301","PGRST303"].includes(e.code) || /Acceso denegado|JWT expired/i.test(e.message)) cerrarSesion();
    else aviso(red(e));
  }
  function enlaceSeguro(s){
    try{return typeof s==="string" && /^https?:\/\//i.test(s) && !!new URL(s).hostname && s.length<=2048;}
    catch{return false;}
  }
  // También filtrar los documentos de lectura y las copias recuperadas.
  function operaciones(d,texto=""){
    if(!d) return [{insert:texto+"\n"}];
    return d.ops.map(({insert,attributes:a={}})=>{
      if(typeof insert!=="string"){
        if(insert?.escena===true)return {insert:{escena:true}};
        if(typeof insert?.image==="string" && /^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(insert.image) && typeof a.alt==="string")
          return {insert:{image:insert.image},attributes:{alt:a.alt}};
        return {insert:"[Imagen inválida]"};
      }
      const attributes={};
      for(const k of ["bold","italic","strike","underline","blockquote"]) if(a[k]===true) attributes[k]=true;
      if([2,3].includes(a.header)) attributes.header=a.header;
      if(["right","center","justify"].includes(a.align)) attributes.align=a.align;
      if(["ordered","bullet"].includes(a.list)) attributes.list=a.list;
      if(enlaceSeguro(a.link)) attributes.link=a.link;
      return {insert,attributes};
    });
  }
  function leer(padre,{documento:d,contenido:texto}){
    const zona=nodo(padre,"div","");
    zona.className="lecturaCap";
    if(d) nodo(zona,"small",[d.volumen,d.parte,d.tipo].filter(Boolean).join(" · "));
    if(d?.inicio)nodo(zona,"div",d.inicio).className="notaCap";
    if(d){
      const vista=new Quill(nodo(zona,"div",""),{...opciones,readOnly:true});
      vista.setContents(operaciones(d),"silent");
    }else nodo(zona,"div",texto).style.whiteSpace="pre-wrap";
    if(d?.fin)nodo(zona,"div",d.fin).className="notaCap";
  }
  function ventana(titulo){
    id("nombreModal").textContent=titulo;
    contenido.replaceChildren();
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  id("cerrarCap").onclick=()=>modal.close();
  modal.onclose=()=>contenido.replaceChildren();
  const documento=()=>({...Object.fromEntries(campos.map(k=>[k,id(k+"Cap").value])),ops:q.getContents().ops});
  const muestra=()=>({titulo:id("tituloCap").value.trim(),documento:documento()});
  function cargar(datos){
    id("tituloCap").value=datos.titulo||"";
    for(const k of campos)id(k+"Cap").value=datos.documento?.[k] || (k==="tipo"?"Capítulo":"");
    q.setContents(operaciones(datos.documento,datos.contenido),"silent");
    q.history.clear();
    contar();
  }
  function contar(){
    const texto=q.getText().slice(0,-1);
    const n=texto.match(/\S+/gu)?.length||0;
    id("conteoCap").textContent=n+" palabras · "+texto.length.toLocaleString("es")+" caracteres · "+Math.ceil(n/220)+" min";
  }
  id("previaCap").onclick=()=>{ventana(id("tituloCap").value||"Vista previa");leer(contenido,muestra());};

  let actual=null, clave=null;
  const codificar=s=>new TextEncoder().encode(s);
  const base64=b=>{
    let s="";
    for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));
    return btoa(s);
  };
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  async function obtenerClave(){
    if(clave)return clave;
    const {data,error:e}=await supabaseClient.rpc("fanfic_clave");
    if(e)throw e;
    const hash=await crypto.subtle.digest("SHA-256",codificar(data));
    return crypto.subtle.importKey("raw",hash,"AES-GCM",false,["encrypt","decrypt"]);
  }
  const prefijo=x=>"yw:cap:"+usuario+":"+x.historia+":"+(x.cap||"nuevo")+":";
  function borrarCopia(x){
    try{localStorage.removeItem(x.local);}catch{}
  }
  async function copia(x){
    if(x!==actual || !x.sucio || !clave)return;
    const n=x.cambio,local=x.local;
    try{
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const raw=codificar(JSON.stringify({...muestra(),version:x.version,fecha:Date.now()}));
      const cifrado=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:codificar(local)},clave,raw);
      if(actual!==x || x.local!==local || !x.sucio || x.cambio!==n)return;
      localStorage.setItem(local,JSON.stringify([base64(iv),base64(new Uint8Array(cifrado))]));
    }catch{aviso("No se pudo crear la copia local. Guardá manualmente.");}
  }
  async function recuperar(x){
    const archivos=Object.keys(localStorage).filter(k=>k.startsWith(prefijo(x)));
    for(const key of archivos){
      try{
        const [iv,cuerpo]=JSON.parse(localStorage.getItem(key));
        const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(iv),additionalData:codificar(key)},clave,bytes(cuerpo));
        const d=JSON.parse(new TextDecoder().decode(raw));
        if(actual!==x || x.sucio)return;
        if(Date.now()-d.fecha>7*86400000){localStorage.removeItem(key);continue;}
        if(confirm("¿Recuperar la copia local de "+new Date(d.fecha).toLocaleString()+"?"+(d.version!==x.version?" Hay una versión distinta en el servidor. Se abrirá sin sobrescribirla.":""))){
          cargar(d);
          x.conflicto=d.version!==x.version;
          x.origen=key;
          cambio();
          return;
        }
      }catch{aviso("No se pudo recuperar una copia local.");}
    }
  }
  function cambio(){
    const x=actual;
    if(!x)return;
    x.sucio=true;x.cambio++;
    aviso(x.conflicto?"Versión distinta. Copiá tus cambios antes de volver.":"Cambios pendientes"+(x.fecha?" · Último guardado "+x.fecha:""));
    clearTimeout(x.cache);clearTimeout(x.nube);
    x.cache=setTimeout(()=>{contar();copia(x);},350);
    x.nube=setTimeout(()=>guardar(false),6000);
  }
  q.on("text-change",cambio);
  for(const k of ["titulo","yuri",...campos])id(k+"Cap").oninput=cambio;
  window.addEventListener("beforeunload",e=>{if(actual?.sucio){e.preventDefault();e.returnValue="";}});
  document.addEventListener("visibilitychange",()=>{if(document.hidden && actual)copia(actual);});
  window.addEventListener("online",()=>{if(actual?.sucio)guardar(false);});
  async function guardar(manual,revision=null){
    const x=actual;
    if(!x || x.ocupado || x.conflicto)return;
    if(!x.sucio && !revision && x.cap){if(manual)volver();return;}
    if(!id("yuriCap").checked || !id("tituloCap").value.trim()){
      aviso("Completá el título y confirmá Yuri/GL para guardar en la nube.");return;
    }
    const n=x.cambio, datos=muestra();
    if(JSON.stringify(datos.documento).length>1200000 || q.getLength()>250005){
      aviso("Capítulo demasiado largo. Reducí el texto o las imágenes.");return;
    }
    clearTimeout(x.nube);
    x.ocupado=true;
    id("guardarCap").disabled=true;
    aviso("Guardando…");
    try{
      const {data,error:e}=await supabaseClient.rpc("fanfic_capitulo",{
        p_accion:revision?"restaurar":x.cap?"guardar":"agregar",
        p_historia:x.historia,p_version:x.version,p_capitulo:x.cap,
        p_titulo:datos.titulo,p_yuri:true,p_documento:revision?null:datos.documento,p_revision:revision
      });
      if(actual!==x)return;
      if(e)throw e;
      borrarCopia(x);
      if(x.origen){localStorage.removeItem(x.origen);x.origen=null;}
      x.cap=data.id;x.version=data.version;x.local=prefijo(x)+x.tab;
      x.fecha=new Date().toLocaleString();
      id("historialCap").disabled=false;
      x.sucio=x.cambio!==n;
      if(x.sucio){cambio();return;}
      aviso("Guardado · "+x.fecha);
      if(manual){cerrar();await recargar();}
    }catch(e){
      if(actual!==x)return;
      if(/desactualizada|no elegible|no editable/i.test(e.message))x.conflicto=true;
      await copia(x);
      error(e);
    }finally{
      x.ocupado=false;
      if(actual===x)id("guardarCap").disabled=false;
    }
  }
  id("guardarCap").onclick=()=>guardar(true);
  function cerrar(){
    if(actual){clearTimeout(actual.cache);clearTimeout(actual.nube);}
    actual=null;
    modal.close();contenido.replaceChildren();
    if(document.fullscreenElement===panel)document.exitFullscreen().catch(()=>{});
    panel.classList.remove("enfoque");
    foco.textContent="Enfoque";foco.setAttribute("aria-pressed","false");
    rango={index:0,length:0};
    panel.hidden=true;
    cargar({});
    id("consultaCap").value=id("cambioCap").value="";
    id("yuriCap").checked=false;
    id("buscarCap").hidden=true;
    id("organizarCap").open=false;
  }
  function volver(){
    if(!actual || actual.ocupado)return;
    if(actual.sucio && !confirm("¿Descartar los cambios sin guardar?"))return;
    borrarCopia(actual);
    if(actual.origen)localStorage.removeItem(actual.origen);
    cerrar();recargar();
  }
  id("volverCap").onclick=volver;
  async function abrir(h,c){
    if(actual)return;
    const x=actual={historia:h.id,cap:c?.id||null,version:h.version,tab:crypto.randomUUID(),cambio:0};
    x.local=prefijo(x)+x.tab;
    id("editor").hidden=id("piloto").hidden=true;
    panel.hidden=false;
    id("obraCap").textContent=h.titulo+" · "+(c?"N.º "+c.orden:"Nuevo capítulo");
    id("guardarCap").disabled=false;
    id("historialCap").disabled=!c;
    cargar(c||{});
    x.fecha=c?.updated_at?new Date(c.updated_at).toLocaleString():"";
    aviso(x.fecha?"Guardado · "+x.fecha:"Nuevo borrador");
    window.scrollTo({top:0,behavior:"instant"});
    try{
      const key=await obtenerClave();
      if(actual!==x)return;
      clave=key;
      await recuperar(x);
      if(x.sucio)copia(x);
    }catch(e){if(actual===x)error(e);}
  }
  id("historialCap").onclick=async()=>{
    const x=actual;
    ventana("Historial de versiones");
    contenido.textContent="Buscando versiones…";
    const {data,error:e}=await supabaseClient.from("fanfic_versiones").select("id,fecha,titulo")
      .eq("capitulo",x.cap).order("fecha",{ascending:false}).limit(8);
    if(actual!==x || !modal.open)return;
    contenido.replaceChildren();
    if(e){modal.close();error(e);return;}
    if(!data.length)contenido.textContent="Todavía no hay versiones anteriores.";
    for(const r of data){
      const fila=nodo(contenido,"div","");fila.className="fila";
      nodo(fila,"strong",new Date(r.fecha).toLocaleString()+" · "+r.titulo);
      boton(fila,"Comparar",async()=>{
        const {data:v,error:err}=await supabaseClient.from("fanfic_versiones")
          .select("titulo,contenido,documento").eq("id",r.id).single();
        if(actual!==x || !modal.open)return;
        if(err){modal.close();error(err);return;}
        ventana("Comparación");
        const div=nodo(contenido,"div","");div.className="comparar";
        for(const [label,d] of [["Anterior",v],["Actual",muestra()]]){
          const col=nodo(div,"div","");
          nodo(col,"h3",label+" · "+d.titulo);leer(col,d);
        }
        boton(contenido,"Restaurar versión",()=>{
          if(x.sucio || x.ocupado){alert("Guardá los cambios actuales antes de restaurar.");return;}
          if(confirm("¿Restaurar esta versión y confirmar su contenido Yuri/GL?")){
            id("yuriCap").checked=true;
            modal.close();guardar(true,r.id);
          }
        });
      });
    }
  };
  const barra=id("barraCap");
  let rango={index:0,length:0};
  const marcas=[];
  function actualizar(){
    const fmt=q.getFormat(rango.index,rango.length);
    for(const [b,k,v] of marcas)b.setAttribute("aria-pressed",String(fmt[k]===v));
  }
  q.on("selection-change",r=>{if(r){rango=r;actualizar();}});
  function herramienta(label,sigla,fn){
    const b=boton(barra,sigla,fn);
    b.title=label;b.setAttribute("aria-label",label);
    b.onmousedown=e=>e.preventDefault();
    return b;
  }
  function seleccionar(){q.setSelection(rango.index,rango.length,"silent");}
  function formato(k,v){
    seleccionar();
    q.format(k,q.getFormat()[k]===v?false:v,"user");actualizar();
  }
  for(const [label,sigla,k,v=true] of [
    ["Negrita","N","bold"],["Cursiva","C","italic"],["Subrayado","S","underline"],["Tachado","T","strike"],
    ["Título","H2","header",2],["Subtítulo","H3","header",3],["Cita","❞","blockquote"],
    ["Viñetas","• ≡","list","bullet"],["Lista numerada","1 ≡","list","ordered"]
  ]){
    const b=herramienta(label,sigla,()=>formato(k,v));
    if(k==="italic")b.style.fontStyle="italic";
    if(k==="underline" || k==="strike")b.style.textDecoration=k==="strike"?"line-through":"underline";
    marcas.push([b,k,v]);
  }
  function selector(nombre,lista,fn){
    const s=nodo(barra,"select","");
    s.setAttribute("aria-label",nombre);
    for(const [valor,label] of lista)s.add(new Option(label,valor));
    s.onchange=()=>fn(s.value);
    return s;
  }
  const alinear=selector("Alineación",[["","Izquierda"],["center","Centro"],["right","Derecha"],["justify","Justificar"]],v=>{
    seleccionar();q.format("align",v||false,"user");
  });
  q.on("selection-change",r=>{if(r)alinear.value=q.getFormat().align||"";});
  function sustituir(r,ops){
    q.history.cutoff();
    q.updateContents(new Delta().retain(r.index).delete(r.length).concat(new Delta(ops)),"user");
    q.history.cutoff();
    q.setSelection(r.index+new Delta(ops).length(),0);
  }
  herramienta("Separador de escena","✦",()=>sustituir(rango,[{insert:{escena:true}}]));
  function link(){
    const url=prompt("Enlace HTTPS o HTTP. Dejalo vacío para quitarlo.",q.getFormat(rango).link||"https://");
    if(url===null)return;
    if(url && !enlaceSeguro(url))return aviso("Solo se permiten enlaces HTTP o HTTPS válidos.");
    if(!rango.length && url)sustituir(rango,[{insert:url,attributes:{link:url}}]);
    else {seleccionar();q.format("link",url||false,"user");}
  }
  herramienta("Enlace","Enlace",link);
  herramienta("Deshacer","↶",()=>q.history.undo());
  herramienta("Rehacer","↷",()=>q.history.redo());
  function buscar(){
    id("buscarCap").hidden=!id("buscarCap").hidden;
    if(!id("buscarCap").hidden)id("consultaCap").focus();
  }
  herramienta("Buscar y reemplazar","Buscar",buscar);
  function buscarTexto(modo){
    const term=id("consultaCap").value, por=id("cambioCap").value;
    if(!term)return;
    const raw=q.getContents().ops.map(o=>typeof o.insert==="string"?o.insert:"\uFFFC").join("").slice(0,-1);
    if(modo==="todos"){
      const delta=new Delta();let pos=0,n=0;
      for(let i=raw.indexOf(term);i>=0;i=raw.indexOf(term,pos)){
        if(++n>10000 || raw.length+n*(por.length-term.length)>250000)return aviso("Demasiados reemplazos.");
        delta.retain(i-pos).delete(term.length).insert(por);
        pos=i+term.length;
      }
      if(n)q.updateContents(delta,"user");else aviso("No se encontraron coincidencias.");
      return;
    }
    if(modo==="uno" && raw.slice(rango.index,rango.index+rango.length)===term){
      sustituir(rango,por?[{insert:por}]:[]);return;
    }
    let i=raw.indexOf(term,rango.index+rango.length);
    if(i<0)i=raw.indexOf(term);
    if(i<0)return aviso("No se encontraron coincidencias.");
    q.setSelection(i,term.length);
  }
  id("siguienteCap").onclick=()=>buscarTexto("buscar");
  id("reemplazarCap").onclick=()=>buscarTexto("uno");
  id("todosCap").onclick=()=>buscarTexto("todos");
  function imagen(r,url,alt=""){
    ventana("Imagen del capítulo");
    const img=nodo(contenido,"img","");img.src=url;img.alt=alt;img.style.maxHeight="35dvh";
    const entrada=nodo(nodo(contenido,"label","Texto alternativo"),"input","");
    entrada.value=alt;entrada.maxLength=200;
    boton(contenido,alt?"Actualizar imagen":"Insertar imagen",()=>{
      if(!entrada.value.trim()){entrada.focus();return;}
      modal.close();sustituir(r,[{insert:{image:url},attributes:{alt:entrada.value.trim()}}]);
    });
    if(alt){
      boton(contenido,"Reemplazar imagen",()=>{modal.close();archivoImagen(r,alt);});
      boton(contenido,"Eliminar imagen",()=>{modal.close();sustituir(r,[]);});
    }
  }
  function archivoImagen(r,alt){
    const input=id("imagenCap"), x=actual;
    input.onchange=async()=>{
      const file=input.files[0];input.value="";
      if(!file)return;
      try{
        const url=await imagenCapitulo(file);
        if(actual===x)imagen(r,url,alt);
      }catch{aviso("Imagen inválida. Usá JPG, PNG o WebP de hasta 5 MB y 24 MP.");}
    };
    input.click();
  }
  herramienta("Insertar imagen","Imagen",()=>{
    if(q.root.querySelectorAll("img").length>=4)return aviso("Máximo cuatro imágenes.");
    archivoImagen(rango,"");
  });
  q.root.addEventListener("click",e=>{
    if(e.target.tagName==="IMG")imagen({index:q.getIndex(Quill.find(e.target)),length:1},e.target.src,e.target.alt);
  });
  herramienta("Importar TXT o DOCX","Importar",()=>id("archivoCap").click());
  id("archivoCap").onchange=async e=>{
    const file=e.target.files[0],x=actual;e.target.value="";
    if(!file)return;
    try{
      const ops=await importarCapitulo(file);
      if(actual!==x)return;
      ventana("Importar · "+file.name);
      boton(contenido,"Reemplazar contenido",()=>{
        if(!confirm("¿Reemplazar el texto actual por el documento?"))return;
        modal.close();q.history.cutoff();q.setContents(ops,"user");q.history.cutoff();
      });
      leer(contenido,{documento:{ops}});
    }catch{aviso("No se pudo importar. Revisá el formato TXT UTF-8 o DOCX y el tamaño (5 MB).");}
  };
  selector("Tamaño del texto",[18,20,22,24,16].map(n=>[n,n+" px"]),n=>panel.style.setProperty("--letra",n+"px"));
  const foco=herramienta("Sin distracciones","Enfoque",()=>{
    const activo=panel.classList.toggle("enfoque");
    foco.setAttribute("aria-pressed",String(activo));
    foco.textContent=activo?"Salir del enfoque":"Enfoque";
  });
  if(document.fullscreenEnabled)herramienta("Pantalla completa","⛶",async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await panel.requestFullscreen();}
    catch{aviso("Pantalla completa no disponible.");}
  });
  panel.addEventListener("keydown",e=>{
    if(!(e.ctrlKey||e.metaKey))return;
    if(modal.open)return;
    const fn={s:()=>guardar(true),f:buscar,k:link}[e.key.toLowerCase()];
    if(fn){e.preventDefault();e.stopImmediatePropagation();fn();}
  },true);
  // El portapapeles y el arrastre nunca insertan HTML, URLs remotas ni archivos.
  q.root.addEventListener("paste",e=>{
    e.preventDefault();e.stopImmediatePropagation();
    const s=e.clipboardData.getData("text/plain");
    if(s && s.length+q.getLength()-rango.length<=250001)sustituir(rango,[{insert:s}]);
    else aviso("Pegá texto plano o usá Importar.");
  },true);
  q.root.addEventListener("drop",e=>{e.preventDefault();e.stopImmediatePropagation();},true);
  return {abrir,leer,cerrar};
}
