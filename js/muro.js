const PAGINA = 20;
const COLORES_AVATAR = ["#e0529a", "#7b3fe4", "#c2418c", "#6a35c9", "#d94f8a", "#8a4fe8", "#b8387f", "#5d2fb8"];

function icono(ruta) {
  if (window.YW_SOCIAL_UI) return window.YW_SOCIAL_UI.icono(ruta);
  return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ruta + "</svg>";
}

const ICONOS = {
  comentario: icono('<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z"/>'),
  repost: icono('<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'),
  corazon: icono('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>'),
  compartir: icono('<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>'),
  puntos: icono('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>')
};

const aviso = document.getElementById("aviso-sesion");
const compositor = document.getElementById("compositor");
const avatarCompositor = document.getElementById("avatar-compositor");
const textoPublicacion = document.getElementById("texto-publicacion");
const contador = document.getElementById("contador");
const vistaImagen = document.getElementById("vista-imagen");
const imagenPrevia = document.getElementById("imagen-previa");
const quitarImagen = document.getElementById("quitar-imagen");
const archivoImagen = document.getElementById("archivo-imagen");
const botonImagen = document.getElementById("boton-imagen");
const botonRecomendacion = document.getElementById("boton-recomendacion");
const panelRecomendacion = document.getElementById("panel-recomendacion");
const recPortada = document.getElementById("rec-portada");
const portadaPrevia = document.getElementById("portada-previa");
const mensajeCompositor = document.getElementById("mensaje-compositor");
const botonPublicar = document.getElementById("boton-publicar");
const lista = document.getElementById("muro-lista");
const botonCargarMas = document.getElementById("cargar-mas");
const avisoFlotante = document.getElementById("aviso-flotante");

// Lo que había en la comunidad cuando te fuiste (solo si volvés con "atrás").
const memoriaComunidad = window.YW_MEMORIA ? window.YW_MEMORIA.leer("comunidad") : null;

let sesion = null;
let adjuntos = [];
let contadorAdjuntos = 0;
let procesandoAdjuntos = false;
let portadaAdjunta = null;
let cantidadVisible =
  memoriaComunidad && Number(memoriaComunidad.cantidad) > PAGINA
    ? Math.min(Number(memoriaComunidad.cantidad), 300)
    : PAGINA;
let temporizadorAviso = null;
let soloRecomendaciones = !!(memoriaComunidad && memoriaComunidad.soloRecs);

function avisar(texto) {
  if (window.YW_SOCIAL_UI && typeof window.YW_SOCIAL_UI.avisar === "function") return temporizadorAviso = window.YW_SOCIAL_UI.avisar(texto, avisoFlotante, temporizadorAviso);
  avisoFlotante.textContent = texto;
  avisoFlotante.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(function () {
    avisoFlotante.hidden = true;
  }, 3000);
}

function mostrarMensaje(texto, tipo) {
  mensajeCompositor.textContent = texto;
  mensajeCompositor.className = "muro-mensaje " + tipo;
}

function colorDe(texto) {
  if (window.YW_SOCIAL_UI) return window.YW_SOCIAL_UI.colorDe(texto);
  let valor = 0;
  for (let i = 0; i < texto.length; i++) {
    valor = (valor * 31 + texto.charCodeAt(i)) >>> 0;
  }
  return COLORES_AVATAR[valor % COLORES_AVATAR.length];
}

function crearAvatar(nombre, userId) {
  const elemento = document.createElement(userId ? "a" : "div");
  elemento.className = "avatar";
  elemento.style.background = colorDe(nombre);
  elemento.textContent = nombre.charAt(0).toUpperCase();
  if (userId) {
    elemento.href = "perfil.html?id=" + encodeURIComponent(userId);
    elemento.setAttribute("aria-label", "Perfil de " + nombre);
  }
  return elemento;
}

function fechaRelativa(iso) {
  if (window.YW_SOCIAL_UI) return window.YW_SOCIAL_UI.fechaRelativa(iso);
  const segundos = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (segundos < 60) return "ahora";
  if (segundos < 3600) return "hace " + Math.floor(segundos / 60) + " min";
  if (segundos < 86400) return "hace " + Math.floor(segundos / 3600) + " h";
  if (segundos < 604800) return "hace " + Math.floor(segundos / 86400) + " d";
  return new Date(iso).toLocaleDateString("es");
}

function comprimirImagen(archivo) {
  return new Promise(function (resolver, rechazar) {
    const direccion = URL.createObjectURL(archivo);
    const imagen = new Image();
    imagen.onload = function () {
      URL.revokeObjectURL(direccion);
      const ladoMaximo = 1280;
      const escala = Math.min(1, ladoMaximo / Math.max(imagen.width, imagen.height));
      const ancho = Math.round(imagen.width * escala);
      const alto = Math.round(imagen.height * escala);
      const lienzo = document.createElement("canvas");
      lienzo.width = ancho;
      lienzo.height = alto;
      const contexto = lienzo.getContext("2d");
      contexto.fillStyle = "#ffffff";
      contexto.fillRect(0, 0, ancho, alto);
      contexto.drawImage(imagen, 0, 0, ancho, alto);
      lienzo.toBlob(function (blob) {
        if (blob) resolver(blob);
        else rechazar(new Error("No se pudo procesar la imagen."));
      }, "image/jpeg", 0.85);
    };
    imagen.onerror = function () {
      URL.revokeObjectURL(direccion);
      rechazar(new Error("No se pudo leer la imagen."));
    };
    imagen.src = direccion;
  });
}

async function prepararImagen(archivo) {
  if (!archivo.type.startsWith("image/")) {
    throw new Error("El archivo tiene que ser una imagen.");
  }
  const blob = await comprimirImagen(archivo);
  if (blob.size > 2 * 1024 * 1024) {
    throw new Error("La imagen sigue pesando más de 2 MB. Elegí otra.");
  }
  return blob;
}

async function subirArchivo(bucket, blob, registro, extension) {
  const ext = extension === "gif" ? "gif" : "jpg";
  const tipoMime = ext === "gif" ? "image/gif" : "image/jpeg";
  const ruta =
    sesion.user.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
  const workerSubida = "https://subir-img.yuriworld-avisos.workers.dev";
  const publicoR2 = "https://img.yuriworld.org/";
  try {
    const { data: actual } = await supabaseClient.auth.getSession();
    const token = actual.session ? actual.session.access_token : sesion.access_token;
    const respuesta = await fetch(workerSubida + "/" + bucket + "/" + ruta, {
      method: "PUT",
      headers: { Authorization: "Bearer " + token, "Content-Type": tipoMime },
      body: blob
    });
    if (!respuesta.ok) throw new Error("Worker " + respuesta.status);
    return publicoR2 + bucket + "/" + ruta;
  } catch (error) {
    console.warn("Subida a R2 falló, uso Supabase:", error);
    return subirArchivoSupabase(bucket, blob, registro, ext);
  }
}

async function subirArchivoSupabase(bucket, blob, registro, extension) {
  const ext = extension === "gif" ? "gif" : "jpg";
  const ruta =
    sesion.user.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
  const { error } = await supabaseClient.storage
    .from(bucket)
    .upload(ruta, blob, { contentType: ext === "gif" ? "image/gif" : "image/jpeg", cacheControl: "31536000" });
  if (error) throw error;
  registro.push({ bucket: bucket, ruta: ruta });
  return supabaseClient.storage.from(bucket).getPublicUrl(ruta).data.publicUrl;
}

async function borrarArchivo(bucket, direccion) {
  if (window.YW_SOCIAL_UI && typeof window.YW_SOCIAL_UI.borrarArchivo === "function") return window.YW_SOCIAL_UI.borrarArchivo(bucket, direccion, supabaseClient);
  if (!direccion) return;
  const partes = direccion.split("/" + bucket + "/");
  if (partes.length !== 2) return;
  await supabaseClient.storage.from(bucket).remove([decodeURIComponent(partes[1])]);
}

function actualizarBotones() {
  const llenos = adjuntos.length >= MAX_ADJUNTOS;
  botonImagen.disabled = !panelRecomendacion.hidden || llenos;
  botonGif.disabled = !panelRecomendacion.hidden || llenos;
  botonRecomendacion.disabled = adjuntos.length > 0;
  botonRecomendacion.classList.toggle("activo", !panelRecomendacion.hidden);
}

function limpiarRecomendacion() {
  document.getElementById("rec-titulo").value = "";
  document.getElementById("rec-autor").value = "";
  document.getElementById("rec-sinopsis").value = "";
  document.querySelectorAll('input[name="genero"]').forEach(function (casilla) {
    casilla.checked = false;
  });
  recPortada.value = "";
  portadaAdjunta = null;
  portadaPrevia.hidden = true;
  panelRecomendacion.hidden = true;
}

function limpiarCompositor() {
  textoPublicacion.value = "";
  contador.textContent = "0/500";
  adjuntos.forEach(function (item) {
    if (item.tipo !== "giphy" && item.vista) URL.revokeObjectURL(item.vista);
  });
  adjuntos = [];
  pintarAdjuntos();
  limpiarRecomendacion();
  actualizarBotones();
}

function crearBotonAccion(clase, iconoHtml, cantidad, etiqueta) {
  if (window.YW_SOCIAL_UI) return window.YW_SOCIAL_UI.crearBotonAccion(clase, iconoHtml, cantidad, etiqueta);
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "accion " + clase;
  boton.setAttribute("aria-label", etiqueta);
  boton.innerHTML = iconoHtml + '<span class="accion-num"></span>';
  boton.querySelector(".accion-num").textContent = cantidad;
  return boton;
}

function configurarMeGusta(boton, post, contexto) {
  if (window.YW_SOCIAL_UI && typeof window.YW_SOCIAL_UI.configurarMeGusta === "function") return window.YW_SOCIAL_UI.configurarMeGusta(boton, post, contexto, () => sesion, supabaseClient, avisar);
  let activo = contexto.megusta.has(post.id);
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

function configurarRepost(boton, post, contexto) {
  let activo = contexto.reposteados.has(post.id);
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
    if (cambio) cargarMuro();
  });
}

async function compartirPublicacion(id) {
  if (window.YW_SOCIAL_UI && typeof window.YW_SOCIAL_UI.compartirPublicacion === "function") return window.YW_SOCIAL_UI.compartirPublicacion(id, avisar);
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

async function borrarPublicacion(post) {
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
  avisar("Publicación borrada.");
  cargarMuro();
}

function cerrarMenus() {
  if (window.YW_SOCIAL_UI && typeof window.YW_SOCIAL_UI.cerrarMenus === "function") return window.YW_SOCIAL_UI.cerrarMenus();
  document.querySelectorAll(".post-menu").forEach(function (menu) {
    menu.hidden = true;
  });
}

document.addEventListener("click", cerrarMenus);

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

function crearPost(item, contexto) {
  const esRepost = !!item.repost_de;
  const post = esRepost ? contexto.originales[item.repost_de] : item;
  if (!post) return null;

  const tarjeta = document.createElement("article");
  tarjeta.className = "post";

  if (esRepost) {
    const linea = document.createElement("p");
    linea.className = "post-repost";
    linea.innerHTML = ICONOS.repost;
    const quien = contexto.perfiles[item.user_id] || "usuario";
    const texto = document.createElement("span");
    texto.textContent =
      sesion && item.user_id === sesion.user.id ? "Reposteaste" : quien + " reposteó";
    linea.appendChild(texto);
    tarjeta.appendChild(linea);
  }

  const nombre = contexto.perfiles[post.user_id] || "usuario";

  const fila = document.createElement("div");
  fila.className = "post-fila";
  fila.appendChild(crearAvatar(nombre, post.user_id));

  const cuerpo = document.createElement("div");
  cuerpo.className = "post-cuerpo";

  const cabecera = document.createElement("div");
  cabecera.className = "post-cabecera";

  const enlaceNombre = document.createElement("a");
  enlaceNombre.className = "post-nombre";
  enlaceNombre.href = "perfil.html?id=" + encodeURIComponent(post.user_id);
  enlaceNombre.textContent = nombre;

  const fecha = document.createElement("span");
  fecha.className = "post-fecha";
  fecha.textContent = fechaRelativa(post.created_at);
  fecha.title = new Date(post.created_at).toLocaleString("es");

  cabecera.appendChild(enlaceNombre);
  cabecera.appendChild(fecha);

  if (!esRepost && sesion && post.user_id === sesion.user.id) {
    const botonMenu = document.createElement("button");
    botonMenu.type = "button";
    botonMenu.className = "post-menu-boton";
    botonMenu.setAttribute("aria-label", "Más opciones");
    botonMenu.innerHTML = ICONOS.puntos;

    const menu = document.createElement("div");
    menu.className = "post-menu";
    menu.hidden = true;

    const borrar = document.createElement("button");
    borrar.type = "button";
    borrar.textContent = "Borrar publicación";
    borrar.addEventListener("click", function () {
      menu.hidden = true;
      borrarPublicacion(post);
    });
    menu.appendChild(borrar);

    botonMenu.addEventListener("click", function (evento) {
      evento.stopPropagation();
      const estabaAbierto = !menu.hidden;
      cerrarMenus();
      menu.hidden = estabaAbierto;
    });

    cabecera.appendChild(botonMenu);
    cabecera.appendChild(menu);
  }

  cuerpo.appendChild(cabecera);

  if (post.titulo) {
    const titulo = document.createElement("p");
    titulo.className = "post-titulo";
    titulo.textContent = post.titulo;
    cuerpo.appendChild(titulo);
  }

  if (post.contenido) {
    const texto = document.createElement("p");
    texto.className = "post-texto";
    texto.textContent = post.contenido;
    cuerpo.appendChild(texto);
  }

  const imagenesPost = window.YW_GALERIA
    ? window.YW_GALERIA.imagenesDe(post)
    : post.imagen_url
      ? [post.imagen_url]
      : [];
  if (imagenesPost.length > 0) {
    if (window.YW_GALERIA) {
      cuerpo.appendChild(window.YW_GALERIA.crearGrilla(imagenesPost));
    } else {
      const enlaceImagen = document.createElement("a");
      enlaceImagen.className = "post-imagen";
      enlaceImagen.href = imagenesPost[0];
      enlaceImagen.target = "_blank";
      enlaceImagen.rel = "noopener";
      const imagen = document.createElement("img");
      imagen.src = imagenesPost[0];
      imagen.alt = "Imagen de la publicación";
      imagen.loading = "lazy";
      enlaceImagen.appendChild(imagen);
      cuerpo.appendChild(enlaceImagen);
    }
  }

  if (post.rec_titulo) {
    cuerpo.appendChild(crearBloqueRecomendacion(post));
  }

  const acciones = document.createElement("div");
  acciones.className = "post-acciones";

  const comentar = document.createElement("a");
  comentar.className = "accion";
  comentar.href = "publicacion.html?id=" + encodeURIComponent(post.id);
  comentar.setAttribute("aria-label", "Comentarios");
  comentar.innerHTML = ICONOS.comentario + '<span class="accion-num"></span>';
  comentar.querySelector(".accion-num").textContent = Number(post.comentarios);

  const botonRepost = crearBotonAccion("repost", ICONOS.repost, Number(post.reposts), "Repostear");
  const botonMeGusta = crearBotonAccion("me-gusta", ICONOS.corazon, Number(post.me_gusta), "Me gusta");
  const botonCompartir = crearBotonAccion("compartir", ICONOS.compartir, "", "Compartir");

  configurarRepost(botonRepost, post, contexto);
  configurarMeGusta(botonMeGusta, post, contexto);
  botonCompartir.addEventListener("click", function () {
    compartirPublicacion(post.id);
  });

  acciones.appendChild(comentar);
  acciones.appendChild(botonRepost);
  acciones.appendChild(botonMeGusta);
  acciones.appendChild(botonCompartir);

  cuerpo.appendChild(acciones);
  fila.appendChild(cuerpo);
  tarjeta.appendChild(fila);

  return tarjeta;
}

async function cargarMuro() {
  let consulta = supabaseClient.from("muro_publicaciones").select("*");

  if (soloRecomendaciones) {
    consulta = consulta.not("rec_titulo", "is", null).is("repost_de", null);
  }

  const { data: items, error } = await consulta
    .order("created_at", { ascending: false })
    .range(0, cantidadVisible - 1);

  if (error) {
    lista.textContent = "No se pudieron cargar las publicaciones.";
    botonCargarMas.hidden = true;
    return;
  }

  if (items.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "muro-vacio";
    vacio.textContent = soloRecomendaciones
      ? "Todavía no hay recomendaciones en la comunidad."
      : "Todavía no hay publicaciones. ¡Sé la primera persona en publicar!";
    lista.replaceChildren(vacio);
    botonCargarMas.hidden = true;
    return;
  }

  const originales = {};
  items.forEach(function (item) {
    originales[item.id] = item;
  });

  const faltantes = [];
  items.forEach(function (item) {
    if (item.repost_de && !originales[item.repost_de] && !faltantes.includes(item.repost_de)) {
      faltantes.push(item.repost_de);
    }
  });

  if (faltantes.length > 0) {
    const { data: extra } = await supabaseClient
      .from("muro_publicaciones")
      .select("*")
      .in("id", faltantes);
    (extra || []).forEach(function (original) {
      originales[original.id] = original;
    });
  }

  const idsUsuarios = [];
  function sumarUsuario(id) {
    if (id && !idsUsuarios.includes(id)) idsUsuarios.push(id);
  }
  items.forEach(function (item) {
    sumarUsuario(item.user_id);
    if (item.repost_de && originales[item.repost_de]) {
      sumarUsuario(originales[item.repost_de].user_id);
    }
  });

  const perfiles = {};
  const { data: filasPerfiles } = await supabaseClient
    .from("profiles")
    .select("id, username, nombre_visible")
    .in("id", idsUsuarios);
  (filasPerfiles || []).forEach(function (perfil) {
    perfiles[perfil.id] = perfil.nombre_visible || perfil.username;
  });

  const idsPosts = [];
  items.forEach(function (item) {
    const id = item.repost_de ? item.repost_de : item.id;
    if (!idsPosts.includes(id)) idsPosts.push(id);
  });

  const megusta = new Set();
  const reposteados = new Set();

  if (sesion && idsPosts.length > 0) {
    const { data: misMeGusta } = await supabaseClient
      .from("me_gusta")
      .select("publicacion_id")
      .eq("user_id", sesion.user.id)
      .in("publicacion_id", idsPosts);
    (misMeGusta || []).forEach(function (fila) {
      megusta.add(fila.publicacion_id);
    });

    const { data: misReposts } = await supabaseClient
      .from("publicaciones")
      .select("repost_de")
      .eq("user_id", sesion.user.id)
      .in("repost_de", idsPosts);
    (misReposts || []).forEach(function (fila) {
      reposteados.add(fila.repost_de);
    });
  }

  const contexto = {
    originales: originales,
    perfiles: perfiles,
    megusta: megusta,
    reposteados: reposteados
  };

  const fragmento = document.createDocumentFragment();
  items.forEach(function (item) {
    const tarjeta = crearPost(item, contexto);
    if (tarjeta) fragmento.appendChild(tarjeta);
  });

  lista.replaceChildren(fragmento);
  botonCargarMas.hidden = items.length < cantidadVisible;
}

textoPublicacion.addEventListener("input", function () {
  contador.textContent = textoPublicacion.value.length + "/500";
});

botonImagen.addEventListener("click", function () {
  archivoImagen.click();
});

/* ---------- Imágenes y GIFs de la publicación (hasta 20) ---------- */
const MAX_ADJUNTOS = 20;
const LIMITE_GIF = 5 * 1024 * 1024;

(function () {
  const estilo = document.createElement("style");
  estilo.textContent = [
    ".adjuntos { display: flex; gap: 8px; margin: 10px 0 0 56px; padding-bottom: 4px; overflow-x: auto; }",
    ".adjunto { position: relative; flex: 0 0 auto; width: 88px; height: 88px; overflow: hidden; border-radius: 12px; background: var(--borde-suave); }",
    ".adjunto img { display: block; width: 100%; height: 100%; object-fit: cover; }",
    ".adjunto button { position: absolute; top: 4px; display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0; border: none; border-radius: 50%; background: rgba(15, 10, 25, 0.72); color: #ffffff; font-size: 13px; cursor: pointer; }",
    ".adjunto .adjunto-quitar { right: 4px; }",
    ".adjunto .adjunto-editar { left: 4px; }",
    ".adjunto-gif { position: absolute; bottom: 4px; left: 4px; padding: 1px 6px; border-radius: 6px; background: rgba(15, 10, 25, 0.72); color: #ffffff; font-size: 0.7rem; font-weight: 800; }",
    ".adjuntos-total { margin: 4px 0 0 56px; color: var(--texto-suave); font-size: 0.8rem; }"
  ].join("\n");
  document.head.appendChild(estilo);
})();

const barraAdjuntos = document.createElement("div");
barraAdjuntos.className = "adjuntos";
barraAdjuntos.hidden = true;
const totalAdjuntos = document.createElement("p");
totalAdjuntos.className = "adjuntos-total";
totalAdjuntos.hidden = true;
vistaImagen.hidden = true;
vistaImagen.insertAdjacentElement("afterend", totalAdjuntos);
vistaImagen.insertAdjacentElement("afterend", barraAdjuntos);
archivoImagen.multiple = true;

const botonGif = document.createElement("button");
botonGif.type = "button";
botonGif.className = "icono-boton";
botonGif.setAttribute("aria-label", "Agregar un GIF");
botonGif.innerHTML = '<span style="font-size:0.8rem;font-weight:800;letter-spacing:0.02em">GIF</span>';
botonRecomendacion.insertAdjacentElement("beforebegin", botonGif);

function pintarAdjuntos() {
  barraAdjuntos.replaceChildren();
  barraAdjuntos.hidden = adjuntos.length === 0;
  totalAdjuntos.hidden = adjuntos.length === 0;
  totalAdjuntos.textContent = adjuntos.length + "/" + MAX_ADJUNTOS;

  adjuntos.forEach(function (item) {
    const celda = document.createElement("div");
    celda.className = "adjunto";

    const imagen = document.createElement("img");
    imagen.src = item.vista;
    imagen.alt = "";
    celda.appendChild(imagen);

    const quitar = document.createElement("button");
    quitar.type = "button";
    quitar.className = "adjunto-quitar";
    quitar.setAttribute("aria-label", "Quitar");
    quitar.textContent = "✕";
    quitar.addEventListener("click", function () {
      quitarAdjunto(item);
    });
    celda.appendChild(quitar);

    if (item.tipo === "imagen") {
      const editar = document.createElement("button");
      editar.type = "button";
      editar.className = "adjunto-editar";
      editar.setAttribute("aria-label", "Editar la imagen");
      editar.textContent = "✎";
      editar.addEventListener("click", function () {
        editarAdjunto(item);
      });
      celda.appendChild(editar);
    } else {
      const etiqueta = document.createElement("span");
      etiqueta.className = "adjunto-gif";
      etiqueta.textContent = "GIF";
      celda.appendChild(etiqueta);
    }

    barraAdjuntos.appendChild(celda);
  });

  actualizarBotones();
}

function quitarAdjunto(item) {
  if (item.tipo !== "giphy" && item.vista) URL.revokeObjectURL(item.vista);
  adjuntos = adjuntos.filter(function (otro) {
    return otro !== item;
  });
  pintarAdjuntos();
}

async function crearAdjunto(archivo) {
  if (!archivo.type.startsWith("image/")) {
    throw new Error("El archivo tiene que ser una imagen.");
  }

  // Los GIF se suben tal cual, para que no pierdan la animación.
  if (archivo.type === "image/gif") {
    if (archivo.size > LIMITE_GIF) {
      throw new Error("El GIF pesa más de 5 MB. Elegí uno más liviano.");
    }
    contadorAdjuntos += 1;
    return { id: contadorAdjuntos, tipo: "gif", blob: archivo, original: null, vista: URL.createObjectURL(archivo) };
  }

  const blob = await prepararImagen(archivo);
  contadorAdjuntos += 1;
  return { id: contadorAdjuntos, tipo: "imagen", blob: blob, original: archivo, vista: URL.createObjectURL(blob) };
}

async function editarAdjunto(item) {
  if (!window.YW_RECORTE || !item.original) {
    avisar("El editor de imágenes no está disponible.");
    return;
  }
  try {
    const blob = await window.YW_RECORTE.abrir(item.original, { titulo: "Editar imagen" });
    if (!blob) return;
    if (blob.size > 2 * 1024 * 1024) {
      throw new Error("La imagen sigue pesando más de 2 MB. Probá con un formato más chico.");
    }
    URL.revokeObjectURL(item.vista);
    item.blob = blob;
    item.vista = URL.createObjectURL(blob);
    mostrarMensaje("", "");
    pintarAdjuntos();
  } catch (error) {
    mostrarMensaje(error.message || "No se pudo editar la imagen.", "error");
  }
}

archivoImagen.addEventListener("change", async function () {
  const archivos = Array.from(archivoImagen.files || []);
  archivoImagen.value = "";
  if (archivos.length === 0) return;

  const lugar = MAX_ADJUNTOS - adjuntos.length;
  if (lugar <= 0) {
    mostrarMensaje("Podés adjuntar hasta " + MAX_ADJUNTOS + " imágenes.", "error");
    return;
  }

  const aProcesar = archivos.slice(0, lugar);
  let primerError = "";
  procesandoAdjuntos = true;

  for (let i = 0; i < aProcesar.length; i++) {
    mostrarMensaje("Preparando " + (i + 1) + " de " + aProcesar.length + "...", "");
    try {
      adjuntos.push(await crearAdjunto(aProcesar[i]));
    } catch (error) {
      if (!primerError) primerError = error.message;
    }
  }

  procesandoAdjuntos = false;
  pintarAdjuntos();

  if (primerError) {
    mostrarMensaje(primerError, "error");
  } else if (archivos.length > lugar) {
    mostrarMensaje("Solo entran " + lugar + " más (el máximo es " + MAX_ADJUNTOS + "). Agregué las primeras.", "error");
  } else {
    mostrarMensaje("", "");
  }
});

botonGif.addEventListener("click", async function () {
  if (!window.YW_GIF) {
    avisar("El buscador de GIFs no está disponible.");
    return;
  }
  if (adjuntos.length >= MAX_ADJUNTOS) {
    mostrarMensaje("Podés adjuntar hasta " + MAX_ADJUNTOS + " imágenes.", "error");
    return;
  }
  const elegido = await window.YW_GIF.elegir();
  if (!elegido) return;
  contadorAdjuntos += 1;
  adjuntos.push({
    id: contadorAdjuntos,
    tipo: "giphy",
    blob: null,
    original: null,
    vista: elegido.vista || elegido.url,
    url: elegido.url
  });
  mostrarMensaje("", "");
  pintarAdjuntos();
});

/* Sube todas las imágenes (de a 3 a la vez). Los GIF de GIPHY no se suben: se guarda el enlace. */
async function subirAdjuntos(registro) {
  const urls = new Array(adjuntos.length);
  let siguiente = 0;
  let hechos = 0;
  let fallo = null;

  async function trabajador() {
    while (!fallo) {
      const i = siguiente;
      siguiente += 1;
      if (i >= adjuntos.length) return;
      const item = adjuntos[i];
      try {
        if (item.tipo === "giphy") {
          urls[i] = item.url;
        } else {
          urls[i] = await subirArchivo("muro", item.blob, registro, item.tipo === "gif" ? "gif" : "jpg");
        }
        hechos += 1;
        mostrarMensaje("Subiendo " + hechos + " de " + adjuntos.length + "...", "");
      } catch (error) {
        fallo = error;
      }
    }
  }

  await Promise.all([trabajador(), trabajador(), trabajador()]);
  if (fallo) throw fallo;
  return urls;
}

botonRecomendacion.addEventListener("click", function () {
  if (panelRecomendacion.hidden) {
    panelRecomendacion.hidden = false;
  } else {
    limpiarRecomendacion();
  }
  actualizarBotones();
});

recPortada.addEventListener("change", async function () {
  const archivo = recPortada.files[0];
  if (!archivo) {
    portadaAdjunta = null;
    portadaPrevia.hidden = true;
    return;
  }

  try {
    portadaAdjunta = await prepararImagen(archivo);
    portadaPrevia.src = URL.createObjectURL(portadaAdjunta);
    portadaPrevia.hidden = false;
    mostrarMensaje("", "");
  } catch (error) {
    portadaAdjunta = null;
    portadaPrevia.hidden = true;
    recPortada.value = "";
    mostrarMensaje(error.message, "error");
  }
});

botonPublicar.addEventListener("click", async function () {
  if (!sesion) return;
  if (procesandoAdjuntos) {
    mostrarMensaje("Esperá un momento: se están preparando las imágenes.", "error");
    return;
  }

  const texto = textoPublicacion.value.trim();
  const conRecomendacion = !panelRecomendacion.hidden;

  let recTitulo = "";
  let recAutor = "";
  let recSinopsis = "";
  let recGeneros = [];

  if (conRecomendacion) {
    recTitulo = document.getElementById("rec-titulo").value.trim();
    recAutor = document.getElementById("rec-autor").value.trim();
    recSinopsis = document.getElementById("rec-sinopsis").value.trim();
    recGeneros = Array.from(document.querySelectorAll('input[name="genero"]:checked')).map(
      function (casilla) {
        return casilla.value;
      }
    );

    if (!recTitulo || !recAutor || !recSinopsis) {
      mostrarMensaje("Completá el título, el autor y la sinopsis de la recomendación.", "error");
      return;
    }
    if (recGeneros.length === 0) {
      mostrarMensaje("Elegí al menos un género.", "error");
      return;
    }
    if (!portadaAdjunta) {
      mostrarMensaje("Elegí la portada de la recomendación.", "error");
      return;
    }
  } else if (!texto && adjuntos.length === 0) {
    mostrarMensaje("Escribí algo o adjuntá una imagen.", "error");
    return;
  }

  botonPublicar.disabled = true;
  mostrarMensaje("Publicando...", "");

  const subidos = [];
  let recomendacionId = null;

  try {
    const fila = { contenido: texto || null };

    if (adjuntos.length > 0) {
      const urls = await subirAdjuntos(subidos);
      fila.imagen_url = urls[0];
      fila.imagenes = urls;
    }

    if (conRecomendacion) {
      const urlPortada = await subirArchivo("portadas", portadaAdjunta, subidos);

      const { data: recomendacion, error: errorRecomendacion } = await supabaseClient
        .from("recomendaciones")
        .insert({
          titulo: recTitulo,
          autor: recAutor,
          sinopsis: recSinopsis,
          generos: recGeneros,
          portada_url: urlPortada
        })
        .select("id")
        .single();

      if (errorRecomendacion) throw errorRecomendacion;
      recomendacionId = recomendacion.id;

      fila.recomendacion_id = recomendacionId;
      fila.rec_titulo = recTitulo;
      fila.rec_autor = recAutor;
      fila.rec_sinopsis = recSinopsis;
      fila.rec_generos = recGeneros;
      fila.rec_portada_url = urlPortada;
    }

    let { error } = await supabaseClient.from("publicaciones").insert(fila);
    if (error && fila.imagenes && /imagenes/i.test(error.message || "")) {
      // La base todavía no tiene la columna de varias imágenes.
      if (fila.imagenes.length === 1) {
        const sinLista = Object.assign({}, fila);
        delete sinLista.imagenes;
        ({ error } = await supabaseClient.from("publicaciones").insert(sinLista));
      } else {
        throw new Error("Falta actualizar la base de datos para publicar varias imágenes.");
      }
    }
    if (error) throw error;
  } catch (error) {
    if (recomendacionId) {
      await supabaseClient.from("recomendaciones").delete().eq("id", recomendacionId);
    }
    for (const subido of subidos) {
      await supabaseClient.storage.from(subido.bucket).remove([subido.ruta]);
    }
    mostrarMensaje("No se pudo publicar: " + (error.message || "error desconocido"), "error");
    botonPublicar.disabled = false;
    return;
  }

  limpiarCompositor();
  mostrarMensaje("¡Publicado! 💜", "ok");
  botonPublicar.disabled = false;
  cargarMuro();

  if (typeof window.alPublicar === "function") {
    window.alPublicar();
  }
});

botonCargarMas.addEventListener("click", function () {
  cantidadVisible += PAGINA;
  cargarMuro();
});

async function iniciar() {
  const { data } = await supabaseClient.auth.getSession();
  sesion = data.session;

  if (sesion) {
    const { data: perfil } = await supabaseClient
      .from("profiles")
      .select("username, nombre_visible")
      .eq("id", sesion.user.id)
      .maybeSingle();
    const miNombre = perfil ? perfil.nombre_visible || perfil.username : "usuario";
    avatarCompositor.replaceWith(crearAvatar(miNombre));
    compositor.hidden = false;
  } else {
    aviso.hidden = false;
  }

  await cargarMuro();

  if (window.YW_MEMORIA) {
    window.YW_MEMORIA.vigilar("comunidad", function () {
      return { soloRecs: soloRecomendaciones, cantidad: cantidadVisible };
    });
    if (memoriaComunidad && memoriaComunidad.y > 0) {
      window.YW_MEMORIA.restaurarPosicion(memoriaComunidad.y);
    }
  }
}

iniciar();
