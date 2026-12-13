(function () {
  const ROTULOS_AUTOR = { videojuegos: "Estudio: ", novelas_visuales: "Estudio: ", anime: "Estudio: ", peliculas: "Dirección: ", fanart: "Arte de " };

  function quitarTildes(texto) {
    return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function limpiarTexto(texto) {
    return texto.replace(/[,()%*\\"]/g, " ").trim();
  }

  function crearMensaje(texto) {
    const mensaje = document.createElement("p");
    mensaje.className = "ex-vacio";
    mensaje.textContent = texto;
    return mensaje;
  }

  function crearFilaObra(rec, resumen) {
    const enlace = document.createElement("a");
    enlace.className = "ex-obra";
    enlace.href = "recomendacion.html?id=" + encodeURIComponent(rec.id);

    const portada = document.createElement("img");
    portada.className = "ex-portada";
    portada.src = rec.portada_url;
    portada.alt = "Portada de " + rec.titulo;
    portada.loading = "lazy";

    const info = document.createElement("div");
    info.className = "ex-info";

    const titulo = document.createElement("p");
    titulo.className = "ex-obra-titulo";
    titulo.textContent = rec.titulo;

    const autor = document.createElement("p");
    autor.className = "ex-obra-datos";
    autor.textContent = (ROTULOS_AUTOR[rec.seccion] || "de ") + rec.autor;

    const estrellas = document.createElement("p");
    estrellas.className = "ex-obra-datos ex-estrellas";
    if (resumen) {
      estrellas.textContent =
        "★ " + resumen.promedio + " · " + resumen.cantidad +
        (resumen.cantidad === 1 ? " voto" : " votos");
    } else {
      estrellas.textContent = "☆ Sin calificaciones";
    }

    const generos = document.createElement("div");
    generos.className = "ex-generos";
    (rec.generos || []).slice(0, 3).forEach(function (genero) {
      const chip = document.createElement("span");
      chip.className = "ex-genero";
      chip.textContent = genero;
      generos.appendChild(chip);
    });

    info.appendChild(titulo);
    info.appendChild(autor);
    info.appendChild(estrellas);
    info.appendChild(generos);

    enlace.appendChild(portada);
    enlace.appendChild(info);
    return enlace;
  }

  window.YW_EXPLORAR = { quitarTildes, limpiarTexto, crearMensaje, crearFilaObra };
})();
