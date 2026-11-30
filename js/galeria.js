/* Galería de imágenes de una publicación: cuadrícula y visor a pantalla completa. */
(function () {
  "use strict";

  /* Todas las imágenes de una publicación (si es una antigua, solo tiene la primera). */
  function imagenesDe(post) {
    if (post && Array.isArray(post.imagenes) && post.imagenes.length > 0) return post.imagenes;
    return post && post.imagen_url ? [post.imagen_url] : [];
  }

  function inyectarEstilos() {
    if (document.getElementById("estilos-galeria")) return;
    const estilo = document.createElement("style");
    estilo.id = "estilos-galeria";
    estilo.textContent = [
      ".gal-grilla { display: grid; gap: 2px; margin-top: 10px; overflow: hidden; border: 1px solid var(--borde-suave); border-radius: 14px; background: var(--borde-suave); }",
      ".gal-celda { position: relative; display: block; min-width: 0; min-height: 0; padding: 0; overflow: hidden; border: none; background: var(--borde-suave); cursor: pointer; }",
      ".gal-celda img { display: block; width: 100%; height: 100%; object-fit: cover; }",
      ".gal-n1 { grid-template-columns: 1fr; }",
      ".gal-n1 .gal-celda img { height: auto; max-height: 420px; }",
      ".gal-n2 { grid-template-columns: 1fr 1fr; height: 240px; }",
      ".gal-n3 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; height: 280px; }",
      ".gal-n3 .gal-celda:first-child { grid-row: 1 / span 2; }",
      ".gal-n4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; height: 280px; }",
      ".gal-mas { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(15, 10, 25, 0.55); color: #ffffff; font-size: 1.6rem; font-weight: 800; }",
      ".gal-visor { position: fixed; inset: 0; z-index: 300; display: flex; flex-direction: column; background: rgba(8, 5, 14, 0.96); color: #ffffff; }",
      ".gal-visor-barra { display: flex; align-items: center; justify-content: space-between; padding: max(10px, env(safe-area-inset-top)) 14px 10px; }",
      ".gal-visor-cerrar { width: 42px; height: 42px; border: none; border-radius: 50%; background: rgba(255, 255, 255, 0.14); color: #ffffff; font-size: 20px; cursor: pointer; }",
      ".gal-visor-cuenta { font-weight: 700; }",
      ".gal-visor-escenario { position: relative; flex: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; touch-action: pan-y; }",
      ".gal-visor-img { max-width: 100%; max-height: 100%; object-fit: contain; user-select: none; -webkit-user-select: none; -webkit-user-drag: none; }",
      ".gal-visor-flecha { position: absolute; top: 50%; width: 44px; height: 44px; margin-top: -22px; border: none; border-radius: 50%; background: rgba(255, 255, 255, 0.16); color: #ffffff; font-size: 22px; cursor: pointer; }",
      ".gal-visor-flecha.izq { left: 10px; }",
      ".gal-visor-flecha.der { right: 10px; }"
    ].join("\n");
    document.head.appendChild(estilo);
  }

  function abrirVisor(urls, indiceInicial) {
    if (!urls || urls.length === 0) return;
    inyectarEstilos();

    let indice = Math.min(Math.max(0, indiceInicial || 0), urls.length - 1);
    const overflowOriginal = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const visor = document.createElement("div");
    visor.className = "gal-visor";
    visor.setAttribute("role", "dialog");
    visor.setAttribute("aria-modal", "true");

    const barra = document.createElement("div");
    barra.className = "gal-visor-barra";
    const cuenta = document.createElement("span");
    cuenta.className = "gal-visor-cuenta";
    const cerrarBoton = document.createElement("button");
    cerrarBoton.type = "button";
    cerrarBoton.className = "gal-visor-cerrar";
    cerrarBoton.setAttribute("aria-label", "Cerrar");
    cerrarBoton.textContent = "✕";
    barra.appendChild(cuenta);
    barra.appendChild(cerrarBoton);

    const escenario = document.createElement("div");
    escenario.className = "gal-visor-escenario";
    const imagen = document.createElement("img");
    imagen.className = "gal-visor-img";
    imagen.alt = "";
    imagen.draggable = false;
    escenario.appendChild(imagen);

    let anteriorBoton = null;
    let siguienteBoton = null;
    if (urls.length > 1) {
      anteriorBoton = document.createElement("button");
      anteriorBoton.type = "button";
      anteriorBoton.className = "gal-visor-flecha izq";
      anteriorBoton.setAttribute("aria-label", "Imagen anterior");
      anteriorBoton.textContent = "‹";
      siguienteBoton = document.createElement("button");
      siguienteBoton.type = "button";
      siguienteBoton.className = "gal-visor-flecha der";
      siguienteBoton.setAttribute("aria-label", "Imagen siguiente");
      siguienteBoton.textContent = "›";
      escenario.appendChild(anteriorBoton);
      escenario.appendChild(siguienteBoton);
    }

    visor.appendChild(barra);
    visor.appendChild(escenario);
    document.body.appendChild(visor);

    function precargar(i) {
      if (i < 0 || i >= urls.length) return;
      const previa = new Image();
      previa.src = urls[i];
    }

    function mostrar() {
      imagen.src = urls[indice];
      cuenta.textContent = urls.length > 1 ? indice + 1 + " / " + urls.length : "";
      precargar(indice - 1);
      precargar(indice + 1);
    }

    function anterior() {
      if (indice > 0) {
        indice -= 1;
        mostrar();
      }
    }

    function siguiente() {
      if (indice < urls.length - 1) {
        indice += 1;
        mostrar();
      }
    }

    function cerrar() {
      document.removeEventListener("keydown", alTeclear);
      visor.remove();
      document.body.style.overflow = overflowOriginal;
    }

    function alTeclear(evento) {
      if (evento.key === "Escape") cerrar();
      else if (evento.key === "ArrowLeft") anterior();
      else if (evento.key === "ArrowRight") siguiente();
    }

    document.addEventListener("keydown", alTeclear);
    cerrarBoton.addEventListener("click", cerrar);
    if (anteriorBoton) anteriorBoton.addEventListener("click", anterior);
    if (siguienteBoton) siguienteBoton.addEventListener("click", siguiente);

    // deslizar con el dedo
    let inicioX = null;
    escenario.addEventListener("pointerdown", function (evento) {
      inicioX = evento.clientX;
    });
    escenario.addEventListener("pointercancel", function () {
      inicioX = null;
    });
    escenario.addEventListener("pointerup", function (evento) {
      if (inicioX === null) return;
      const desplazamiento = evento.clientX - inicioX;
      inicioX = null;
      if (Math.abs(desplazamiento) > 50) {
        if (desplazamiento < 0) siguiente();
        else anterior();
      } else if (evento.target === escenario) {
        cerrar();
      }
    });

    mostrar();
  }

  /* Cuadrícula: 1, 2, 3 o 4 imágenes; si hay más, la cuarta muestra «+N». */
  function crearGrilla(urls) {
    inyectarEstilos();
    const total = urls.length;
    const visibles = Math.min(total, 4);

    const grilla = document.createElement("div");
    grilla.className = "gal-grilla gal-n" + visibles;

    for (let i = 0; i < visibles; i++) {
      const celda = document.createElement("button");
      celda.type = "button";
      celda.className = "gal-celda";
      celda.setAttribute("aria-label", "Ver imagen " + (i + 1) + " de " + total);

      const imagen = document.createElement("img");
      imagen.src = urls[i];
      imagen.alt = "Imagen de la publicación";
      imagen.loading = "lazy";
      celda.appendChild(imagen);

      if (i === 3 && total > 4) {
        const mas = document.createElement("span");
        mas.className = "gal-mas";
        mas.textContent = "+" + (total - 4);
        celda.appendChild(mas);
      }

      celda.addEventListener("click", function (evento) {
        evento.preventDefault();
        evento.stopPropagation();
        abrirVisor(urls, i);
      });

      grilla.appendChild(celda);
    }

    return grilla;
  }

  window.YW_GALERIA = { imagenesDe: imagenesDe, crearGrilla: crearGrilla, abrirVisor: abrirVisor };
})();
      
