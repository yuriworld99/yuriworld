// Captura temprana del evento de instalación PWA.
window.addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  window.__ywInstalar = e;
});
// Conexión compartida: mantener el cliente global y una única inicialización.
const SUPABASE_URL = "https://ifgattjcckprijvpfypw.supabase.co";
const SUPABASE_KEY = "sb_publishable_JG7AQQ_tTJJ6SNKVjU50PQ_VNxlzTim";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Carga compartida; mantiene los elementos y el comportamiento asíncrono.
function ywCargarScript(ruta) {
  const script = document.createElement("script");
  script.src = ruta;
  document.head.appendChild(script);
  return script;
}

// Módulos generales: conservar orden de inserción y carga asíncrona existente.
const scriptLayout = ywCargarScript("js/layout.js?v=2");

const scriptAvatares = ywCargarScript("js/avatares.js?v=1");

const scriptDenunciar = ywCargarScript("js/denunciar.js?v=2");

const scriptNotificaciones = ywCargarScript("js/notificaciones-menu.js?v=1");

const scriptMenuAdmin = ywCargarScript("js/menu-admin.js?v=1");

const scriptSeguidores = ywCargarScript("js/seguidores.js?v=1");

const scriptSiguiendo = ywCargarScript("js/siguiendo.js?v=1");

const scriptPush = ywCargarScript("js/push.js?v=1");

const scriptNavExplorar = ywCargarScript("js/nav-explorar.js?v=1");

const scriptLegal = ywCargarScript("js/legal.js?v=1");

const scriptCuenta = ywCargarScript("js/cuenta.js?v=1");

const scriptInsignias = ywCargarScript("js/insignias.js?v=4");

const scriptSecciones = ywCargarScript("js/inicio-secciones.js?v=1");

const scriptExplorarTipos = ywCargarScript("js/explorar-tipos.js?v=3");

const scriptEditarBoton = ywCargarScript("js/editar-rec-boton.js?v=2");

const scriptBibliotecaBoton = ywCargarScript("js/biblioteca-boton.js?v=1");

const scriptBibliotecaEnlaces = ywCargarScript("js/biblioteca-enlaces.js?v=1");

const scriptMenciones = ywCargarScript("js/menciones.js?v=1");

const scriptModulos = ywCargarScript("js/modulos.js?v=1");

const scriptUnir = ywCargarScript("js/unir-recomendaciones.js?v=1");

const scriptDuplicadas = ywCargarScript("js/duplicadas.js?v=2");

// Cadena dependiente: géneros -> AniList -> recomendaciones extra.
const scriptGeneros = document.createElement("script");
scriptGeneros.src = "js/generos.js?v=3";
scriptGeneros.onload = function () {
  const scriptAniList = document.createElement("script");
  scriptAniList.src = "js/anilist.js?v=1";
  scriptAniList.onload = function () {
    const scriptRecExtra = document.createElement("script");
    scriptRecExtra.src = "js/rec-extra.js?v=2";
    document.head.appendChild(scriptRecExtra);
  };
  document.head.appendChild(scriptAniList);
};
document.head.appendChild(scriptGeneros);
// Metadatos e iconos PWA.
(function () {
  document
    .querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]')
    .forEach(function (enlace) {
      enlace.remove();
    });

  const icono = document.createElement("link");
  icono.rel = "icon";
  icono.type = "image/png";
  icono.href = "yw-favicon.png";
  document.head.appendChild(icono);

  const apple = document.createElement("link");
  apple.rel = "apple-touch-icon";
  apple.href = "apple-touch-icon.png";
  document.head.appendChild(apple);

  if (!document.querySelector('link[rel="manifest"]')) {
    const manifiesto = document.createElement("link");
    manifiesto.rel = "manifest";
    manifiesto.href = "manifest.json";
    document.head.appendChild(manifiesto);
  }
})();
// Interfaz de instalación.
const scriptInstalar = ywCargarScript("js/instalar.js?v=6");
