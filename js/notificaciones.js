(async function () {
  if (!window.YW_NOTIFICACIONES) await import("./notificaciones-compartido.js?v=2");
  const compartido = window.YW_NOTIFICACIONES;
  const estado = document.getElementById("estado-notificaciones");
  const contenido = document.getElementById("contenido-notificaciones");
  const lista = document.getElementById("lista-notificaciones");
  const botonMarcar = document.getElementById("marcar-todas");

  const { data: datosSesion } = await supabaseClient.auth.getSession();
  const sesion = datosSesion.session;

  if (!sesion) {
    estado.textContent = "Iniciá sesión para ver tus notificaciones.";
    return;
  }

  estado.hidden = true;
  contenido.hidden = false;



  const ICONOS = compartido.iconos(20, ["me_gusta","comentario","respuesta","repost","seguidor","cita"]);

  const TEXTOS = {
    me_gusta: "le dio Me gusta a tu publicación",
    comentario: "comentó tu publicación",
    respuesta: "respondió a tu comentario",
    repost: "reposteó tu publicación",
    cita: "citó tu publicación",
    seguidor: "empezó a seguirte"
  };

  function fechaRelativa(iso) { return compartido.fechaRelativa(iso, "hace "); }

  function recortar(texto) { return compartido.recortar(texto, 120); }

  async function cargar() {
    const { data: filas, error } = await supabaseClient
      .from("notificaciones")
      .select("id, tipo, actor_id, publicacion_id, respuesta_id, leida, created_at")
      .eq("destinatario_id", sesion.user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      lista.textContent = "No se pudieron cargar las notificaciones.";
      return;
    }

    if (filas.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "notif-vacio";
      vacio.textContent = "Todavía no tenés notificaciones.";
      lista.replaceChildren(vacio);
      return;
    }

    const { idsActores, idsPublicaciones, idsRespuestas } = compartido.recopilarIds(filas);

    const nombres = {};
    const { data: perfiles } = await supabaseClient
      .from("profiles")
      .select("id, username")
      .in("id", idsActores);
    (perfiles || []).forEach(function (perfil) {
      nombres[perfil.id] = perfil.username;
    });

    const publicaciones = {};
    if (idsPublicaciones.length > 0) {
      const { data } = await supabaseClient
        .from("muro_publicaciones")
        .select("id, contenido, rec_titulo, imagen_url")
        .in("id", idsPublicaciones);
      (data || []).forEach(function (fila) {
        publicaciones[fila.id] = fila;
      });
    }

    const respuestas = {};
    if (idsRespuestas.length > 0) {
      const { data } = await supabaseClient
        .from("respuestas")
        .select("id, texto")
        .in("id", idsRespuestas);
      (data || []).forEach(function (fila) {
        respuestas[fila.id] = fila;
      });
    }

    const fragmento = document.createDocumentFragment();

    filas.forEach(function (fila) {
      const enlace = document.createElement("a");
      enlace.className = "notif-item" + (fila.leida ? "" : " nueva");

      if (fila.tipo === "seguidor") {
        enlace.href = "perfil.html?id=" + encodeURIComponent(fila.actor_id);
      } else if (fila.publicacion_id) {
        enlace.href = "publicacion.html?id=" + encodeURIComponent(fila.publicacion_id);
      } else {
        enlace.href = "notificaciones.html";
      }

      const iconoCaja = document.createElement("div");
      iconoCaja.className = "notif-icono " + fila.tipo;
      iconoCaja.innerHTML = ICONOS[fila.tipo] || "";
      if (fila.tipo === "seguidor") {
        iconoCaja.style.background = "#5d2fb8";
      }

      const cuerpo = document.createElement("div");
      cuerpo.className = "notif-cuerpo";

      const texto = document.createElement("p");
      texto.className = "notif-texto";
      const fuerte = document.createElement("strong");
      fuerte.textContent = "@" + (nombres[fila.actor_id] || "usuario");
      texto.appendChild(fuerte);
      texto.append(" " + (TEXTOS[fila.tipo] || "interactuó con vos"));
      cuerpo.appendChild(texto);

      let cita = "";
      if (fila.tipo === "comentario" || fila.tipo === "respuesta") {
        const respuesta = respuestas[fila.respuesta_id];
        cita = respuesta ? respuesta.texto : "";
      } else if (fila.tipo !== "seguidor") {
        const publicacion = publicaciones[fila.publicacion_id];
        if (publicacion) {
          cita = compartido.textoPublicacion(publicacion);
        }
      }

      if (cita) {
        const citaTexto = document.createElement("p");
        citaTexto.className = "notif-cita";
        citaTexto.textContent = recortar(cita);
        cuerpo.appendChild(citaTexto);
      }

      const fecha = document.createElement("p");
      fecha.className = "notif-fecha";
      fecha.textContent = fechaRelativa(fila.created_at);
      cuerpo.appendChild(fecha);

      enlace.appendChild(iconoCaja);
      enlace.appendChild(cuerpo);

      enlace.addEventListener("click", async function (evento) {
        if (fila.leida) return;
        evento.preventDefault();
        await supabaseClient
          .from("notificaciones")
          .update({ leida: true })
          .eq("id", fila.id);
        window.location.href = enlace.href;
      });

      fragmento.appendChild(enlace);
    });

    lista.replaceChildren(fragmento);
  }

  compartido.conectarMarcar(botonMarcar, sesion, cargar);

  cargar();
})();
