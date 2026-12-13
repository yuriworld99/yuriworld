(function () {
  const cache = {};
  let programado = false;
  let procesando = false;
  let repetir = false;
  let sesionId = null;

  let promesaSesion;
  function obtenerSesion() {
    if (!promesaSesion) {
      promesaSesion = supabaseClient.auth.getSession().then(function (respuesta) {
        sesionId = respuesta.data.session ? respuesta.data.session.user.id : null;
      });
    }
    return promesaSesion;
  }

  function idDeAvatar(elemento) {
    const href = elemento.getAttribute("href");
    if (href && href.indexOf("perfil.html?id=") !== -1) {
      return decodeURIComponent(href.split("perfil.html?id=")[1].split("&")[0]);
    }
    if (elemento.closest(".compositor-fila, .compositor-respuesta")) {
      return sesionId;
    }
    if (elemento.closest(".perfil-cabecera")) {
      const idUrl = new URLSearchParams(window.location.search).get("id");
      return idUrl || sesionId;
    }
    return null;
  }

  const utilidadesPerfil = window.YW_PERFIL ? Promise.resolve(window.YW_PERFIL) :
    import("./perfil-compartido.js?v=1").then(() => window.YW_PERFIL).catch(() => null);

  function aplicarFoto(elemento, direccion) {
    if (window.YW_PERFIL) return window.YW_PERFIL.aplicarFoto(elemento, direccion);
    elemento.style.backgroundImage = 'url("' + direccion + '")';
    elemento.style.backgroundSize = "cover";
    elemento.style.backgroundPosition = "center";
    elemento.textContent = "";
  }

  async function procesar() {
    programado = false;
    if (navigator.onLine === false || typeof supabaseClient === "undefined" || !supabaseClient) return;
    if (procesando) {
      repetir = true;
      return;
    }
    procesando = true;
    try {
      await utilidadesPerfil;
      await obtenerSesion();
      const elementos = document.querySelectorAll(".avatar:not([data-foto])");
      const porId = {};
      elementos.forEach(function (elemento) {
        elemento.dataset.foto = "1";
        const id = idDeAvatar(elemento);
        if (!id) return;
        if (!porId[id]) porId[id] = [];
        porId[id].push(elemento);
      });
      const faltantes = Object.keys(porId).filter(id => !(id in cache));
      if (faltantes.length > 0) {
        try {
          const { data, error } = await supabaseClient
            .from("profiles")
            .select("id, avatar_url")
            .in("id", faltantes);
          if (error) throw error;
          faltantes.forEach(id => { cache[id] = null; });
          (data || []).forEach(perfil => { cache[perfil.id] = perfil.avatar_url; });
        } catch (error) {
          faltantes.forEach(id => {
            porId[id].forEach(elemento => { delete elemento.dataset.foto; });
          });
        }
      }
      Object.keys(porId).forEach(function (id) {
        const direccion = cache[id];
        if (!direccion) return;
        porId[id].forEach(elemento => aplicarFoto(elemento, direccion));
      });
    } catch (error) {
      console.error(error);
    } finally {
      procesando = false;
      if (repetir) {
        repetir = false;
        programar();
      }
    }
  }

  function programar() {
    if (programado) return;
    programado = true;
    setTimeout(procesar, 80);
  }

  import("./dom-compartido.js?v=1").then(function (modulo) {
    modulo.observarDOM(programar);
  }, function () {
    new MutationObserver(programar).observe(document.body, {
      childList: true,
      subtree: true
    });
  }).then(programar).catch(console.error);

  window.addEventListener("online", programar);
  programar();
})();
