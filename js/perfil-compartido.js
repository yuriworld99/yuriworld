// Utilidades visuales compartidas de perfiles.
(function () {
  const colores = Object.freeze(["#e0529a", "#7b3fe4", "#c2418c", "#6a35c9", "#d94f8a", "#8a4fe8", "#b8387f", "#5d2fb8"]);
  function colorDe(texto) {
    let valor = 0;
    for (let i = 0; i < texto.length; i++) {
      valor = (valor * 31 + texto.charCodeAt(i)) >>> 0;
    }
    return colores[valor % colores.length];
  }
  function inicial(nombre) {
    return nombre.charAt(0).toUpperCase();
  }
  function aplicarFoto(elemento, direccion, conservarControles = false) {
    elemento.style.backgroundImage = 'url("' + direccion + '")';
    elemento.style.backgroundSize = "cover";
    elemento.style.backgroundPosition = "center";
    if (conservarControles) {
      Array.from(elemento.childNodes).forEach(nodo => {
        if (nodo.nodeType === 3) elemento.removeChild(nodo);
      });
    } else {
      elemento.textContent = "";
    }
  }
  window.YW_PERFIL = Object.freeze({ colorDe, inicial, aplicarFoto });
})();
