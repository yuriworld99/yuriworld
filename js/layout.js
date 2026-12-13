(function () {
  function agregarEstilos(ruta) {
    const base = ruta.split("?")[0];
    if (document.querySelector('link[href^="' + base + '"]')) return;
    const enlace = document.createElement("link");
    enlace.rel = "stylesheet";
    enlace.href = ruta;
    document.head.appendChild(enlace);
  }

  async function mostrarSesion(zona, esInicio = false) {
    const { data } = await supabaseClient.auth.getSession();
    const sesion = data.session;

    if (!sesion) {
      const entrar = document.createElement("a");
      entrar.href = "iniciar-sesion.html";
      entrar.className = "enlace-nav";
      entrar.textContent = "Entrar";

      const registro = document.createElement("a");
      registro.href = "registro.html";
      registro.className = "boton-nav";
      registro.textContent = "Registrarme";

      zona.appendChild(entrar);
      zona.appendChild(registro);
      return;
    }

    async function cargarPerfil() {
      const { data, error } = await supabaseClient
        .from("profiles")
        .select("username")
        .eq("id", sesion.user.id)
        .maybeSingle();
      return error ? null : data;
    }

    const perfil = navigator.onLine === false ? null : await cargarPerfil();

    const saludo = document.createElement(esInicio ? "span" : "a");
    saludo.className = "saludo";
    if (!esInicio) {
      saludo.href = "perfil.html?mi=" + Date.now();
      saludo.style.color = "#ffffff";
      saludo.style.textDecoration = "none";
    }
    saludo.textContent = "Hola, " + (perfil ? perfil.username : "usuario");

    const salir = document.createElement("button");
    salir.type = "button";
    salir.className = "boton-nav";
    salir.textContent = "Salir";
    salir.addEventListener("click", async function () {
      await supabaseClient.auth.signOut();
      window.location.reload();
    });

    zona.appendChild(saludo);
    zona.appendChild(salir);

    if (navigator.onLine === false) {
      window.addEventListener("online", async function () {
        try {
          const actualizado = await cargarPerfil();
          if (actualizado && saludo.isConnected) {
            saludo.textContent = "Hola, " + actualizado.username;
          }
        } catch (error) {
          console.error("No se pudo actualizar el perfil:", error);
        }
      }, { once: true });
    }
  }

  agregarEstilos("css/layout-compartido.css?v=1");

  if (!document.querySelector(".cabecera")) {
    const cabecera = document.createElement("header");
    cabecera.className = "cabecera";

    const logo = document.createElement("a");
    logo.href = "index.html";
    logo.className = "logo";
    logo.style.fontWeight = "700";
    logo.style.textDecoration = "none";
    logo.textContent = "YuriWorld";

    const menu = document.createElement("div");
    menu.className = "zona-usuario";

    const publicar = document.createElement("a");
    publicar.href = "publicar.html";
    publicar.className = "enlace-nav";
    publicar.textContent = "Publicar";

    const comunidad = document.createElement("a");
    comunidad.href = "foro.html";
    comunidad.className = "enlace-nav";
    comunidad.textContent = "Comunidad";

    const zonaUsuario = document.createElement("div");
    zonaUsuario.className = "zona-usuario";

    menu.appendChild(publicar);
    menu.appendChild(comunidad);
    menu.appendChild(zonaUsuario);
    cabecera.appendChild(logo);
    cabecera.appendChild(menu);
    document.body.prepend(cabecera);

    mostrarSesion(zonaUsuario);
  } else {
    const zonaInicio = document.querySelector("#zona-usuario[data-sesion-layout]");
    if (zonaInicio) mostrarSesion(zonaInicio, true);
  }

  if (!document.querySelector(".pie-pagina")) {
    const pie = document.createElement("footer");
    pie.className = "pie-pagina";
    pie.textContent = "YuriWorld · Hecho con 💜 para la comunidad Yuri/GL";
    document.body.appendChild(pie);
  }
})();
