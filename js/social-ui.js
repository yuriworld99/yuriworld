// Helpers compartidos del muro y perfil; con dependencias de sesión y cliente explícitas.
(function () {
  "use strict";
const COLORES_AVATAR = ["#e0529a", "#7b3fe4", "#c2418c", "#6a35c9", "#d94f8a", "#8a4fe8", "#b8387f", "#5d2fb8"];
function icono(ruta) {
  return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ruta + "</svg>";
}

function colorDe(texto) {
  let valor = 0;
  for (let i = 0; i < texto.length; i++) {
    valor = (valor * 31 + texto.charCodeAt(i)) >>> 0;
  }
  return COLORES_AVATAR[valor % COLORES_AVATAR.length];
}

function fechaRelativa(iso) {
  const segundos = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (segundos < 60) return "ahora";
  if (segundos < 3600) return "hace " + Math.floor(segundos / 60) + " min";
  if (segundos < 86400) return "hace " + Math.floor(segundos / 3600) + " h";
  if (segundos < 604800) return "hace " + Math.floor(segundos / 86400) + " d";
  return new Date(iso).toLocaleDateString("es");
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
function avisar(texto, avisoFlotante, temporizadorAviso) {
  avisoFlotante.textContent = texto;
  avisoFlotante.hidden = false;
  clearTimeout(temporizadorAviso);
  return setTimeout(function () {
    avisoFlotante.hidden = true;
  }, 3000);
}

async function borrarArchivo(bucket, direccion, supabaseClient) {
  if (!direccion) return;
  const partes = direccion.split("/" + bucket + "/");
  if (partes.length !== 2) return;
  await supabaseClient.storage.from(bucket).remove([decodeURIComponent(partes[1])]);
}

function configurarMeGusta(boton, post, contexto, obtenerSesion, supabaseClient, avisar) {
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

function cerrarMenus() {
  document.querySelectorAll(".post-menu").forEach(function (menu) {
    menu.hidden = true;
  });
}
  window.YW_SOCIAL_UI = Object.freeze({ icono, colorDe, fechaRelativa, crearBotonAccion, avisar, borrarArchivo, configurarMeGusta, compartirPublicacion, cerrarMenus });
})();
