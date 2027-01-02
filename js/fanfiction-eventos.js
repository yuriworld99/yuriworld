// Dentro de la navegación privada de Fanfiction. Sin temporizadores ni suscripciones.
function iniciarEventos(el, usuario, cerrarSesion) {
  const filtros = {agenda:"Agenda", abierto:"En curso", proximo:"Próximos", mis:"Mis inscripciones",
    archivo:"Archivo", borradores:"Borradores"};
  const fases = {borrador:"Borrador", proximo:"Próximo", abierto:"Inscripción abierta",
    en_revision:"En revisión", finalizado:"Finalizado", cancelado:"Cancelado"};
  const tipos = {reto:"Reto de escritura", convocatoria:"Convocatoria"};
  const posiciones = {pendiente:"En revisión", aceptada:"Aceptada", rechazada:"Rechazada", retirada:"Retirada"};
  const fecha = iso => new Date(iso).toLocaleString("es",{dateStyle:"medium", timeStyle:"short"});
  const url = args => "#eventos?" + new URLSearchParams(args);
  const detalle = (evento, vista="obras") => url({evento,vista});
  const bloque = (p, nombre) => { const d=el(p,"div",""); d.className=nombre; return d; };
  function enlace(p,texto,href,clase="bib-btn"){
    const a=el(p,"a",texto);
    a.href=href;
    a.setAttribute("aria-label",texto);
    a.className=clase;
    return a;
  }
  function boton(p,texto,fn,primario=false){
    const b=el(p,"button",texto);
    if(primario)b.classList.add("activo");
    b.onclick=fn;
    return b;
  }
  function entrada(p,texto,tipo,valor="",limite){
    const l=el(p,"label",texto);
    const campo=el(l,tipo==="textarea"?"textarea":"input","");
    if(tipo!=="textarea")campo.type=tipo;
    campo.required=true;
    campo.value=valor;
    if(limite)campo.maxLength=limite;
    return campo;
  }
  function confirmar(p,texto){
    const l=el(p,"label","");
    const x=el(l,"input","");
    x.type="checkbox"; x.required=true;
    l.className="ev-check";
    el(l,"span",texto);
    return x;
  }
  function enviar(p,texto,fn){
    const b=el(p,"button",texto);
    b.type="submit"; b.classList.add("activo");
    p.onsubmit=e=>{ e.preventDefault(); fn(); };
  }
  function barra(p,opciones,vista,construir){
    const nav=el(p,"nav","");
    nav.className="ev-tabs";
    nav.setAttribute("aria-label","Vistas de eventos");
    for(const [k,label] of Object.entries(opciones)){
      const a=enlace(nav,label,construir(k),"");
      if(k===vista)a.setAttribute("aria-current","page");
    }
  }
  function estado(p,e){
    const l=el(p,"span",fases[e.etapa]);
    l.className="ev-estado ev-"+e.etapa;
  }
  function plazos(p,e){
    const grupo=bloque(p,"ev-fechas");
    for(const [etiqueta,valor] of [["Inicio",e.inicio],["Cierre",e.fin]]){
      const item=bloque(grupo,"");
      el(item,"small",etiqueta);
      el(item,"time",fecha(valor)).dateTime=valor;
    }
  }
  function local(iso){
    if(!iso)return "";
    const d=new Date(iso);
    return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }

  let actual=null;
  function salir(forzar=false){
    if(!actual)return true;
    const texto=actual.guardando?"Hay un envío en curso. Si salís, revisá el resultado al volver. ¿Salir?":
      "¿Salir sin guardar los cambios del evento?";
    if(!forzar && (actual.sucio || actual.guardando) && !confirm(texto)){
      history.replaceState(null,"",actual.hash);
      return false;
    }
    actual.abort.abort();
    actual.raiz.remove();
    actual=null;
    return true;
  }
  window.addEventListener("beforeunload",e=>{
    if(actual?.sucio || actual?.guardando){ e.preventDefault(); e.returnValue=""; }
  });

  async function mostrar(padre,query,abrir,exito=""){
    const params=new URLSearchParams(query);
    const evento=params.get("evento"), vista=params.get("vista")||"agenda";
    const pagina=Number(params.get("pagina")||0);
    const raiz=bloque(padre,"ff11");
    const ctx=actual={raiz,hash:location.hash,abort:new AbortController(),sucio:false,guardando:false};
    const vigente=()=>actual===ctx && raiz.isConnected && location.hash===ctx.hash;
    const aviso=el(raiz,"div","Cargando eventos…");
    aviso.role="status"; aviso.tabIndex=-1;
    const cuerpo=bloque(raiz,"ev-cuerpo");
    const mensaje=texto=>{
      aviso.textContent=texto;
      aviso.focus();
    };
    const refrescar=(msg="",destino=ctx.hash)=>{
      salir(true);
      if(destino!==ctx.hash)history.replaceState(null,"",destino);
      mostrar(padre,destino.split("?")[1],abrir,msg);
    };
    async function rpc(nombre,p){
      const sesion=await supabaseClient.auth.getSession();
      if(!vigente())throw Error();
      if(sesion.error || sesion.data?.session?.user?.id!==usuario){
        cerrarSesion();throw Error();
      }
      const {data,error}=await supabaseClient.rpc("fanfic_"+nombre,{p:{...p,sesion:usuario}}).abortSignal(ctx.abort.signal);
      if(error || !data){
        if(vigente() && (["42501","PGRST301","PGRST303"].includes(error?.code) || error?.message==="Solo administración"))cerrarSesion();
        throw error || Error();
      }
      return data;
    }
    async function guardar(nombre,p,texto){
      if(!vigente() || ctx.guardando)return;
      ctx.guardando=true;
      cuerpo.inert=true;
      aviso.textContent="Enviando…";
      try{
        const r=await rpc(nombre,p);
        if(!vigente())return;
        refrescar(texto,detalle(evento||r.id));
      }catch(e){
        if(!vigente())return;
        ctx.guardando=false;
        cuerpo.inert=false;
        const conocido=e.code==="P0001";
        mensaje(conocido ? e.message : e.code==="23514" ? "Revisá las fechas y la extensión de los campos." :
          "No pudimos confirmar el cambio. Consultá el estado antes de volver a enviarlo.");
        if(!conocido || e.message.includes("desactualizada")){
          boton(aviso,"Volver a consultar",()=>{
            if(!ctx.sucio || confirm("¿Descartar los cambios locales y volver a consultar?"))refrescar();
          });
        }
      }
    }
    function paginas(mas){
      if(!pagina&&!mas)return;
      const fila=bloque(cuerpo,"fila ev-paginas");
      const ir=i=>url({...(evento?{evento}:{}),vista,pagina:i});
      if(pagina)enlace(fila,"Anterior",ir(pagina-1));
      el(fila,"span","Página "+(pagina+1));
      if(mas)enlace(fila,"Siguiente",ir(pagina+1));
    }
    function formulario(e){
      enlace(cuerpo,e?"Volver al evento":"Volver a la agenda",e?detalle(e.id):"#eventos","ev-volver");
      const form=el(cuerpo,"form","");
      form.className="ev-panel";
      el(form,"h2",e?"Editar borrador":"Crear evento");
      el(form,"p","Solo se podrán inscribir historias Yuri/GL publicadas. Las bases quedan fijas al publicar.");
      const titulo=entrada(form,"Título","text",e?.titulo,100);
      const tipo=el(el(form,"label","Tipo de evento"),"select","");
      for(const [k,t] of Object.entries(tipos))tipo.add(new Option(t,k));
      tipo.value=e?.clase||"reto";
      const consigna=entrada(form,"Consigna","textarea",e?.consigna,1500);
      const reglas=entrada(form,"Bases de participación","textarea",e?.reglas,2500);
      const par=bloque(form,"ev-dos");
      const desde=entrada(par,"Apertura","datetime-local",local(e?.inicio));
      const hasta=entrada(par,"Cierre","datetime-local",local(e?.fin));
      el(form,"small","Zona horaria de tu dispositivo · "+Intl.DateTimeFormat().resolvedOptions().timeZone);
      const yuri=confirmar(form,"Confirmo que el evento es exclusivamente Yuri/GL.");
      form.oninput=()=>{ ctx.sucio=true; hasta.setCustomValidity(""); };
      enviar(form,"Guardar borrador",()=>{
        if(hasta.value<=desde.value){
          hasta.setCustomValidity("Elegí un cierre posterior a la apertura.");
          hasta.reportValidity();return;
        }
        guardar("evento_gestionar",{accion:e?"editar":"crear",evento,revision:e?.revision,
          titulo:titulo.value,clase:tipo.value,consigna:consigna.value,reglas:reglas.value,
          inicio:new Date(desde.value).toISOString(),fin:new Date(hasta.value).toISOString(),
          yuri:yuri.checked},"Borrador guardado.");
      });
    }
    function agenda(r){
      const cab=bloque(cuerpo,"ev-banner");
      el(cab,"span","YURI/GL");
      el(cab,"h2","Eventos literarios");
      el(cab,"p","Descubrí convocatorias y compartí tus historias en los retos de escritura.");
      enlace(cab,"Crear evento",url({vista:"nuevo"}));
      barra(cuerpo,filtros,vista,k=>url({vista:k}));
      if(!r.items.length){
        const vacio=bloque(cuerpo,"ev-panel ev-vacio");
        el(vacio,"h3",vista==="mis"?"Todavía no inscribiste una historia":vista==="borradores"?
          "No tenés borradores":"No hay eventos en esta vista");
        if(vista!=="agenda")enlace(vacio,"Ver agenda","#eventos","ev-volver");
        else el(vacio,"p","Las próximas convocatorias aparecerán acá cuando se publiquen.");
      }
      const lista=bloque(cuerpo,"ev-lista");
      for(const e of r.items){
        const card=bloque(lista,"ev-panel ev-card");
        const fila=bloque(card,"fila");
        estado(fila,e);
        el(fila,"small",tipos[e.clase]);
        const h=el(card,"h3","");
        enlace(h,e.titulo,detalle(e.id),"ev-titulo");
        el(card,"p",e.resumen);
        if(e.participacion)el(card,"strong","Tu inscripción · "+posiciones[e.participacion]);
        plazos(card,e);
      }
      paginas(r.mas);
    }

    function administracion(e){
      const comandos=(accion,cierre)=>guardar("evento_gestionar",{evento,accion,revision:e.revision,cierre},
        {publicar:"Evento publicado en el piloto.",cancelar:"Evento cancelado.",finalizar:"Evento finalizado."}[accion]);
      if(e.etapa==="borrador"){
        const fila=bloque(cuerpo,"fila");
        enlace(fila,"Editar borrador",url({evento,vista:"editar"}));
        boton(fila,"Publicar evento",()=>{
          if(confirm("¿Publicar en el piloto administrativo? Las fechas y las bases quedarán fijas."))comandos("publicar");
        },true);
      }else if(!e.cierre){
        const d=el(cuerpo,"details","");
        el(d,"summary","Gestionar cierre");
        const form=el(d,"form","");
        form.className="ev-panel";
        const fin=e.etapa==="en_revision";
        const campo=entrada(form,fin?"Mensaje final":"Motivo de cancelación","textarea","",500);
        el(form,"small","El mensaje será visible en el archivo. Esta acción es definitiva.");
        form.oninput=()=>ctx.sucio=true;
        const t=fin?"Finalizar evento":"Cancelar evento";
        enviar(form,t,()=>{if(confirm("¿"+t+"?"))comandos(fin?"finalizar":"cancelar",campo.value);});
      }
    }
    function ficha(r){
      const e=r.evento,i=r.propia;
      const participar=(accion,extra,msg)=>guardar("evento_participar",{evento,accion,...extra},msg);
      enlace(cuerpo,"Volver a la agenda","#eventos","ev-volver");
      const cab=bloque(cuerpo,"ev-panel ev-detalle");
      const fila=bloque(cab,"fila");
      estado(fila,e);
      el(fila,"small",tipos[e.clase]+" · Yuri/GL");
      el(cab,"h2",e.titulo);
      el(cab,"p",e.consigna);
      plazos(cab,e);
      el(cab,"h3","Bases de participación");
      el(cab,"p",e.reglas);
      el(cab,"small","Una historia publicada por participante. Fechas en tu zona horaria.");
      if(e.cierre)el(cab,"strong",e.cierre);
      if(e.gestor)administracion(e);
      if(e.etapa==="borrador")return;
      if(i){
        const propia=bloque(cuerpo,"ev-panel");
        el(propia,"h3","Tu inscripción · "+posiciones[i.estado]);
        el(propia,"p",i.titulo||"La historia ya no está disponible.");
        if(i.motivo)el(propia,"p","Motivo de la revisión · "+i.motivo);
        if(["aceptada","pendiente"].includes(i.estado)){
          if(i.estado==="pendiente"&&!e.cierre)el(propia,"small","Otra persona de administración debe revisar tu obra.");
          boton(propia,"Retirar mi obra",()=>{
            if(confirm("¿Retirar la inscripción? Tu historia seguirá publicada.")){
              participar("retirar",{inscripcion:i.id,revision:i.revision},"Inscripción retirada.");
            }
          });
        }
      }
      if(e.etapa==="cancelado")return;
      if(e.elegible&&vista!=="elegir")enlace(cuerpo,"Inscribir mi obra",detalle(evento,"elegir"),"bib-btn activo");
      if(e.etapa==="abierto" && !e.elegible && !i)el(cuerpo,"p","Se necesita una cuenta de escritura habilitada para participar.");
      const tabs={obras:"Obras aceptadas"};
      if(["abierto","en_revision"].includes(e.etapa))tabs.revision="Por revisar";
      if(vista==="elegir")tabs.elegir="Inscribir mi obra";
      barra(cuerpo,tabs,vista,k=>detalle(evento,k));
      if(!r.items.length)el(cuerpo,"p",vista==="elegir"?"No hay historias publicadas disponibles para inscribir.":
        vista==="revision"?"No hay inscripciones que puedas revisar.":"Todavía no hay obras aceptadas.");
      else if(vista==="elegir"){
        const form=el(cuerpo,"form","");
        form.className="ev-panel";
        const campo=el(el(form,"label","Historia publicada"),"select","");
        for(const h of r.items)campo.add(new Option(h.titulo,h.obra));
        const acepta=confirmar(form,"Leí y acepto las bases de este evento Yuri/GL.");
        enviar(form,"Enviar inscripción",()=>participar("inscribir",{obra:campo.value,bases:acepta.checked,
          evento_revision:e.revision,inscripcion:i?.id,revision:i?.revision||0},"Inscripción enviada a revisión."));
      }else{
        for(const h of r.items){
          const item=bloque(cuerpo,"ev-panel");
          el(item,"h3",h.titulo);
          el(item,"small",h.firma);
          const acciones=bloque(item,"fila");
          boton(acciones,"Ver ficha",()=>abrir(h.obra));
          if(!h.inscripcion)continue;
          const datos={inscripcion:h.inscripcion,revision:h.revision};
          if(vista==="revision")boton(acciones,"Aceptar obra",()=>{
            if(confirm("¿Aceptar esta obra Yuri/GL en el evento?"))participar("aceptar",datos,"Obra aceptada.");
          },true);
          const mod=el(item,"details","");
          el(mod,"summary",vista==="revision"?"Rechazar obra":"Excluir del evento");
          const form=el(mod,"form","");
          const motivo=entrada(form,"Motivo para quien escribió la obra","textarea","",500);
          enviar(form,"Confirmar exclusión",()=>{
            if(confirm("¿Excluir esta obra del evento?"))participar("rechazar",{...datos,motivo:motivo.value},"Obra excluida del evento.");
          });
        }
      }
      paginas(r.mas);
    }
    try{
      if(vista==="nuevo"&&!evento)formulario();
      else{
        const listar=Object.hasOwn(filtros,vista);
        if((listar&&evento)||(!listar&&(!evento||!["obras","revision","elegir","editar"].includes(vista)))
            || !Number.isSafeInteger(pagina)||pagina<0)throw Error();
        const r=await rpc("eventos_consultar",{evento,vista:vista==="editar"?"obras":vista,pagina});
        if(!vigente())return;
        if(listar)agenda(r);
        else if(vista==="editar"){
          if(!r.evento.gestor||r.evento.etapa!=="borrador")throw Error();
          formulario(r.evento);
        }else ficha(r);
      }
      aviso.textContent=exito;
      const h=cuerpo.querySelector("h2");
      if(exito)aviso.focus();
      else if(h){h.tabIndex=-1;h.focus({preventScroll:true});}
    }catch(e){
      if(!vigente())return;
      cuerpo.replaceChildren();
      mensaje(e.code==="P0001"?e.message:"No se pudo cargar esta vista. Revisá tu conexión o volvé a la agenda.");
      boton(cuerpo,"Reintentar",()=>refrescar());
      enlace(cuerpo,"Agenda","#eventos");
    }
  }
  return {mostrar,salir};
}
