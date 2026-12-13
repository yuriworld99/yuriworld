(function () {
  const RUTAS = {
  "me_gusta": "<path d=\"M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z\"/>",
  "comentario": "<path d=\"M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z\"/>",
  "respuesta": "<path d=\"M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z\"/>",
  "repost": "<polyline points=\"17 1 21 5 17 9\"/><path d=\"M3 11V9a4 4 0 0 1 4-4h14\"/><polyline points=\"7 23 3 19 7 15\"/><path d=\"M21 13v2a4 4 0 0 1-4 4H3\"/>",
  "seguidor": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2\"/><circle cx=\"8.5\" cy=\"7\" r=\"4\"/><line x1=\"20\" y1=\"8\" x2=\"20\" y2=\"14\"/><line x1=\"23\" y1=\"11\" x2=\"17\" y2=\"11\"/>",
  "mencion": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.9 7.9\"/>"
};
  RUTAS.cita = '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5H3l2-5a8.4 8.4 0 1 1 16-3.5z"/><path d="M9 10h6M9 14h4"/>';
  function iconos(tamano, tipos) {
    const resultado = {};
    tipos.forEach(function (tipo) {
      resultado[tipo] = '<svg viewBox="0 0 24 24" width="' + tamano + '" height="' + tamano + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + RUTAS[tipo] + "</svg>";
    });
    return resultado;
  }
  function fechaRelativa(iso, prefijo) {
    const segundos = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (segundos < 60) return "ahora";
    if (segundos < 3600) return prefijo + Math.floor(segundos / 60) + " min";
    if (segundos < 86400) return prefijo + Math.floor(segundos / 3600) + " h";
    if (segundos < 604800) return prefijo + Math.floor(segundos / 86400) + " d";
    return new Date(iso).toLocaleDateString("es");
  }
  function recortar(texto, limite) {
    if (!texto) return "";
    return texto.length > limite ? texto.slice(0, limite) + "…" : texto;
  }
  function recopilarIds(filas) {
    const idsActores = [];
    const idsPublicaciones = [];
    const idsRespuestas = [];
    filas.forEach(function (fila) {
      if (!idsActores.includes(fila.actor_id)) idsActores.push(fila.actor_id);
      if (fila.publicacion_id && !idsPublicaciones.includes(fila.publicacion_id)) {
        idsPublicaciones.push(fila.publicacion_id);
      }
      if (fila.respuesta_id && !idsRespuestas.includes(fila.respuesta_id)) {
        idsRespuestas.push(fila.respuesta_id);
      }
    });
    return { idsActores, idsPublicaciones, idsRespuestas };
  }
  function textoPublicacion(publicacion) {
    if (!publicacion) return "";
    if (publicacion.contenido) return publicacion.contenido;
    if (publicacion.rec_titulo) return "Recomendación: " + publicacion.rec_titulo;
    if (publicacion.imagen_url) return "Imagen";
    return "";
  }
  function conectarMarcar(botonMarcar, sesion, cargar) {
  botonMarcar.addEventListener("click", async function () {
    botonMarcar.disabled = true;
    await supabaseClient
      .from("notificaciones")
      .update({ leida: true })
      .eq("destinatario_id", sesion.user.id)
      .eq("leida", false);
    botonMarcar.disabled = false;
    cargar();
  });
  }
  window.YW_NOTIFICACIONES = Object.freeze({iconos, fechaRelativa, recortar, recopilarIds, textoPublicacion, conectarMarcar});
})();
