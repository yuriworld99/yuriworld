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
function configurarMeGusta(boton, post, activoInicial, obtenerSesion, avisar) {
  let activo = activoInicial;
  let cantidad = Number(post.me_gusta);
  let ocupado = false;
  const numero = boton.querySelector(".accion-num");

  function pintar() {
    boton.classList.toggle("activa", activo);
    boton.setAttribute("aria-pressed", activo ? "true" : "false");
    numero.textContent = cantidad;
  }

  pintar();

  boton.addEventListener("click", async function () {
    const sesion = obtenerSesion();
    if (!sesion) {
      avisar("Iniciá sesión para dar Me gusta.");
      return;
    }
    if (ocupado) return;
    ocupado = true;

    if (activo) {
      const { error } = await supabaseClient
        .from("me_gusta")
        .delete()
        .eq("publicacion_id", post.id)
        .eq("user_id", sesion.user.id);
      if (error) {
        avisar("No se pudo quitar el Me gusta.");
      } else {
        activo = false;
        cantidad = Math.max(0, cantidad - 1);
      }
    } else {
      const { error } = await supabaseClient
        .from("me_gusta")
        .insert({ publicacion_id: post.id });
      if (!error) {
        activo = true;
        cantidad += 1;
      } else if (error.code === "23505") {
        activo = true;
      } else {
        avisar("No se pudo dar Me gusta.");
      }
    }

    pintar();
    ocupado = false;
  });
}

function configurarRepost(boton, post, activoInicial, obtenerSesion, avisar, alCambiar) {
  let activo = activoInicial;
  let cantidad = Number(post.reposts);
  let ocupado = false;
  const numero = boton.querySelector(".accion-num");

  function pintar() {
    boton.classList.toggle("activa", activo);
    boton.setAttribute("aria-pressed", activo ? "true" : "false");
    numero.textContent = cantidad;
  }

  pintar();

  boton.addEventListener("click", async function () {
    const sesion = obtenerSesion();
    if (!sesion) {
      avisar("Iniciá sesión para repostear.");
      return;
    }
    if (ocupado) return;
    ocupado = true;
    let cambio = false;

    if (activo) {
      const { error } = await supabaseClient
        .from("publicaciones")
        .delete()
        .eq("repost_de", post.id)
        .eq("user_id", sesion.user.id);
      if (error) {
        avisar("No se pudo quitar el repost.");
      } else {
        activo = false;
        cantidad = Math.max(0, cantidad - 1);
        cambio = true;
      }
    } else {
      const { error } = await supabaseClient
        .from("publicaciones")
        .insert({ repost_de: post.id });
      if (!error) {
        activo = true;
        cantidad += 1;
        cambio = true;
      } else if (error.code === "23505") {
        activo = true;
      } else {
        avisar("No se pudo repostear.");
      }
    }

    pintar();
    ocupado = false;
    if (cambio && alCambiar) alCambiar();
  });
}
async function compartirPublicacion(id, avisar) {
  const direccion = new URL(
    "publicacion.html?id=" + encodeURIComponent(id),
    window.location.href
  ).href;

  if (navigator.share) {
    try {
      await navigator.share({ title: "YuriWorld", url: direccion });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }

  try {
    await navigator.clipboard.writeText(direccion);
    avisar("Enlace copiado.");
  } catch (error) {
    avisar("No se pudo copiar el enlace.");
  }
}

async function borrarPublicacion(post, avisar, alBorrar) {
  if (!confirm("¿Borrar esta publicación? También se borrarán sus comentarios, Me gusta y reposts.")) return;

  const { error } = await supabaseClient
    .from("publicaciones")
    .delete()
    .eq("id", post.id);

  if (error) {
    avisar("No se pudo borrar la publicación.");
    return;
  }

  const imagenesBorrar = window.YW_GALERIA ? window.YW_GALERIA.imagenesDe(post) : [post.imagen_url];
  for (const direccion of imagenesBorrar) {
    await borrarArchivo("muro", direccion);
  }
  if (!post.recomendacion_id) {
    await borrarArchivo("portadas", post.rec_portada_url);
  }
  alBorrar();
}

function cerrarMenus() {
  document.querySelectorAll(".post-menu").forEach(function (menu) {
    menu.hidden = true;
  });
}
  function avisarTexto(texto) {
    if (typeof avisar === "function") {
      avisar(texto);
    } else {
      alert(texto);
    }
  }

  function idDeTarjeta(tarjeta) {
    const enlace = tarjeta.querySelector('a.accion[href*="publicacion.html?id="]');
    if (!enlace) return null;
    const coincidencia = (enlace.getAttribute("href") || "").match(/id=([^&#]+)/);
    return coincidencia ? decodeURIComponent(coincidencia[1]) : null;
  }
window.YW_PUBLICACIONES = Object.freeze({avisarTexto, idDeTarjeta, icono, fechaRelativa, borrarArchivo, crearBotonAccion, crearBloqueRecomendacion, configurarMeGusta, configurarRepost, compartirPublicacion, borrarPublicacion, cerrarMenus});
})();
