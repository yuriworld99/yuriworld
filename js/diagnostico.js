/* Herramienta temporal: muestra en pantalla los errores de la página (útil en el celular). */
(function () {
  function mostrar(texto) {
    let caja = document.getElementById("yw-diagnostico");
    if (!caja) {
      caja = document.createElement("pre");
      caja.id = "yw-diagnostico";
      caja.style.cssText =
        "position:fixed;left:8px;right:8px;bottom:84px;z-index:9999;max-height:40vh;overflow:auto;margin:0;padding:10px;border-radius:10px;background:#7f1d1d;color:#ffffff;font:12px/1.4 monospace;white-space:pre-wrap;";
      (document.body || document.documentElement).appendChild(caja);
    }
    caja.textContent += texto + "\n";
  }

  // Errores de código (incluye archivos cortados o mal copiados)
  window.addEventListener("error", function (evento) {
    const destino = evento.target;
    if (destino && destino !== window && (destino.tagName === "SCRIPT" || destino.tagName === "LINK")) {
      mostrar("No se pudo cargar: " + (destino.src || destino.href));
      return;
    }
    const archivo = (evento.filename || "").split("/").pop().split("?")[0];
    mostrar("Error: " + (evento.message || "desconocido") + (archivo ? "  [" + archivo + ":" + evento.lineno + "]" : ""));
  }, true);

  // Errores dentro de funciones que esperan datos
  window.addEventListener("unhandledrejection", function (evento) {
    const motivo = evento.reason;
    mostrar("Error: " + (motivo && motivo.message ? motivo.message : String(motivo)));
  });
})();
    
