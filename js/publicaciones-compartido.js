(function () {
function icono(ruta) {
  return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ruta + "</svg>";
}

function fechaRelativa(iso) {
  const segundos = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (segundos < 60) return "ahora";
  if (segundos < 3600) return "hace " + Math.floor(segundos / 60) + " min";
  if (segundos < 86400) return "hace " + Math.floor(segundos / 3600) + " h";
  if (segundos < 604800) return "hace " + Math.floor(segundos / 86400) + " d";
  return new Date(iso).toLocaleDateString("es");
}

async function borrarArchivo(bucket, direccion) {
  if (!direccion) return;
  const partes = direccion.split("/" + bucket + "/");
  if (partes.length !== 2) return;
  await supabaseClient.storage.from(bucket).remove([decodeURIComponent(partes[1])]);
}

function crearBotonAccion(clase, iconoHtml, cantidad, etiqueta) {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "accion " + clase;
  boton.setAttribute("aria-label", etiqueta);
  boton.innerHTML = iconoHtml + '<span class="accion-num"></span>';
  boton.querySelector(".accion-num").textContent = cantidad;
  return boton;
}

function crearBloqueRecomendacion(post) {
  const enlazada = !!post.recomendacion_id;
  const bloque = document.createElement(enlazada ? "a" : "div");
  bloque.className = "rec-tarjeta";

  if (enlazada) {
    bloque.href = "recomendacion.html?id=" + encodeURIComponent(post.recomendacion_id);
    bloque.style.color = "inherit";
    bloque.style.textDecoration = "none";
  }

  if (post.rec_portada_url) {
    const portada = document.createElement("img");
    portada.className = "rec-portada";
    portada.src = post.rec_portada_url;
    portada.alt = "Portada de " + post.rec_titulo;
    portada.loading = "lazy";
    bloque.appendChild(portada);
  }

  const info = document.createElement("div");
  info.className = "rec-info";

  const etiqueta = document.createElement("span");
  etiqueta.className = "rec-etiqueta";
  etiqueta.textContent = "RECOMENDACIÓN";

  const titulo = document.createElement("p");
  titulo.className = "rec-titulo-texto";
  titulo.textContent = post.rec_titulo;

  const autor = document.createElement("p");
  autor.className = "rec-autor";
  autor.textContent = "de " + post.rec_autor;

  const sinopsis = document.createElement("p");
  sinopsis.className = "rec-sinopsis";
  sinopsis.textContent = post.rec_sinopsis;

  const generos = document.createElement("div");
  generos.className = "rec-generos";
  (post.rec_generos || []).forEach(function (genero) {
    const chip = document.createElement("span");
    chip.className = "rec-genero";
    chip.textContent = genero;
    generos.appendChild(chip);
  });

  info.appendChild(etiqueta);
  info.appendChild(titulo);
  info.appendChild(autor);
  info.appendChild(sinopsis);
  info.appendChild(generos);

  if (enlazada) {
    const ver = document.createElement("p");
    ver.className = "rec-autor";
    ver.style.color = "var(--violeta-texto)";
    ver.style.fontWeight = "700";
    ver.textContent = "Ver y calificar →";
    info.appendChild(ver);
  }

  bloque.appendChild(info);

  return bloque;
}
window.YW_PUBLICACIONES = Object.freeze({icono, fechaRelativa, borrarArchivo, crearBotonAccion, crearBloqueRecomendacion});
})();
