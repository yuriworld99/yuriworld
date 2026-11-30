/* Editor de imágenes con formatos (Original, 1:1, 4:3, 16:9, 3:4), mover y zoom. */
(function () {
  "use strict";

  const FORMATOS = [
    { clave: "original", etiqueta: "Original", relacion: null },
    { clave: "1:1", etiqueta: "1:1", relacion: 1 },
    { clave: "4:3", etiqueta: "4:3", relacion: 4 / 3 },
    { clave: "16:9", etiqueta: "16:9", relacion: 16 / 9 },
    { clave: "3:4", etiqueta: "3:4", relacion: 3 / 4 }
  ];

  const ICONO_VOLVER =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';

  function inyectarEstilos() {
    if (document.getElementById("estilos-recortador")) return;
    const estilo = document.createElement("style");
    estilo.id = "estilos-recortador";
    estilo.textContent = [
      ".rcp-pantalla { position: fixed; inset: 0; z-index: 320; display: flex; flex-direction: column; background: var(--superficie); color: var(--texto); }",
      ".rcp-barra { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: max(8px, env(safe-area-inset-top)) 14px 8px; border-bottom: 1px solid var(--borde-suave); }",
      ".rcp-volver { display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border: none; border-radius: 50%; background: none; color: var(--texto); cursor: pointer; }",
      ".rcp-barra h2 { flex: 1; margin: 0; font-size: 1.1rem; color: var(--texto); }",
      ".rcp-aplicar { padding: 8px 18px; border: none; border-radius: 999px; background: linear-gradient(90deg, var(--rosa), var(--violeta)); color: #ffffff; font: inherit; font-weight: 800; cursor: pointer; }",
      ".rcp-escenario { position: relative; flex: 1; overflow: hidden; background: var(--fondo-pagina); touch-action: none; user-select: none; -webkit-user-select: none; }",
      ".rcp-img { position: absolute; top: 0; left: 0; max-width: none; transform-origin: 0 0; pointer-events: none; -webkit-user-drag: none; }",
      ".rcp-marco { position: absolute; box-sizing: border-box; border: 2px solid rgba(255, 255, 255, 0.95); box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.58); pointer-events: none; background-image: linear-gradient(rgba(255,255,255,0.55), rgba(255,255,255,0.55)), linear-gradient(rgba(255,255,255,0.55), rgba(255,255,255,0.55)), linear-gradient(rgba(255,255,255,0.55), rgba(255,255,255,0.55)), linear-gradient(rgba(255,255,255,0.55), rgba(255,255,255,0.55)); background-repeat: no-repeat; background-size: 1px 100%, 1px 100%, 100% 1px, 100% 1px; background-position: 33.333% 0, 66.666% 0, 0 33.333%, 0 66.666%; }",
      ".rcp-formatos { display: flex; gap: 8px; padding: 10px 14px 0; overflow-x: auto; border-top: 1px solid var(--borde-suave); }",
      ".rcp-formato { flex: 0 0 auto; padding: 7px 14px; border: 2px solid var(--borde-medio); border-radius: 999px; background: transparent; color: var(--texto); font: inherit; font-size: 0.9rem; font-weight: 700; cursor: pointer; }",
      ".rcp-formato.activo { border-color: var(--violeta); background: var(--violeta); color: #ffffff; }",
      ".rcp-control { display: flex; align-items: center; gap: 12px; padding: 10px 18px max(14px, env(safe-area-inset-bottom)); color: var(--texto-suave); font-size: 0.9rem; }",
      ".rcp-control input { flex: 1; accent-color: var(--violeta); }"
    ].join("\n");
    document.head.appendChild(estilo);
  }

  /* Abre el editor con un archivo de imagen. Devuelve el Blob editado (JPG) o null si se cancela. */
  function abrir(archivo, opciones) {
    opciones = opciones || {};
    inyectarEstilos();

    return new Promise(function (resolver, rechazar) {
      const direccion = URL.createObjectURL(archivo);
      const imagen = new Image();

      imagen.onerror = function () {
        URL.revokeObjectURL(direccion);
        rechazar(new Error("No se pudo leer la imagen."));
      };

      imagen.onload = function () {
        const iw = imagen.naturalWidth;
        const ih = imagen.naturalHeight;
        if (!iw || !ih) {
          URL.revokeObjectURL(direccion);
          rechazar(new Error("No se pudo leer la imagen."));
          return;
        }

        const overflowOriginal = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        const pantalla = document.createElement("div");
        pantalla.className = "rcp-pantalla";
        pantalla.setAttribute("role", "dialog");
        pantalla.setAttribute("aria-modal", "true");

        const barra = document.createElement("div");
        barra.className = "rcp-barra";
        const botonVolver = document.createElement("button");
        botonVolver.type = "button";
        botonVolver.className = "rcp-volver";
        botonVolver.setAttribute("aria-label", "Cancelar");
        botonVolver.innerHTML = ICONO_VOLVER;
        const titulo = document.createElement("h2");
        titulo.textContent = opciones.titulo || "Editar imagen";
        const botonAplicar = document.createElement("button");
        botonAplicar.type = "button";
        botonAplicar.className = "rcp-aplicar";
        botonAplicar.textContent = "Aplicar";
        barra.appendChild(botonVolver);
        barra.appendChild(titulo);
        barra.appendChild(botonAplicar);

        const escenario = document.createElement("div");
        escenario.className = "rcp-escenario";
        const img = document.createElement("img");
        img.className = "rcp-img";
        img.alt = "";
        img.draggable = false;
        img.src = direccion;
        img.style.width = iw + "px";
        img.style.height = ih + "px";
        const marco = document.createElement("div");
        marco.className = "rcp-marco";
        escenario.appendChild(img);
        escenario.appendChild(marco);

        const filaFormatos = document.createElement("div");
        filaFormatos.className = "rcp-formatos";
        const botonesFormato = FORMATOS.map(function (formato) {
          const boton = document.createElement("button");
          boton.type = "button";
          boton.className = "rcp-formato" + (formato.clave === "original" ? " activo" : "");
          boton.textContent = formato.etiqueta;
          filaFormatos.appendChild(boton);
          return boton;
        });

        const control = document.createElement("div");
        control.className = "rcp-control";
        const textoZoom = document.createElement("span");
        textoZoom.textContent = "Zoom";
        const rango = document.createElement("input");
        rango.type = "range";
        rango.min = "1";
        rango.max = "4";
        rango.step = "0.01";
        rango.value = "1";
        rango.setAttribute("aria-label", "Zoom");
        control.appendChild(textoZoom);
        control.appendChild(rango);

        pantalla.appendChild(barra);
        pantalla.appendChild(escenario);
        pantalla.appendChild(filaFormatos);
        pantalla.appendChild(control);
        document.body.appendChild(pantalla);

        const area = escenario.getBoundingClientRect();
        const W = area.width;
        const H = area.height;

        let fw = 0;
        let fh = 0;
        let fx = 0;
        let fy = 0;
        let escMin = 1;
        let s = 1;
        let tx = 0;
        let ty = 0;

        function limitar() {
          tx = Math.min(fx, Math.max(fx + fw - iw * s, tx));
          ty = Math.min(fy, Math.max(fy + fh - ih * s, ty));
        }

        function pintar() {
          img.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + s + ")";
        }

        function disponer(relacion) {
          const r = relacion || iw / ih;
          const margen = 12;
          const maxW = Math.max(40, W - margen * 2);
          const maxH = Math.max(40, H - margen * 2);
          fw = maxW;
          fh = fw / r;
          if (fh > maxH) {
            fh = maxH;
            fw = fh * r;
          }
          fx = (W - fw) / 2;
          fy = (H - fh) / 2;
          marco.style.left = fx + "px";
          marco.style.top = fy + "px";
          marco.style.width = fw + "px";
          marco.style.height = fh + "px";

          escMin = Math.max(fw / iw, fh / ih);
          s = escMin;
          tx = fx + (fw - iw * s) / 2;
          ty = fy + (fh - ih * s) / 2;
          rango.value = "1";
          limitar();
          pintar();
        }

        function zoomA(nuevaEscala, cx, cy) {
          nuevaEscala = Math.min(escMin * 4, Math.max(escMin, nuevaEscala));
          const k = nuevaEscala / s;
          tx = cx - (cx - tx) * k;
          ty = cy - (cy - ty) * k;
          s = nuevaEscala;
          limitar();
          pintar();
          rango.value = String(s / escMin);
        }

        disponer(null);

        botonesFormato.forEach(function (boton, indice) {
          boton.addEventListener("click", function () {
            botonesFormato.forEach(function (otro) {
              otro.classList.toggle("activo", otro === boton);
            });
            disponer(FORMATOS[indice].relacion);
          });
        });

        // mover con un dedo, pellizcar con dos
        const punteros = new Map();
        let distanciaInicial = 1;
        let escalaInicial = 1;

        escenario.addEventListener("pointerdown", function (evento) {
          try { escenario.setPointerCapture(evento.pointerId); } catch (error) {}
          punteros.set(evento.pointerId, { x: evento.clientX, y: evento.clientY });
          if (punteros.size === 2) {
            const puntos = Array.from(punteros.values());
            distanciaInicial = Math.hypot(puntos[0].x - puntos[1].x, puntos[0].y - puntos[1].y) || 1;
            escalaInicial = s;
          }
        });

        escenario.addEventListener("pointermove", function (evento) {
          if (!punteros.has(evento.pointerId)) return;
          const previo = punteros.get(evento.pointerId);

          if (punteros.size === 1) {
            tx += evento.clientX - previo.x;
            ty += evento.clientY - previo.y;
            limitar();
            pintar();
            punteros.set(evento.pointerId, { x: evento.clientX, y: evento.clientY });
          } else if (punteros.size === 2) {
            punteros.set(evento.pointerId, { x: evento.clientX, y: evento.clientY });
            const puntos = Array.from(punteros.values());
            const distancia = Math.hypot(puntos[0].x - puntos[1].x, puntos[0].y - puntos[1].y);
            const rect = escenario.getBoundingClientRect();
            zoomA(
              escalaInicial * (distancia / distanciaInicial),
              (puntos[0].x + puntos[1].x) / 2 - rect.left,
              (puntos[0].y + puntos[1].y) / 2 - rect.top
            );
          }
        });

        function soltar(evento) {
          punteros.delete(evento.pointerId);
        }
        escenario.addEventListener("pointerup", soltar);
        escenario.addEventListener("pointercancel", soltar);

        escenario.addEventListener(
          "wheel",
          function (evento) {
            evento.preventDefault();
            const rect = escenario.getBoundingClientRect();
            zoomA(s * (evento.deltaY < 0 ? 1.08 : 1 / 1.08), evento.clientX - rect.left, evento.clientY - rect.top);
          },
          { passive: false }
        );

        rango.addEventListener("input", function () {
          zoomA(escMin * Number(rango.value), fx + fw / 2, fy + fh / 2);
        });

        function cerrar() {
          document.removeEventListener("keydown", alTeclear);
          pantalla.remove();
          document.body.style.overflow = overflowOriginal;
          URL.revokeObjectURL(direccion);
        }

        function alTeclear(evento) {
          if (evento.key === "Escape") {
            cerrar();
            resolver(null);
          }
        }
        document.addEventListener("keydown", alTeclear);

        botonVolver.addEventListener("click", function () {
          cerrar();
          resolver(null);
        });

        botonAplicar.addEventListener("click", function () {
          const sw = fw / s;
          const sh = fh / s;
          const sx = Math.max(0, Math.min(iw - sw, (fx - tx) / s));
          const sy = Math.max(0, Math.min(ih - sh, (fy - ty) / s));

          const maxLado = opciones.ladoMaximo || 1280;
          let ancho = Math.round(sw);
          let alto = Math.round(sh);
          const factor = Math.min(1, maxLado / Math.max(ancho, alto));
          ancho = Math.max(1, Math.round(ancho * factor));
          alto = Math.max(1, Math.round(alto * factor));

          const lienzo = document.createElement("canvas");
          lienzo.width = ancho;
          lienzo.height = alto;
          const contexto = lienzo.getContext("2d");
          contexto.fillStyle = "#ffffff";
          contexto.fillRect(0, 0, ancho, alto);
          contexto.imageSmoothingQuality = "high";
          contexto.drawImage(img, sx, sy, sw, sh, 0, 0, ancho, alto);

          lienzo.toBlob(
            function (blob) {
              cerrar();
              if (blob) resolver(blob);
              else rechazar(new Error("No se pudo procesar la imagen."));
            },
            "image/jpeg",
            opciones.calidad || 0.85
          );
        });
      };

      imagen.src = direccion;
    });
  }

  window.YW_RECORTE = { abrir: abrir };
})();
      
