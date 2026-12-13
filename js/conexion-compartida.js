// Espera únicamente para inicializaciones de lectura automática.
let esperaConexion = null;

export function esperarConexion() {
  if (navigator.onLine !== false) return Promise.resolve();
  if (!esperaConexion) {
    esperaConexion = new Promise(function (resolver) {
      function conectado() {
        if (navigator.onLine === false) return;
        window.removeEventListener("online", conectado);
        esperaConexion = null;
        resolver();
      }
      window.addEventListener("online", conectado);
      conectado();
    });
  }
  return esperaConexion || Promise.resolve();
}
