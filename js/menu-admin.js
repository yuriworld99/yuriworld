(function () {
  let esAdmin = false;
  let pendientes = 0;

  if (!document.querySelector('link[href^="css/notificaciones.css"]')) {
    const enlaceCss = document.createElement("link");
    enlaceCss.rel = "stylesheet";
    enlaceCss.href = "css/notificaciones.css?v=1";
    document.head.appendChild(enlaceCss);
  }

  const ICONO_ESCUDO =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';

  function decorar() {
    if (!esAdmin) return;

    const menu = document.querySelector("#drawer-cuerpo .drawer-menu");
    if (!menu) return;
    if (!menu.querySelector("[data-fanfiction]")) {
      const fanfic = document.createElement("a");
      fanfic.className = "drawer-enlace";
      fanfic.href = "fanfiction.html";
      fanfic.dataset.fanfiction = "1";
      fanfic.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 7v14M3 4h4a5 5 0 0 1 5 3 5 5 0 0 1 5-3h4v14h-4a5 5 0 0 0-5 3 5 5 0 0 0-5-3H3z"/></svg>';
      const texto = document.createElement("span");
      texto.textContent = "Fanfiction";
      fanfic.appendChild(texto);
      menu.insertBefore(fanfic, menu.querySelector("[data-admin]"));
    }
    if (menu.querySelector("[data-admin]")) return;

    const enlace = document.createElement("a");
    enlace.className = "drawer-enlace";
    enlace.href = "admin.html";
    enlace.dataset.admin = "1";
    enlace.innerHTML = ICONO_ESCUDO;

    const etiqueta = document.createElement("span");
    etiqueta.textContent = "Administración";
    enlace.appendChild(etiqueta);

    if (pendientes > 0) {
      const insignia = document.createElement("span");
      insignia.className = "notif-insignia";
      insignia.textContent = pendientes > 99 ? "99+" : String(pendientes);
      enlace.appendChild(insignia);
    }

    menu.appendChild(enlace);
  }

  async function iniciar() {
    if (navigator.onLine === false) {
      try {
        const conexion = await import("./conexion-compartida.js?v=1");
        await conexion.esperarConexion();
      } catch (error) {
        window.addEventListener("online", iniciar, { once: true });
        return;
      }
    }
    if (typeof supabaseClient === "undefined" || !supabaseClient) return;
    const { data: datosSesion } = await supabaseClient.auth.getSession();
    if (!datosSesion.session) return;

    const { data } = await supabaseClient.rpc("es_administrador");
    esAdmin = data === true;
    if (!esAdmin) return;

    const { count } = await supabaseClient
      .from("denuncias")
      .select("id", { count: "exact", head: true })
      .eq("estado", "pendiente");
    pendientes = count || 0;

    decorar();
    import("./dom-compartido.js?v=1").then(function (modulo) {
      modulo.observarDOM(decorar);
    }, function () {
      new MutationObserver(decorar).observe(document.body, {
        childList: true,
        subtree: true
    }).then(function () {
      return decorar();
    }).catch(console.error);
      decorar();
    });
  }

  iniciar();
})();
