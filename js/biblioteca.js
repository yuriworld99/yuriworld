(async function () {
  const titulo = document.getElementById("bib-titulo");
  const sub = document.getElementById("bib-sub");
  const nav = document.getElementById("bib-estados");
  const lista = document.getElementById("bib-lista");
  const volver = document.getElementById("bib-volver");

  const { pestanas: PESTANAS, etiquetas: ETIQUETAS, filtrar } = window.YW_BIBLIOTECA;

  let filas = [];
  let activa = "todas";
  let esMia = false;

  function mensaje(texto) {
    const parrafo = document.createElement("p");
    parrafo.className = "ex-vacio";
    parrafo.textContent = texto;
    return parrafo;
  }

  const { data: datosSesion } = await supabaseClient.auth.getSession();
  const miId = datosSesion.session ? datosSesion.session.user.id : null;

  let id = new URLSearchParams(window.location.search).get("id");
  if (!id) id = miId;

  if (!id) {
    lista.replaceChildren(mensaje("Iniciá sesión para ver tu biblioteca."));
    return;
  }

  // Si volvés con "atrás", la lista (Leyendo, Completadas…) queda como estaba.
  const memoria = window.YW_MEMORIA ? window.YW_MEMORIA.leer("biblioteca_" + id) : null;
  if (memoria && PESTANAS.some(function (par) { return par[0] === memoria.activa; })) {
    activa = memoria.activa;
  }

  esMia = id === miId;
  volver.href = "perfil.html?id=" + encodeURIComponent(id);

  const { data: perfil } = await supabaseClient
    .from("profiles")
    .select("username")
    .eq("id", id)
    .maybeSingle();

  if (!perfil) {
    lista.replaceChildren(mensaje("No se encontró el perfil."));
    return;
  }

  titulo.textContent = "Biblioteca de @" + perfil.username;

  const { data, error } = await supabaseClient
    .from("biblioteca")
    .select("estado, updated_at, recomendaciones(id, titulo, autor, portada_url)")
    .eq("user_id", id)
    .order("updated_at", { ascending: false })
    .limit(500);

  if (error) {
    lista.replaceChildren(mensaje("No se pudo cargar la biblioteca. Probá de nuevo."));
    return;
  }

  filas = (data || []).filter(function (fila) {
    return fila.recomendaciones;
  });

  // Controls operate on the loaded rows, without additional backend requests.
  const controles = document.createElement("div");
  controles.className = "bib-estados";
  const buscar = document.createElement("input");
  buscar.type = "search";
  buscar.placeholder = "Buscar título o autor/a";
  buscar.setAttribute("aria-label", buscar.placeholder);
  const orden = document.createElement("select");
  orden.setAttribute("aria-label", "Orden de obras");
  for (const [valor, texto] of [["reciente","Actividad reciente"],["az","Título A–Z"],["za","Título Z–A"],["autor","Autor/a"]]) {
    orden.add(new Option(texto, valor));
  }
  controles.append(buscar, orden);
  nav.before(controles);
  buscar.addEventListener("input", pintar);
  orden.addEventListener("change", pintar);
  const normalizar = valor => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function buscarFilas(estado) {
    const palabras = normalizar(buscar.value).trim().split(/\s+/);
    return filtrar(filas, estado).filter(fila => {
      const rec = fila.recomendaciones;
      const texto = normalizar(rec.titulo + " " + (rec.autor || ""));
      return palabras.every(palabra => texto.includes(palabra));
    });
  }
  function contar(estado) {
    return buscarFilas(estado).length;
  }

  function crearFila(fila) {
    const rec = fila.recomendaciones;

    const enlace = document.createElement("a");
    enlace.className = "ex-obra";
    enlace.href = "recomendacion.html?id=" + encodeURIComponent(rec.id);

    const portada = document.createElement("img");
    portada.className = "ex-portada";
    portada.src = rec.portada_url;
    portada.alt = "Portada de " + rec.titulo;
    portada.loading = "lazy";

    const info = document.createElement("div");
    info.className = "ex-info";

    const nombre = document.createElement("p");
    nombre.className = "ex-obra-titulo";
    nombre.textContent = rec.titulo;

    const autor = document.createElement("p");
    autor.className = "ex-obra-datos";
    autor.textContent = "de " + rec.autor;

    const etiqueta = document.createElement("span");
    etiqueta.className = "bib-etiqueta " + fila.estado;
    etiqueta.textContent = ETIQUETAS[fila.estado] || fila.estado;

    info.appendChild(nombre);
    info.appendChild(autor);
    info.appendChild(etiqueta);

    enlace.appendChild(portada);
    enlace.appendChild(info);
    return enlace;
  }

  function pintarPestanas() {
    nav.replaceChildren();
    PESTANAS.forEach(function (par) {
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "bib-btn" + (par[0] === activa ? " activo" : "");
      boton.textContent = par[1] + " (" + contar(par[0]) + ")";
      boton.addEventListener("click", function () {
        activa = par[0];
        pintar();
      });
      nav.appendChild(boton);
    });
  }

  function pintar() {
    pintarPestanas();

    const visibles = buscarFilas(activa);
    if (orden.value !== "reciente") {
      const campo = orden.value === "autor" ? "autor" : "titulo";
      const sentido = orden.value === "za" ? -1 : 1;
      visibles.sort((a,b) => sentido * String(a.recomendaciones[campo] || "").localeCompare(String(b.recomendaciones[campo] || ""), "es", {sensitivity:"base"}));
    }

    sub.textContent = filas.length + (filas.length === 1 ? " obra guardada" : " obras guardadas") + " · " + visibles.length + " visibles" + (data && data.length === 500 ? " (límite de carga: 500)" : "");

    if (visibles.length === 0) {
      lista.replaceChildren(
        mensaje(
          filas.length === 0
            ? esMia
              ? "Todavía no guardaste ninguna obra. Abrí una obra y elegí «Quiero leer», «Leyendo», «Completada» o «Abandonada»."
              : "Esta persona todavía no guardó obras."
            : "No hay obras en esta lista."
        )
      );
      return;
    }

    lista.replaceChildren.apply(lista, visibles.map(crearFila));
  }

  pintar();

  if (window.YW_MEMORIA) {
    window.YW_MEMORIA.vigilar("biblioteca_" + id, function () {
      return { activa: activa };
    });
    if (memoria && memoria.y > 0) {
      window.YW_MEMORIA.restaurarPosicion(memoria.y);
    }
  }
})();
    
