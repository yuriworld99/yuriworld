// La versión es global por cuenta. Nunca reenviar una intención antigua con una versión nueva.
function iniciarBiblioteca(el,usuario,cerrarSesion){
  const estados={pendiente:"Pendiente",en_curso:"En curso",completada:"Completada",pausada:"Pausada",abandonada:"Abandonada"};
  const vistas={biblioteca:"Guardadas",continuar:"Continuar leyendo",favoritas:"Favoritas",tarde:"Leer más tarde",
    pendientes:"Capítulos pendientes",seguidas:"Seguidas",colecciones:"Colecciones",historial:"Historial",privacidad:"Privacidad"};
  const local="yw.ff6."+usuario+".",pend="yw.ff8."+usuario+".";
  const B="fanfic_biblioteca_gestionar",P="fanfic_progreso_gestionar",K="fanfic_coleccion_gestionar";
  let fin=false,lector,refrescar;
  const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const leer=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
  function keys(pref){try{return Object.keys(localStorage).filter(k=>k.startsWith(pref))}catch{return []}}
  function borrar(k){try{localStorage.removeItem(k);return true}catch{return false}}
  async function rpc(nombre,args){
    if(fin)throw Error();
    const {data,error}=await supabaseClient.rpc(nombre,args);
    if(fin)throw Error();
    if(error){
      if(["42501","PGRST301","PGRST303"].includes(error.code))cerrarSesion();
      throw error;
    }
    return data;
  }
  // La salida del lector puede enviar una última marca antes de abrir el panel.
  const envios=new Set();
  function progreso(args){
    const envio=rpc(P,args);
    envios.add(envio);
    const quitar=()=>envios.delete(envio);
    envio.then(quitar,quitar);
    return envio;
  }
  const consulta=args=>rpc("fanfic_biblioteca_consultar",args);
  const caja=(p,clase="fila")=>{const n=el(p,"div","");n.className=clase;return n};
  function boton(p,t,fn){
    const b=el(p,"button",t);
    b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){
      if(!fin&&b.isConnected)alert(mensaje(e));
    }finally{b.disabled=false}};
    return b;
  }
  function mensaje(e){
    if(e.code==="23505")return "Ya existe una colección con ese nombre.";
    if(e.message?.includes("Máximo"))return e.message;
    if(e.code==="22023")return "Revisá los datos o la revisión del capítulo.";
    return "No se pudo confirmar el cambio. Revisá tu conexión y volvé a consultar.";
  }
  function campo(p,t,valor="",opciones,max=100){
    const n=el(el(p,"label",t),opciones?"select":"input","");
    if(opciones)for(const [k,v] of Object.entries(opciones))el(n,"option",v).value=k;
    else n.maxLength=max;
    n.setAttribute("aria-label",t);
    n.value=valor??"";return n;
  }
  function enlace(p,t,ruta){
    const a=el(p,"a",t);a.href=ruta;a.className="bib-btn";return a;
  }
  const detalle=(p,t)=>{const d=el(p,"details","");el(d,"summary",t);return d};
  const conflicto=e=>e.message?.includes("desactualizada");
  function limpiar(h,c,soloHistorial=false){
    if(soloHistorial)return true;
    lector?.limpiar(h,c);
    try{
      const claves=Object.keys(localStorage);
      for(const key of claves){
        if(key.startsWith(pend)&&(!h||key.startsWith(pend+h+".")&&(!c||key.endsWith(c))))localStorage.removeItem(key);
      }
      for(const key of claves){
        if(!key.startsWith(local))continue;
        const historia=key.slice(local.length);
        if(!uuid.test(historia)||(h&&h!==historia))continue;
        if(!c)localStorage.removeItem(key);
        else{
          const datos=JSON.parse(localStorage.getItem(key))||{};
          delete datos[c];if(datos.ultimo===c)delete datos.ultimo;
          localStorage.setItem(key,JSON.stringify(datos));
        }
      }
      return true;
    }catch{return false}
  }
  // Cada panel conserva su propia instantánea. Las escrituras no comparten una versión mutable.
  function panel(raiz,abrir,historia){
    let filtro={p_vista:historia?"ficha":"biblioteca",p_pagina:0,p_historia:historia||null};
    let serial=0,datos,anterior,seleccion;
    const zona=caja(raiz,"ff8");
    const aviso=el(zona,"div","");aviso.role="status";
    const cuerpo=caja(zona,"ff8");
    function ir(v,extra={}){
      anterior=null;seleccion=null;
      filtro={p_vista:v,p_pagina:0,...extra};return cargar();
    }
    async function cargar(nota="",version){
      const turno=++serial;
      aviso.textContent="Cargando biblioteca…";cuerpo.inert=true;
      try{
        while(envios.size){
          await Promise.allSettled([...envios]);
          if(fin||turno!==serial||!zona.isConnected)return;
        }
        const r=await consulta({...filtro,p_vista:filtro.p_vista==="privacidad"?"colecciones":filtro.p_vista,p_version:version??null});
        if(turno!==serial||!zona.isConnected)return;
        datos=r;aviso.textContent=nota;cuerpo.replaceChildren();dibujar();
      }catch(e){
        if(turno!==serial||fin)return;
        cuerpo.replaceChildren();aviso.textContent=conflicto(e)?"La biblioteca cambió. Volvé a la primera página.":"No se pudo cargar la biblioteca.";
        boton(cuerpo,"Reintentar",()=>{filtro.p_pagina=0;return cargar()});
      }finally{if(turno===serial)cuerpo.inert=false}
    }
    async function cambiar(tipo,args,despues){
      const version=datos.version;
      cuerpo.inert=true;aviso.textContent="Guardando…";
      try{
        await rpc(tipo,{p_version:version,...args});
        const localOK=despues?.()!==false;
        if(historia)refrescar?.();
        await cargar(localOK?"Cambio guardado.":"Cambio guardado en la cuenta. No se pudo completar la limpieza local.");
      }catch(e){
        if(conflicto(e)){
          seleccion=null;
          await cargar("Otra sesión cambió la biblioteca. Revisá los datos nuevos antes de repetir tu decisión.");
        }else aviso.textContent=mensaje(e);
      }finally{cuerpo.inert=false}
    }
    function pares(p,id,accion,h){
      const activo=seleccion===id;
      boton(p,activo?"Cancelar intercambio":seleccion?"Intercambiar aquí":"Mover",()=>{
        if(seleccion&&!activo){
          const args=h?{p_id:h,p_historia:id}:{p_id:id};
          return cambiar(K,{p_accion:accion,...args,p_otro:seleccion},()=>seleccion=null);
        }
        seleccion=activo?null:id;cuerpo.replaceChildren();dibujar();
      });
    }
    function coleccion(p,x){
      const ed=detalle(p,x?"Editar colección":"Crear colección");
      const nombre=campo(ed,"Nombre",x?.nombre,null,60),desc=campo(ed,"Descripción",x?.descripcion,null,300);
      boton(ed,x?"Guardar colección":"Crear",()=>{
        if(!nombre.value.trim())return nombre.focus();
        return cambiar(K,{p_accion:x?"editar":"crear",p_id:x?.id??null,p_nombre:nombre.value.trim(),p_descripcion:desc.value});
      });
      if(!x)return;
      const fila=caja(p);
      boton(fila,"Abrir colección",()=>ir("biblioteca",{p_coleccion:x.id,p_orden:"manual"}));
      pares(fila,x.id,"intercambiar");
      boton(fila,"Eliminar colección",()=>confirm("¿Eliminar la colección? Las historias seguirán guardadas.")&&cambiar(K,{p_accion:"eliminar",p_id:x.id}));
    }
    function asignar(d,h){
      const lista=caja(d);
      async function pagina(n){
        lista.textContent="Cargando…";
        try{
          const r=await consulta({p_vista:"colecciones",p_pagina:n,p_version:datos.version});
          lista.replaceChildren();
          if(!r.items.length)el(lista,"small","Creá una colección desde Mi biblioteca.");
          for(const x of r.items)boton(lista,x.nombre,()=>cambiar(K,{p_accion:"agregar",p_id:x.id,p_historia:h}));
          if(n)boton(lista,"Anteriores",()=>pagina(n-1));
          if(r.items.length===20)boton(lista,"Más colecciones",()=>pagina(n+1));
        }catch{lista.replaceChildren();boton(lista,"Actualizar biblioteca",()=>cargar())}
      }
      d.ontoggle=()=>{if(d.open)pagina(0)};
    }
    function tarjeta(p,x){
      const h=x.id,guardada=!!x.estado;
      if(!historia)el(p,"h3",x.titulo);
      const resumen=caja(p);
      el(resumen,"span",x.porcentaje+" %").className="ff8-num";
      el(resumen,"small",x.pendientes?x.pendientes+" de "+x.total+" pendientes":"Al día");
      const bar=el(p,"progress","");bar.max=100;bar.value=x.porcentaje;bar.setAttribute("aria-label","Progreso de "+x.titulo);
      if(x.seguida)el(p,"small","Siguiendo la historia");
      const enlaces=caja(p);
      if(x.ultimo)enlace(enlaces,"Continuar leyendo","#leer/"+h+"/"+x.ultimo);
      if(x.siguiente&&x.siguiente!==x.ultimo)enlace(enlaces,"Leer pendiente","#leer/"+h+"/"+x.siguiente);
      if(!historia)boton(enlaces,"Ver ficha",()=>abrir(h));
      const acciones=caja(p);
      const guardar=extra=>cambiar(B,{p_accion:"guardar",p_historia:h,...extra});
      if(!guardada)boton(acciones,"Guardar historia",()=>guardar({}));
      boton(acciones,x.favorita?"★ Favorita":"☆ Favorita",()=>guardar({p_favorita:!x.favorita})).setAttribute("aria-pressed",!!x.favorita);
      boton(acciones,"Leer más tarde",()=>guardar({p_tarde:!x.leer_mas_tarde})).setAttribute("aria-pressed",!!x.leer_mas_tarde);
      if(guardada){
        const estado=campo(p,"Mi lectura",x.estado,estados);
        estado.onchange=()=>guardar({p_estado:estado.value});
        const col=filtro.p_coleccion;
        if(col){
          const fila=caja(p);
          pares(fila,h,"ordenar",col);
          boton(fila,"Quitar de la colección",()=>confirm("¿Quitar de la colección?")&&cambiar(K,{p_accion:"quitar",p_id:col,p_historia:h}));
        }else asignar(detalle(p,"Añadir a colección"),h);
        boton(p,"Retirar de biblioteca",()=>confirm("¿Retirar de la biblioteca y sus colecciones? Se conservan progreso, historial y seguimiento.")&&cambiar(B,{p_accion:"retirar",p_historia:h}));
      }
      if(x.ultimo)boton(p,"Borrar progreso",()=>confirm("¿Borrar el progreso local y remoto de esta historia sin borrar el historial?")&&
        cambiar(P,{p_accion:"borrar_progreso",p_historia:h},()=>limpiar(h)));
    }
    function privacidad(){
      el(cuerpo,"p","Solo vos podés ver tu biblioteca. Desactivar una opción detiene los envíos y conserva los datos anteriores.");
      for(const [k,arg,t,exp] of [["sincronizar","p_sincronizar","sincronización","Guarda posición y marcas entre dispositivos. Sin historial, conserva el orden de lectura sin fechas."],
        ["historial","p_historial","historial","Guarda la última visita de cada capítulo. Borrarlo no borra el progreso."]]){
        const p=caja(cuerpo,"ff8-card");
        el(p,"small",exp);
        boton(p,(datos[k]?"Desactivar ":"Activar ")+t,()=>cambiar(B,{p_accion:"preferencias",[arg]:!datos[k]}));
        const hist=k==="historial";
        boton(p,hist?"Vaciar historial":"Vaciar progreso",()=>confirm(hist?"¿Eliminar todas las visitas? Se conserva el progreso.":"¿Borrar todo el progreso remoto y de esta cuenta en este dispositivo? Se conservan historial y preferencias.")&&
          cambiar(P,{p_accion:hist?"vaciar_historial":"vaciar_progreso"},()=>limpiar(null,null,hist)));
      }
      boton(cuerpo,"Borrar solo progreso local",()=>{if(confirm("¿Eliminar posiciones y cambios pendientes de esta cuenta en este dispositivo?")){aviso.textContent=limpiar()?"Progreso local eliminado.":"No se pudo completar la limpieza local."}});
      if(datos.sincronizar){
        const d=detalle(cuerpo,"Importar progreso local");
        el(d,"p","Elegí las marcas que querés importar. No se reemplazan las marcas remotas. Revisá antes los capítulos que pudieron cambiar.");
        const lista=caja(d,"ff8");
        boton(d,"Revisar marcas locales",async()=>{
          lista.replaceChildren();
          for(const key of keys(local)){
            const h=key.slice(local.length);if(!uuid.test(h))continue;
            const marcas=leer(key)||{};
            for(const c of Object.keys(marcas).filter(k=>uuid.test(k))){
              const m=marcas[c],pos=m?.pos??0;
              if(!Number.isFinite(pos)||pos<0||pos>1)continue;
              const fila=caja(lista);
              boton(fila,"Revisar capítulo "+c.slice(-6)+" · "+Math.round(pos*100)+" %",async()=>{
                const r=await consulta({p_vista:"capitulos",p_historia:h,p_capitulo:c,p_version:datos.version});
                const x=r.items[0];
                fila.replaceChildren();
                if(!x){el(fila,"small","Capítulo no disponible");return}
                el(fila,"span",x.historia+" · "+x.titulo);
                if(x.posicion!=null)el(fila,"small","Ya sincronizado");
                else boton(fila,"Importar marca",()=>confirm("¿Importar esta marca local en la revisión actual?")&&cambiar(P,{
                  p_accion:"importar",p_historia:h,p_capitulo:c,p_revision:x.revision,p_posicion:Math.round(pos*10000),p_completado:m.leido===true
                }));
              });
            }
          }
          if(!lista.childElementCount)el(lista,"small","Sin marcas locales.");
        });
      }
    }
    function dibujar(){
      const v=filtro.p_vista,n=filtro.p_pagina;
      if(!historia){
        const cab=caja(cuerpo);
        el(cab,"h2","Mi biblioteca");
        const seccion=campo(cab,"Sección",v,vistas);
        seccion.onchange=()=>ir(seccion.value);
        if(v==="privacidad")return privacidad();
        if(v==="colecciones"){
          el(cuerpo,"small","Privadas · Hasta 50 colecciones y 500 historias por colección. Para reordenar, elegí dos elementos.");
          coleccion(cuerpo);
        }else if(v!=="historial"){
          if(filtro.p_coleccion)boton(cab,"Volver a colecciones",()=>ir("colecciones"));
          const form=el(cuerpo,"form","");form.className="ff8-controls";
          const buscar=campo(form,"Buscar por título",filtro.p_buscar,null,150);
          const estado=campo(form,"Estado",filtro.p_estado,{"":"Todos",...estados});
          const orden=campo(form,"Orden",filtro.p_orden||"fecha",{fecha:"Incorporación",titulo:"Título",lectura:"Última lectura",actualizacion:"Actualización",...(filtro.p_coleccion?{manual:"Personalizado"}:{})});
          const mas=detalle(form,"Género y etiqueta");
          const gen=campo(mas,"Género",filtro.p_genero),tag=campo(mas,"Etiqueta",filtro.p_etiqueta);
          mas.open=!!(filtro.p_genero||filtro.p_etiqueta);
          el(form,"button","Buscar").type="submit";
          form.onsubmit=e=>{e.preventDefault();ir(v,{p_coleccion:filtro.p_coleccion,p_buscar:buscar.value.trim(),p_estado:estado.value||null,p_genero:gen.value.trim()||null,p_etiqueta:tag.value.trim()||null,p_orden:orden.value})};
        }
      }
      if(!datos.items.length){
        el(cuerpo,"p",historia?"Esta historia ya no está disponible.":"No hay resultados en esta sección.");
        if(!historia)enlace(cuerpo,"Descubrir historias","#catalogo");
      }
      const grid=caja(cuerpo,"ff8-grid");
      for(const x of datos.items){
        const p=caja(grid,"ff8-card");
        if(v==="colecciones"){
          el(p,"h3",x.nombre);el(p,"small",x.descripcion);coleccion(p,x);
        }else if(v==="historial"){
          el(p,"h3",x.historia);el(p,"span",x.titulo);
          el(p,"small",new Date(x.visita).toLocaleString());
          enlace(p,"Leer capítulo","#leer/"+x.historia_id+"/"+x.id);
          boton(p,"Borrar visita",()=>confirm("¿Eliminar esta visita sin borrar el progreso?")&&cambiar(P,{p_accion:"borrar_historial",p_historia:x.historia_id,p_capitulo:x.id}));
        }else tarjeta(p,x);
      }
      if(n||datos.items.length===20){
        const fila=caja(cuerpo);
        function cambiarPagina(i){filtro.p_pagina=i;return cargar("",datos.version).then(()=>zona.scrollIntoView({behavior:"instant"}))}
        if(n)boton(fila,"Anterior",()=>cambiarPagina(n-1));
        el(fila,"span","Página "+(n+1));
        if(datos.items.length===20)boton(fila,"Siguiente",()=>cambiarPagina(n+1));
      }
    }
    if(!historia)refrescar=()=>{if(zona.isConnected)cargar()};
    return cargar();
  }
  function conectar(h,c,barra,aplicar,localActual){
    const key=pend+h+"."+c, ids={p_historia:h,p_capitulo:c};
    const aviso=caja(barra,"ff8-aviso");
    aviso.role="status";
    let epoca=0,soloMemoria=false;
    let base,actual,temporizador,ocupado=false,pausa=true,salio=false,ultimo=0;
    const firma=x=>JSON.stringify([x?.revision,x?.posicion,x?.completado]);
    const pendiente=()=>{
      const p=leer(key);
      return p&&Number.isSafeInteger(p.version)&&Number.isInteger(p.pos)&&p.pos>=0&&p.pos<=10000?p:null;
    };
    function informar(t,accion,fn){
      aviso.textContent=t;
      const ticket=epoca;
      if(accion)boton(aviso,accion,()=>{if(ticket===epoca&&!salio&&!fin)return fn()});
    }
    function tomar(r){
      const x=r.items[0];
      if(!x)return;
      aplicar(x.posicion==null?0:x.posicion/10000,x.completado===true);
    }
    async function revisar(inicio=false){
      if(ocupado||fin)return;
      const ticket=epoca;
      pausa=ocupado=true;
      try{
        const r=await consulta({p_vista:"capitulos",...ids});
        if(ticket!==epoca||salio||fin)return;
        const x=r.items[0],p=actual||pendiente();
        base=r;
        if(!x){actual=null;informar("Capítulo no disponible.");return}
        if(p&&p.version<r.generacion_progreso){
          borrar(key);actual=null;
          if(x.posicion==null)limpiar(h,c);
          informar("Progreso borrado en otra sesión. Se descartó el envío anterior.","Usar estado actual",()=>{tomar(r);pausa=!r.sincronizar;informar("")});
          return;
        }
        if(inicio&&r.historial){
          r.version=Number(await progreso({...ids,p_version:r.version,p_accion:"visitar"}));
        }
        if(ticket!==epoca||salio||fin)return;
        if(!r.sincronizar){actual=null;informar(p?"Sincronización desactivada. Marca pendiente local.":"");return}
        if(p){
          actual=null;
          if(p.revision!==x.revision){informar("Capítulo editado. Revisá la posición.","Descartar pendiente",()=>{borrar(key);location.reload()});return}
          const independiente=p.base===firma(x);
          informar(independiente?"Cambio pendiente. El capítulo no cambió.":"Otra sesión cambió este capítulo.",
            independiente?"Enviar pendiente":"Conservar mi marca",()=>{
              if(p.version<base.generacion_progreso)return;
              if(!independiente&&!confirm("¿Reemplazar la marca actual de la cuenta con la local?"))return;
              pausa=false;actual=p;aplicar(p.pos/10000,p.leido);return enviar();
            });
          boton(aviso,"Usar cuenta",()=>{borrar(key);actual=null;tomar(r);pausa=false;informar("")});
          return;
        }
        if(x.editado){
          informar("Capítulo editado.","Empezar de nuevo",()=>{aplicar(0,false);pausa=false;informar("")});
          return;
        }
        const m=localActual();
        if(x.posicion!=null){
          if((m.pos!=null||m.leido!=null)&&(Math.abs((m.pos||0)*10000-x.posicion)>10||!!m.leido!==x.completado)){
            informar("Las posiciones difieren.","Usar cuenta",()=>{tomar(r);pausa=false;informar("")});
            boton(aviso,"Usar local",()=>{pausa=false;guardar(m,true)});
            return;
          }
          tomar(r);
        }else if(m.pos||m.leido){
          informar("Marca solo local.","Seguir desde aquí",()=>{pausa=false;informar("")});
          return;
        }
        pausa=false;informar("");
      }catch{if(ticket===epoca)informar("Sin sincronizar.","Revisar conexión",()=>revisar())}
      finally{ocupado=false}
    }
    async function enviar(){
      if(!actual||pausa||ocupado||fin)return;
      ocupado=true;const p=actual,ticket=epoca;
      try{
        const v=await progreso({...ids,p_version:base.version,p_accion:p.manual?"manual":"guardar",
          p_revision:p.revision,p_posicion:p.pos,p_completado:p.manual?p.leido:null});
        if(ticket!==epoca)return;
        base.version=Number(v);const x=base.items[0];x.posicion=p.pos;if(p.manual)x.completado=p.leido;
        ultimo=Date.now();
        if(actual===p){
          actual=null;if(pendiente()?.nonce===p.nonce)borrar(key);
          informar("");
        }
      }catch(e){
        if(ticket!==epoca)return;
        pausa=true;
        if(conflicto(e)){ocupado=false;return revisar()}
        informar(soloMemoria?"Solo en memoria. No cierres esta pestaña.":"Guardado local pendiente.","Revisar conexión",()=>revisar());
      }finally{ocupado=false}
      if(actual&&!pausa)programar();
    }
    function programar(){
      clearTimeout(temporizador);
      const demora=salio||actual.manual?0:Math.max(0,60000-Date.now()+ultimo);
      if(demora)temporizador=setTimeout(enviar,demora);else enviar();
    }
    function guardar(m,manual=false){
      if(fin||!base?.sincronizar||!base.items[0]||pausa&&!actual)return;
      const x=base.items[0];
      actual={pos:Math.round(Math.min(1,Math.max(0,m.pos||0))*10000),leido:!!m.leido,
        manual:manual||!!actual?.manual,version:base.version,revision:x.revision,base:firma(x),nonce:crypto.randomUUID()};
      try{localStorage.setItem(key,JSON.stringify(actual));soloMemoria=false}catch{soloMemoria=true;informar("Almacenamiento local no disponible.")}
      programar();
    }
    revisar(true);
    return {guardar,salir(){salio=true;clearTimeout(temporizador);enviar()},cancelar(){
      epoca++;clearTimeout(temporizador);actual=null;pausa=true;
      informar(borrar(key)?"":"No se pudo completar la limpieza local.");
    }};
  }
  return {conectar,registrar:l=>lector=l,mostrar:(r,a)=>panel(r,a),
    ficha(p,h){
      const d=detalle(p,"Mi biblioteca");d.className="ff8";
      d.ontoggle=()=>{if(d.open&&d.childElementCount===1)panel(d,null,h)};
    },cerrar(){fin=true}};
}
