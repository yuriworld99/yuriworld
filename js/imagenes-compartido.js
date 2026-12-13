/* Compresión compartida; conserva los formatos y reglas originales. */
(function () {
  "use strict";
  const TIPOS_PORTADA = Object.freeze(["image/jpeg", "image/png", "image/webp"]);
  function dibujar(imagen, ancho, alto, fondoBlanco) {
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const contexto = lienzo.getContext("2d");
    if (fondoBlanco) {
      contexto.fillStyle = "#ffffff";
      contexto.fillRect(0, 0, ancho, alto);
    }
    contexto.drawImage(imagen, 0, 0, ancho, alto);
    return lienzo;
  }
function comprimirJPEG(archivo) {
  return new Promise(function (resolver, rechazar) {
    const direccion = URL.createObjectURL(archivo);
    const imagen = new Image();
    imagen.onload = function () {
      URL.revokeObjectURL(direccion);
      const ladoMaximo = 1280;
      const escala = Math.min(1, ladoMaximo / Math.max(imagen.width, imagen.height));
      const ancho = Math.round(imagen.width * escala);
      const alto = Math.round(imagen.height * escala);
      const lienzo = dibujar(imagen, ancho, alto, true);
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
async function comprimirWebP(archivo, anchoMax, calidad) {
  const bmp = await createImageBitmap(archivo);
  const escala = Math.min(1, anchoMax / bmp.width);
  const lienzo = dibujar(bmp, Math.round(bmp.width * escala), Math.round(bmp.height * escala), false);
  return new Promise(function (resolver) {
    lienzo.toBlob(resolver, "image/webp", calidad);
  });
}
  window.YW_IMAGENES = { TIPOS_PORTADA, comprimirJPEG, comprimirWebP };
})();
