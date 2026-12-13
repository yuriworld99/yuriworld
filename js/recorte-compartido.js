/* Motor compartido de recorte; conserva las geometrías de cada editor. */
(function () {
  "use strict";
  function crear(iw, ih, img, escenario, rango) {
    let fw, fh, fx, fy, escMin, s, tx, ty;
        function limitar() {
          tx = Math.min(fx, Math.max(fx + fw - iw * s, tx));
          ty = Math.min(fy, Math.max(fy + fh - ih * s, ty));
        }

        function pintar() {
          img.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + s + ")";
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


    function disponer(x,y,w,h) {
      fx=x; fy=y; fw=w; fh=h;
      escMin=Math.max(fw/iw,fh/ih); s=escMin;
      tx=fx+(fw-iw*s)/2; ty=fy+(fh-ih*s)/2;
      rango.value="1"; limitar(); pintar();
    }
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


    function region() {
      const sw=fw/s, sh=fh/s;
      return {sw,sh,sx:Math.max(0,Math.min(iw-sw,(fx-tx)/s)),sy:Math.max(0,Math.min(ih-sh,(fy-ty)/s))};
    }
    return {disponer,region};
  }
  function exportar(img, region, ancho, alto, calidad, callback) {
    const {sx,sy,sw,sh}=region;
    const lienzo=document.createElement("canvas");
    lienzo.width=ancho; lienzo.height=alto;
    const contexto=lienzo.getContext("2d");
    contexto.fillStyle="#ffffff"; contexto.fillRect(0,0,ancho,alto);
    contexto.imageSmoothingQuality="high";
    contexto.drawImage(img,sx,sy,sw,sh,0,0,ancho,alto);
    lienzo.toBlob(callback,"image/jpeg",calidad);
  }
  window.YW_RECORTE_MOTOR={crear,exportar};
})();
