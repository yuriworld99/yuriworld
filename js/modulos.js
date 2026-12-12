(function () {
  const MODULOS = [
    "js/post-clic.js?v=1",
    "js/autor-enlace.js?v=2",
    "js/comentarios-reaccion.js?v=2",
    "js/comentarios-menu.js?v=2",
    "js/feed-reposts.js?v=1",
    "js/fijar-post.js?v=1",
    "js/citas.js?v=2",
    "js/enlace-obra.js?v=1"
  ];

  // Reutilizar el cargador común; mantener compatibilidad con páginas antiguas.
  const cargar = typeof ywCargarScript === "function" ? ywCargarScript : function (ruta) {
    const script = document.createElement("script");
    script.src = ruta;
    document.head.appendChild(script);
  };
  MODULOS.forEach(function (ruta) {
    cargar(ruta);
  });
})();
