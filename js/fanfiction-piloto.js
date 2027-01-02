(async function () {
  const estado = document.getElementById("estado");
  const piloto = document.getElementById("piloto");
  const resultado = document.getElementById("resultado");
  const boton = document.getElementById("comprobar");
  try {
    const {data: sesion,error: errorSesion} = await supabaseClient.auth.getSession();
    if(errorSesion || !sesion.session) throw new Error("Iniciá sesión para continuar.");
    const {data: admin,error} = await supabaseClient.rpc("es_administrador");
    if(error || admin !== true) throw new Error("Acceso reservado a administradores.");
    estado.textContent = "Acceso administrativo confirmado.";
    piloto.hidden = false;

    const porId = id => document.getElementById(id);
    const formulario = porId("borrador");
    const aviso = porId("aviso");
    const lista = porId("lista");
    const usuario = sesion.session.user.id;
    const fichas = configurarFichas(porId,nodo,formulario,aviso);
    let edicion, sucio=false, filas=[], escritores=[];
    formulario.oninput=()=>{sucio=true;};
    window.addEventListener("beforeunload",e=>{
      if (sucio) { e.preventDefault(); e.returnValue=""; }
    });
    function salir() {
      sucio=false;
      formulario.hidden=true;
      formulario.reset();
      fichas.reset();
      for (const k of ["panel","lista","gestion"]) porId(k).hidden=false;
      edicion=null;
    }
    let cerrado = false, catalogo;
    const taller = crearTaller(porId,nodo,usuario,()=>{piloto.hidden=false;porId("editor").hidden=false;return ejecutar();},cerrarEditor);
    function cerrarEditor() {
      cerrado = true;
      catalogo?.cerrar();
      document.querySelectorAll("dialog.ff4").forEach(d=>d.close());
      taller.cerrar();
      piloto.hidden = true;
      porId("editor").hidden = true;
      lista.replaceChildren();
      salir();
      porId("vista").close();
      porId("resumen").replaceChildren();
      porId("autores").replaceChildren();
      filas=[]; escritores=[];
      estado.textContent = "Sesión finalizada. Volvé a iniciar sesión y recargá la página.";
    }
    supabaseClient.auth.onAuthStateChange?.((evento, actual) => {
      if (evento === "SIGNED_OUT" || (actual && actual.user.id !== usuario)) cerrarEditor();
    });

    function nodo(padre, tipo, texto) {
      const el = document.createElement(tipo);
      if (tipo==="button") { el.className="bib-btn"; el.type="button"; }
      el.textContent = texto;
      padre.appendChild(el);
      return el;
    }

    function editar(nombre, parametros, titulo = "", texto = "", h) {
      if (!formulario.hidden && !confirm("¿Descartar los cambios sin guardar?")) return;
      edicion = parametros;
      formulario.reset();
      porId("operacion").textContent = nombre;
      const historia = ["crear", "editar"].includes(parametros.p_accion);
      sucio=false;
      aviso.textContent="";
      fichas.reset(h);
      porId("datos").disabled=porId("datos").hidden=porId("prever").hidden=!historia;
      for (const k of ["panel","lista","gestion"]) porId(k).hidden=true;
      formulario.elements.texto.required=historia;
      porId("campo").textContent = historia ? "Sinopsis" : "Contenido del capítulo";
      formulario.elements.texto.maxLength = historia ? 3000 : 250000;
      formulario.elements.titulo.value = titulo;
      formulario.elements.texto.value = texto;
      formulario.hidden = false;
      formulario.elements.titulo.focus();
      window.scrollTo({top:0,behavior:"instant"});
    }

    async function ejecutar(params) {
      const acciones = porId("acciones");
      if (cerrado || acciones.disabled) return;
      if (params && !formulario.hidden) aviso.scrollIntoView({block:"nearest"});
      acciones.disabled = true;
      aviso.textContent = "Procesando…";
      let guardado = false;
      try {
        if (params) {
          const metodo = params.p_capitulo && params.p_accion!=="publicar_capitulo" ? "fanfic_capitulo" :
            ["crear","editar","eliminar"].includes(params.p_accion)?"fanfic_ficha":"fanfic_operar";
          const {error}=await supabaseClient.rpc(metodo,params);
          if (error) throw error;
          guardado = true;
          window.scrollTo({top:0,behavior:"instant"});
          salir();
          lista.replaceChildren();
          filas=[];
        }
        await cargar();
        aviso.textContent = guardado ? "Cambios guardados." : "Lista actualizada.";
      } catch (error) {
        if (["PGRST301","PGRST303","42501"].includes(error.code) || error.message === "Acceso denegado") {
          cerrarEditor();
          return;
        }
        if(error.code==="23503" && params?.p_accion==="eliminar" && !params.p_capitulo){
          aviso.replaceChildren();
          nodo(aviso,"span","Hay registros vinculados. Revisá los apuntes y objetivos, incluidos los archivados, antes de eliminar la obra. ");
          nodo(aviso,"a","Revisar dependencias").href="#estudio?v=dependencias&h="+params.p_historia;
          return;
        }
        const mensaje=/fetch|network/i.test(error.message) ? "Revisá tu conexión y volvé a intentar." : error.message;
        aviso.textContent = (guardado ? "Cambios guardados. Error al actualizar la lista. " : "") + mensaje;
      } finally {
        acciones.disabled = false;
      }
    }

    function accion(padre, nombre, params, sancionado = false) {
      const btn = nodo(padre, "button", nombre);
      btn.disabled = sancionado;
      if (params.p_accion==="eliminar") btn.classList.add("peligro");
      btn.onclick = () => {
        if (!formulario.hidden) {
          aviso.textContent = "Guardá o cancelá la edición primero.";
          return;
        }
        const pregunta=params.p_capitulo ? "¿"+nombre+"?" : params.p_accion==="eliminar"
          ? "¿Eliminar definitivamente «"+filas.find(h=>h.id===params.p_historia).titulo+"» y todos sus capítulos y portada? Esta acción no se puede deshacer."
          : "¿" + nombre + "?";
        if (confirm(pregunta)) ejecutar(params);
      };
    }

    const pub=window.FanficPublicacion;
    const actualizar=()=>ejecutar();
    function mostrar(h, autor) {
      const grupo = nodo(lista, "article", "");
      const propia = h.autor_id === usuario;
      const base = {p_historia:h.id, p_version:h.version};
      const editable = propia && ["borrador","publicada"].includes(h.visibilidad);
      fichas.tarjeta(grupo,h);
      grupo.id="obra-"+h.id;
      pub.resumen(grupo,h,propia,actualizar);
      if (!propia || autor.bloqueado) nodo(grupo,"p",(propia?"Tu historia":h.autor_id)+(autor.bloqueado?" · Sanción activa":""));
      if (propia && h.visibilidad === "borrador") {
        nodo(grupo,"button","Editar historia").onclick = () =>
          editar("Editar historia", {...base,p_accion:"editar"}, h.titulo, h.sinopsis,h);
        accion(grupo,"Eliminar borrador",{...base,p_accion:"eliminar"});
      }
      let siguiente = true;
      const capitulos=h.fanfic_capitulos.sort((a,b)=>a.orden-b.orden);
      const secciones=[];
      for (const [i,c] of capitulos.entries()) {
        const detalle = nodo(grupo,"details","");
        nodo(detalle,"summary",c.orden + ". " + c.titulo + " · " + (c.moderado?"Retirado":c.estado)+(c.publicado_el?" · "+pub.fecha(c.publicado_el):""));
        detalle.id="cap-"+c.id;
        secciones.push(detalle);
        const esSiguiente=siguiente;
        if (c.estado==="borrador") siguiente=false;
        const cuerpo=nodo(detalle,"div","");
        cuerpo.style.whiteSpace="pre-wrap";
        let cargando=false;
        detalle.ontoggle=async () => {
          if (!detalle.open || cargando || cerrado) return;
          cargando=true;
          cuerpo.textContent="Cargando capítulo…";
          const {data,error}=await supabaseClient.from("fanfic_capitulos")
            .select("contenido,documento,updated_at,fanfic_historias!inner(version)")
            .eq("historia_id",h.id).eq("id",c.id).single();
          if (cerrado || !detalle.isConnected) return;
          if (["PGRST301","PGRST303","42501"].includes(error?.code)) return cerrarEditor();
          if (error || data?.fanfic_historias?.version!==h.version) {
            cuerpo.textContent="No se pudo recuperar esta versión. Actualizá la lista.";
            cargando=false;
            return;
          }
          cuerpo.replaceChildren();
          cuerpo.style.whiteSpace="normal";
          taller.leer(cuerpo,data);
          const acciones=nodo(detalle,"div","");
          acciones.className="fila";
          for(const [dir,label] of [[-1,"← Anterior"],[1,"Siguiente →"]]){
            if (capitulos[i+dir]) nodo(acciones,"button",label).onclick=()=>{
              detalle.open=false;
              const otro=secciones[i+dir];otro.open=true;otro.scrollIntoView({block:"center"});
            };
          }
          if(c.estado==="publicado")pub.acciones(acciones,h,c,propia,actualizar);
          const cap={...base,p_capitulo:c.id};
          if(editable&&!c.moderado) accion(acciones,"Duplicar capítulo",{...cap,p_accion:"duplicar",p_yuri:true});
          if (editable && c.estado==="borrador") {
            nodo(acciones,"button","Editar capítulo").onclick=()=>taller.abrir(h,{...c,...data});
            if (capitulos[i-1]?.estado==="borrador") accion(acciones,"Subir capítulo",{...cap,p_accion:"subir"});
            if (capitulos[i+1]?.estado==="borrador") accion(acciones,"Bajar capítulo",{...cap,p_accion:"bajar"});
            accion(acciones,"Eliminar capítulo",{...cap,p_accion:"eliminar"});
            if (esSiguiente && h.visibilidad==="publicada")
              pub.publicar(detalle,h,c,autor,taller.leer,actualizar);
          }
        };
      }
      if (editable) nodo(grupo,"button","Agregar capítulo").onclick = () =>
        taller.abrir(h);
      if (propia && h.visibilidad === "borrador" && h.fanfic_capitulos.length) {
        pub.publicar(grupo,h,null,autor,taller.leer,actualizar);
      }
      if (h.visibilidad==="pendiente") {
        for(const [nombre,p_accion] of [["Aprobar primera historia","aprobar"],["Pedir correcciones","corregir"],["Rechazar","rechazar"]])
          nodo(grupo,"button",nombre).onclick=()=>pub.decision(nombre,{...base,p_accion},actualizar,h.titulo);
      }
      if(h.visibilidad==="publicada")pub.acciones(grupo,h,null,propia,actualizar);
    }

    async function cargar() {
      const historias = await supabaseClient.from("fanfic_historias")
        .select("id,autor_id,titulo,sinopsis,version,visibilidad,ficha,portada_webp,estado_obra,etiquetas,fandom,created_at,updated_at,publicada_el,revision,motivo_revision,programada,version_programada,error_programa,destino,fanfic_capitulos(id,titulo,orden,estado,publicado_el,moderado)")
        .order("updated_at",{ascending:false});
      if (historias.error) throw historias.error;
      const autores = await supabaseClient.from("fanfic_escritores").select("user_id,bloqueado,habilitado,restriccion,restringido_el");
      if (autores.error) throw autores.error;
      if (cerrado) return;
      porId("editor").hidden = !porId("catalogoFF").hidden;
      filas=historias.data;
      escritores=autores.data;
      render();
      porId("autores").replaceChildren();
      const yo=escritores.find(a=>a.user_id===usuario);
      if(yo?.bloqueado)porId("autores").textContent="Publicación restringida desde "+pub.fecha(yo.restringido_el)+" · "+(yo.restriccion||"Consultá con administración")+". Podés editar tus borradores.";
    }

    function render() {
      lista.replaceChildren();
      const elegidas=fichas.filtrar(filas,usuario);
      for (const h of elegidas) mostrar(h,escritores.find(a=>a.user_id===h.autor_id));
      if (!elegidas.length) nodo(lista,"p",filas.length?"No hay historias para estos filtros.":"Todavía no hay historias. Creá tu primer borrador.");
      porId("panel").querySelector("h2").textContent=porId("alcance").value==="mis"?"Mis historias":"Moderación";
    }
    porId("filtros").oninput=render;
    porId("nueva").onclick = () => editar("Nueva historia",{p_accion:"crear"});
    porId("cancelar").onclick = () => {
      if (!sucio || confirm("¿Descartar los cambios sin guardar?")) { salir(); aviso.textContent=""; }
    };
    porId("actualizar").onclick = () => ejecutar();
    formulario.onsubmit = evento => {
      evento.preventDefault();
      const extras=porId("datos").hidden?{}:fichas.recoger();
      if (!extras) return;
      ejecutar({...edicion,...extras,p_titulo:formulario.elements.titulo.value.trim(),
        p_texto:formulario.elements.texto.value,p_yuri:formulario.elements.yuri.checked});
    };
    const biblioteca = iniciarBiblioteca(nodo,usuario,cerrarEditor);
    const lector = iniciarLector(porId,nodo,usuario,taller.leer,cerrarEditor,biblioteca);
    async function desdeEstudio(){
      const hash=location.hash;
      const p=new URLSearchParams(hash.split("?")[1]);
      if(hash.startsWith("#historias?") && p.has("estudio")){
        for(const id of ["buscar","fandomFiltro","generoFiltro","obra","publicacion"])porId(id).value="";
        porId("alcance").value="mis";
      }
      await ejecutar();
      if(cerrado || hash!==location.hash || !hash.startsWith("#historias?") || !p.has("estudio"))return;
      if(p.get("estudio")==="nueva")return porId("nueva").click();
      const h=filas.find(x=>x.id===p.get("estudio") && x.autor_id===usuario);
      if(!h)return;
      const tarjeta=porId("obra-"+h.id);
      const cap=h.fanfic_capitulos.find(x=>x.id===p.get("cap"));
      const destino=cap?porId("cap-"+cap.id):tarjeta;
      if(!destino)return;
      if(cap)destino.open=true;
      destino.tabIndex=-1;destino.focus();destino.scrollIntoView({block:"center"});
    }
    const estudio=iniciarEstudio(nodo,usuario,cerrarEditor);
    const eventos=iniciarEventos(nodo,usuario,cerrarEditor);
    catalogo = iniciarCatalogo(porId,nodo,fichas,desdeEstudio,cerrarEditor,lector,biblioteca,estudio,eventos);
    await catalogo.ruta();
    const revisar=new URLSearchParams(location.search).get("revisar");
    if(revisar){
      porId("alcance").value="todas";render();
      const obra=porId("obra-"+revisar);
      if(obra){obra.scrollIntoView();obra.querySelector("button")?.click();}
      else aviso.textContent="La historia ya no está disponible para revisión.";
    }
    const prueba = document.createElement("button");
    prueba.className="bib-btn";
    prueba.type = "button";
    prueba.textContent = "Ejecutar pruebas de permisos";
    piloto.appendChild(prueba);
    const informe = document.createElement("p");
    informe.setAttribute("role","status");
    piloto.appendChild(informe);
    prueba.addEventListener("click", async function () {
      prueba.disabled = true;
      try {
        const {error: e1} = await supabaseClient.rpc("fanfic_enviar_revision",{p_historia:"00000000-0000-0000-0000-000000000000"});
        const {error: e2} = await supabaseClient.rpc("fanfic_aprobar_primera_historia",{p_historia:"00000000-0000-0000-0000-000000000000"});
        informe.textContent = e1 && e2 && e1.message.includes("Historia no elegible") && e2.message.includes("Historia no pendiente") ? "Validación de historias inexistentes superada. No se modificaron datos." : "Resultado inesperado: revisar funciones de aprobación.";
      } catch(e) { informe.textContent = e.message; }
      finally { prueba.disabled = false; }
    });

    boton.addEventListener("click", async function () {
      boton.disabled = true;
      resultado.textContent = "Comprobando...";
      try {
        for(const tabla of ["fanfic_escritores","fanfic_historias","fanfic_capitulos"]) {
          const {error} = await supabaseClient.from(tabla).select("*",{head:true,count:"exact"});
          if(error) throw new Error("No se pudo consultar "+tabla);
        }
        resultado.textContent = "Las tres tablas responden correctamente.";
      } catch(e) { resultado.textContent = e.message; }
      finally { boton.disabled = false; }
    });
  } catch(e) { estado.textContent = e.message; }
})();