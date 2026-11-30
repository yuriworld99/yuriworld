/* Buscador de GIFs (GIPHY) para publicaciones y comentarios. */
(function () {
  "use strict";

  // Clave de GIPHY (la clave de una API de este tipo es pública en el navegador)
  const GIPHY_CLAVE = "DAlVd5P8BKpPF0M8H2JPuxNCR5FnkSag";
  
  const BASE = "https://api.giphy.com/v1/gifs";
  const LOTE = 24;
  const cache = new Map();

  function configurado() {
    return !!GIPHY_CLAVE && GIPHY_CLAVE.indexOf("PEGAR") === -1;
  }

  function inyectarEstilos() {
    if (document.getElementById("estilos-gif")) return;
    const estilo = document.createElement("style");
    estilo.id = "estilos-gif";
    estilo.textContent = [
      ".gif-hoja { position: fixed; inset: 0; z-index: 310; display: flex; flex-direction: column; background: var(--superficie); color: var(--texto); }",
      ".gif-cabecera { display: flex; align-items: center; gap: 10px; padding: max(10px, env(safe-area-inset-top)) 12px 10px; border-bottom: 1px solid var(--borde-suave); }",
      ".gif-cerrar { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 40px; height: 40px; border: none; border-radius: 50%; background: none; color: var(--texto); font-size: 20px; cursor: pointer; }",
      ".gif-form { display: flex; flex: 1; gap: 8px; min-width: 0; }",
      ".gif-form input { flex: 1; min-width: 0; padding: 10px 14px; border: 2px solid var(--borde-medio); border-radius: 999px; background: var(--superficie); color: var(--texto); font: inherit; }",
      ".gif-form button { flex: 0 0 auto; padding: 10px 16px; border: none; border-radius: 999px; background: linear-gradient(90deg, var(--rosa), var(--violeta)); color: #ffffff; font: inherit; font-weight: 800; cursor: pointer; }",
      ".gif-cuerpo { flex: 1; overflow-y: auto; padding: 10px; }",
      ".gif-titulo { margin: 0 0 8px; color: var(--texto-suave); font-size: 0.85rem; font-weight: 700; }",
      ".gif-resultados { display: flex; align-items: flex-start; gap: 8px; }",
      ".gif-columna { display: flex; flex: 1; flex-direction: column; gap: 8px; min-width: 0; }",
      ".gif-item { display: block; width: 100%; padding: 0; overflow: hidden; border: none; border-radius: 12px; background: var(--borde-suave); cursor: pointer; }",
      ".gif-item img { display: block; width: 100%; height: auto; }",
      ".gif-mas { display: block; margin: 14px auto; padding: 10px 22px; border: 2px solid var(--borde-medio); border-radius: 999px; background: transparent; color: var(--violeta-texto); font: inherit; font-weight: 800; cursor: pointer; }",
      ".gif-mensaje { padding: 28px 12px; color: var(--texto-suave); text-align: center; }",
      ".gif-credito { margin: 0; padding: 8px 12px max(10px, env(safe-area-inset-bottom)); border-top: 1px solid var(--borde-suave); color: var(--texto-suave); font-size: 0.8rem; text-align: center; }",
      ".gif-boton { padding: 6px 12px; border: 2px solid var(--borde-medio); border-radius: 999px; background: transparent; color: var(--violeta-texto); font: inherit; font-size: 0.85rem; font-weight: 800; cursor: pointer; }",
      ".gif-boton:disabled { opacity: 0.5; cursor: default; }",
      ".gif-vista { position: relative; flex-basis: 100%; width: fit-content; margin-top: 8px; }",
      ".gif-vista img { display: block; max-width: 200px; max-height: 160px; border-radius: 12px; }",
      ".gif-vista button { position: absolute; top: 6px; left: 6px; width: 26px; height: 26px; border: none; border-radius: 50%; background: rgba(15, 10, 25, 0.7); color: #ffffff; font-size: 13px; cursor: pointer; }",
      ".respuesta-gif { display: block; max-width: min(100%, 280px); max-height: 280px; margin-top: 6px; border-radius: 12px; cursor: pointer; }"
    ].join("\n");
    document.head.appendChild(estilo);
  }

  async function pedir(tipo, consulta, desplazamiento) {
    const clave = tipo + "|" + consulta + "|" + desplazamiento;
    if (cache.has(clave)) return cache.get(clave);

    const parametros = new URLSearchParams({
      api_key: GIPHY_CLAVE,
      limit: String(LOTE),
      offset: String(desplazamiento),
      rating: "pg-13",
      lang: "es",
      bundle: "messaging_non_clips"
    });
    if (tipo === "buscar") parametros.set("q", consulta);

    const respuesta = await fetch(BASE + (tipo === "buscar" ? "/search" : "/trending") + "?" + parametros.toString());
    if (respuesta.status === 429) throw new Error("limite");
    if (!respuesta.ok) throw new Error("error");
    const json = await respuesta.json();
    cache.set(clave, json);
    return json;
  }

  function datosDe(gif) {
    const imagenes = gif.images || {};
    const vista = imagenes.fixed_width_small || imagenes.fixed_width || imagenes.original;
    const final = imagenes.downsized_medium || imagenes.downsized || imagenes.original;
    if (!vista || !final || !vista.url || !final.url) return null;
    return {
      vista: vista.url,
      url: final.url,
      titulo: gif.title || "GIF",
      proporcion: Number(vista.height) / Number(vista.width) || 1
    };
  }

  /* Abre el buscador. Devuelve { url, vista, titulo } o null si se cierra sin elegir. */
  function elegir() {
    inyectarEstilos();

    return new Promise(function (resolver) {
      const overflowOriginal = document.body.style.overflow;
      document.body.style.overflow = "hidden";

      const hoja = document.createElement("div");
      hoja.className = "gif-hoja";
      hoja.setAttribute("role", "dialog");
      hoja.setAttribute("aria-modal", "true");

      const cabecera = document.createElement("div");
      cabecera.className = "gif-cabecera";
      const cerrarBoton = document.createElement("button");
      cerrarBoton.type = "button";
      cerrarBoton.className = "gif-cerrar";
      cerrarBoton.setAttribute("aria-label", "Cerrar");
      cerrarBoton.textContent = "✕";

      const formulario = document.createElement("form");
      formulario.className = "gif-form";
      const entrada = document.createElement("input");
      entrada.type = "search";
      entrada.placeholder = "Buscar GIFs";
      entrada.maxLength = 60;
      entrada.setAttribute("aria-label", "Buscar GIFs");
      const buscarBoton = document.createElement("button");
      buscarBoton.type = "submit";
      buscarBoton.textContent = "Buscar";
      formulario.appendChild(entrada);
      formulario.appendChild(buscarBoton);

      cabecera.appendChild(cerrarBoton);
      cabecera.appendChild(formulario);

      const cuerpo = document.createElement("div");
      cuerpo.className = "gif-cuerpo";
      const titulo = document.createElement("p");
      titulo.className = "gif-titulo";
      const resultados = document.createElement("div");
      resultados.className = "gif-resultados";
      const mensaje = document.createElement("p");
      mensaje.className = "gif-mensaje";
      mensaje.hidden = true;
      const verMas = document.createElement("button");
      verMas.type = "button";
      verMas.className = "gif-mas";
      verMas.textContent = "Ver más";
      verMas.hidden = true;
      cuerpo.appendChild(titulo);
      cuerpo.appendChild(resultados);
      cuerpo.appendChild(mensaje);
      cuerpo.appendChild(verMas);

      const credito = document.createElement("p");
      credito.className = "gif-credito";
      credito.textContent = "Powered by GIPHY";

      hoja.appendChild(cabecera);
      hoja.appendChild(cuerpo);
      hoja.appendChild(credito);
      document.body.appendChild(hoja);

      function cerrar(valor) {
        document.removeEventListener("keydown", alTeclear);
        hoja.remove();
        document.body.style.overflow = overflowOriginal;
        resolver(valor);
      }

      function alTeclear(evento) {
        if (evento.key === "Escape") cerrar(null);
      }
      document.addEventListener("keydown", alTeclear);
      cerrarBoton.addEventListener("click", function () {
        cerrar(null);
      });

      function decir(texto) {
        mensaje.textContent = texto;
        mensaje.hidden = !texto;
      }

      if (!configurado()) {
        formulario.hidden = true;
        titulo.hidden = true;
        decir("El buscador de GIFs todavía no está activado.");
        return;
      }

      // dos columnas, cada GIF va a la más corta
      let columnas = [];
      let alturas = [];
      let estadoBusqueda = { tipo: "tendencia", consulta: "", desplazamiento: 0 };
      let cargando = false;

      function reiniciarColumnas() {
        resultados.replaceChildren();
        columnas = [document.createElement("div"), document.createElement("div")];
        columnas.forEach(function (columna) {
          columna.className = "gif-columna";
          resultados.appendChild(columna);
        });
        alturas = [0, 0];
      }

      function agregar(gifs) {
        gifs.forEach(function (gif) {
          const datos = datosDe(gif);
          if (!datos) return;

          const boton = document.createElement("button");
          boton.type = "button";
          boton.className = "gif-item";
          boton.setAttribute("aria-label", datos.titulo);
          const imagen = document.createElement("img");
          imagen.src = datos.vista;
          imagen.alt = datos.titulo;
          imagen.loading = "lazy";
          boton.appendChild(imagen);
          boton.addEventListener("click", function () {
            cerrar({ url: datos.url, vista: datos.vista, titulo: datos.titulo });
          });

          const destino = alturas[0] <= alturas[1] ? 0 : 1;
          columnas[destino].appendChild(boton);
          alturas[destino] += datos.proporcion;
        });
      }

      async function cargar(reiniciar) {
        if (cargando) return;
        cargando = true;
        verMas.hidden = true;
        decir("");

        if (reiniciar) {
          estadoBusqueda.desplazamiento = 0;
          reiniciarColumnas();
          titulo.textContent = estadoBusqueda.tipo === "buscar" ? "Resultados" : "Populares ahora";
          decir("Cargando...");
        }

        try {
          const json = await pedir(estadoBusqueda.tipo, estadoBusqueda.consulta, estadoBusqueda.desplazamiento);
          const gifs = json.data || [];
          decir("");
          if (gifs.length === 0 && estadoBusqueda.desplazamiento === 0) {
            decir("No encontré GIFs para eso.");
          } else {
            agregar(gifs);
            estadoBusqueda.desplazamiento += gifs.length;
            const total = json.pagination ? Number(json.pagination.total_count) : 0;
            verMas.hidden = gifs.length < LOTE || (total > 0 && estadoBusqueda.desplazamiento >= total);
          }
        } catch (error) {
          decir(
            error && error.message === "limite"
              ? "Se alcanzó el límite de búsquedas por ahora. Probá de nuevo en un rato."
              : "No se pudo cargar GIPHY. Revisá tu conexión y probá de nuevo."
          );
        }
        cargando = false;
      }

      formulario.addEventListener("submit", function (evento) {
        evento.preventDefault();
        const texto = entrada.value.trim();
        estadoBusqueda = texto
          ? { tipo: "buscar", consulta: texto, desplazamiento: 0 }
          : { tipo: "tendencia", consulta: "", desplazamiento: 0 };
        entrada.blur();
        cargar(true);
      });

      verMas.addEventListener("click", function () {
        cargar(false);
      });

      cargar(true);
    });
  }

  /* Botón «GIF» + vista previa para formularios de comentario. */
  function montarAdjunto(opciones) {
    opciones = opciones || {};
    inyectarEstilos();
    let elegido = null;

    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "gif-boton";
    boton.textContent = "GIF";
    boton.setAttribute("aria-label", "Agregar un GIF");

    const vista = document.createElement("div");
    vista.className = "gif-vista";
    vista.hidden = true;

    function pintar() {
      vista.replaceChildren();
      vista.hidden = !elegido;
      boton.textContent = elegido ? "Cambiar GIF" : "GIF";
      if (!elegido) return;
      const imagen = document.createElement("img");
      imagen.src = elegido.vista || elegido.url;
      imagen.alt = "GIF elegido";
      const quitar = document.createElement("button");
      quitar.type = "button";
      quitar.setAttribute("aria-label", "Quitar el GIF");
      quitar.textContent = "✕";
      quitar.addEventListener("click", function () {
        elegido = null;
        pintar();
        if (opciones.alCambiar) opciones.alCambiar();
      });
      vista.appendChild(imagen);
      vista.appendChild(quitar);
    }

    boton.addEventListener("click", async function () {
      const resultado = await elegir();
      if (!resultado) return;
      elegido = resultado;
      pintar();
      if (opciones.alCambiar) opciones.alCambiar();
    });

    return {
      boton: boton,
      vista: vista,
      valor: function () {
        return elegido ? elegido.url : null;
      },
      limpiar: function () {
        elegido = null;
        pintar();
      }
    };
  }

  window.YW_GIF = { elegir: elegir, montarAdjunto: montarAdjunto, configurado: configurado };
})();
      
