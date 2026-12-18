(() => {
  const motivos = {
    no_yuri: "Contenido ajeno a Yuri/GL",
    contenido_inapropiado: "Contenido inapropiado",
    edad: "Clasificación por edad incorrecta",
    avisos: "Advertencias insuficientes",
    spam: "Spam",
    acoso: "Acoso",
    plagio: "Plagio",
    derechos: "Derechos de autor",
    otro: "Otro motivo",
  };
  const estados = {
    revision: "En revisión",
    aprobar: "Aprobada",
    rechazar: "Rechazada",
    corregir: "Correcciones solicitadas",
    revisada: "Revisada",
    pendiente: "Pendiente",
    descartada: "Descartada",
    activo: "Sin restricción",
    restringido: "Publicación restringida",
    programada: "Programada",
    programar: "Programación",
    cancelar: "Programación cancelada",
    retirar: "Retirada administrativa",
    recuperar: "Retirada voluntaria",
    publicar: "Historia publicada",
    publicar_capitulo: "Capítulo publicado",
    sancionar: "Restricción",
    revocar: "Restricción revocada",
    error: "Error de publicación",
  };
  const fecha = (s) =>
    s
      ? new Date(s).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "";
  function el(p, t, s = "", cl = "") {
    const x = document.createElement(t);
    x.textContent = s;
    x.className = cl;
    p.append(x);
    return x;
  }
  function btn(p, s, fn, activo = false) {
    const b = el(
      p,
      "button",
      s,
      "bib-btn admin-pestana" + (activo ? " activo activa" : ""),
    );
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  function campo(p, s, t, op) {
    const x = el(el(p, "label", s), op ? "select" : "input");
    if (op) for (const [k, v] of Object.entries(op)) x.add(new Option(v, k));
    else x.type = t;
    return x;
  }
  const err = (e) =>
    /fetch|network/i.test(e.message)
      ? "Revisá la conexión y volvé a intentar."
      : /jwt|token|denegado/i.test(e.message)
        ? "Sesión vencida o sin permisos. Volvé a iniciar sesión."
        : e.message;
  function modal(titulo) {
    const d = el(document.body, "dialog", "", "ff4");
    d.setAttribute("aria-label", titulo);
    d.onclose = () => d.remove();
    el(d, "h2", titulo);
    d.showModal();
    return d;
  }
  function confirmar(d, nombre, datos, fin) {
    const msg = el(d, "p", "", "ff4-msg");
    msg.role = "status";
    const fila = el(d, "div", "", "ff4-fila");
    const cancelar = btn(fila, "Volver", () => d.close());
    const aceptar = btn(
      fila,
      "Confirmar · " + nombre,
      async () => {
        aceptar.disabled = cancelar.disabled = true;
        try {
          const params = datos();
          const { error } = await supabaseClient.rpc("fanfic_gestion", params);
          if (error) throw error;
          d.close();
          await fin();
        } catch (e) {
          msg.textContent = err(e);
          aceptar.disabled = cancelar.disabled = false;
        }
      },
      true,
    );
    return aceptar;
  }
  function decision(nombre, params, fin, resumen) {
    const d = modal(nombre);
    el(d, "p", resumen);
    const obligatorio = [
      "retirar",
      "sancionar",
      "corregir",
      "rechazar",
    ].includes(params.p_accion);
    const motivo = obligatorio
      ? campo(d, "Motivo para el escritor", "text")
      : null;
    if (motivo) motivo.maxLength = 500;
    confirmar(
      d,
      nombre,
      () => {
        if (motivo && !motivo.value.trim()) throw Error("Indicá un motivo.");
        return { ...params, p_motivo: motivo?.value.trim() };
      },
      fin,
    );
  }
  function publicar(p, h, c, autor, leer, fin) {
    const base = { p_historia: h.id, p_version: h.version, p_capitulo: c?.id };
    const cap = c || h.fanfic_capitulos[0];
    const revision = !autor.habilitado;
    const prevista = h.programada && (h.destino || null) === (c?.id || null);
    if (h.programada && !prevista) return;
    const nombre = prevista
      ? "Reprogramar"
      : revision
        ? "Enviar a revisión"
        : c
          ? "Publicar capítulo"
          : "Publicar historia";
    const abrir = async () => {
      const d = modal(nombre);
      el(d, "h3", h.titulo);
      el(d, "p", h.sinopsis);
      el(
        d,
        "p",
        [h.ficha?.edad, h.ficha?.avisos].filter(Boolean).join(" · "),
        "ff4-estado",
      );
      const texto = el(d, "details");
      el(texto, "summary", "Vista previa · " + cap.titulo);
      const cuerpo = el(texto, "div", "Cargando…");
      try {
        const { data, error } = await supabaseClient
          .from("fanfic_capitulos")
          .select("contenido,documento,fanfic_historias!inner(version)")
          .eq("historia_id", h.id)
          .eq("id", cap.id)
          .single();
        if (error) throw error;
        if (data.fanfic_historias.version !== h.version)
          throw Error("Actualizá la lista antes de continuar.");
        cuerpo.replaceChildren();
        leer(cuerpo, data);
      } catch (e) {
        cuerpo.textContent = err(e);
        texto.open = true;
        btn(d, "Cerrar", () => d.close());
        return;
      }
      let cuando, hora;
      if (revision)
        el(d, "p", "La aprobación publicará la historia y su primer capítulo.");
      else {
        cuando = campo(
          d,
          "Publicación",
          null,
          prevista
            ? { luego: "Reprogramar" }
            : { ahora: "Publicar ahora", luego: "Programar" },
        );
        hora = campo(
          d,
          "Fecha y hora · " + Intl.DateTimeFormat().resolvedOptions().timeZone,
          "datetime-local",
        );
        if (prevista) {
          const f = new Date(h.programada);
          hora.value = new Date(+f - f.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16);
        }
        cuando.onchange = () =>
          (hora.parentElement.hidden = cuando.value !== "luego");
        cuando.onchange();
        el(
          d,
          "small",
          "Una programación por historia. Si editás el contenido, volvé a programar.",
        );
      }
      const confirmarSalida = confirmar(
        d,
        nombre,
        () => {
          const luego = cuando?.value === "luego",
            f = luego && new Date(hora.value);
          if (
            luego &&
            (!(f > Date.now()) ||
              f.getHours() !== Number(hora.value.slice(11, 13)))
          )
            throw Error("Elegí una fecha y hora futuras válidas.");
          return {
            ...base,
            p_accion: revision
              ? "revision"
              : luego
                ? "programar"
                : c
                  ? "publicar_capitulo"
                  : "publicar",
            p_fecha: luego ? f.toISOString() : null,
          };
        },
        fin,
      );
      if (cuando && !prevista) cuando.addEventListener("change", () => {
        confirmarSalida.textContent = "Confirmar · " + (cuando.value === "luego" ? "Programar" : nombre);
      });
    };
    btn(p, nombre, abrir, true).disabled = autor.bloqueado;
  }
  function acciones(p, h, c, propia, fin) {
    const base = { p_historia: h.id, p_version: h.version, p_capitulo: c?.id };
    const titulo = c?.titulo || h.titulo;
    if (c?.moderado) {
      el(p, "p", "Retirado por moderación");
      return;
    }
    if (propia)
      btn(p, "Volver a borrador", () =>
        decision(
          "Volver a borrador",
          { ...base, p_accion: "recuperar" },
          fin,
          titulo +
            " · Dejará de estar disponible y se cancelará la programación.",
        ),
      );
    else
      btn(p, "Denunciar " + (c ? "capítulo" : "historia"), () => {
        const d = modal("Denunciar contenido");
        el(d, "p", titulo);
        const tipo = campo(d, "Motivo", null, motivos),
          detalle = el(
            el(d, "label", "Detalle (hasta 500 caracteres)"),
            "textarea",
          );
        detalle.maxLength = 500;
        confirmar(
          d,
          "Enviar denuncia",
          () => ({
            ...base,
            p_accion: "denunciar",
            p_motivo: tipo.value,
            p_detalle: detalle.value.trim(),
          }),
          async () => {
            await fin();
            document.getElementById("aviso").textContent =
              "Denuncia enviada para revisión.";
          },
        );
      });
    btn(p, "Retirar por moderación", () =>
      decision(
        "Retirada administrativa",
        { ...base, p_accion: "retirar" },
        fin,
        titulo,
      ),
    );
  }
  function resumen(p, h, propia, fin) {
    const info = el(p, "div", "", "ff4-info");
    el(
      info,
      "small",
      "Actualización · " +
        fecha(h.updated_at) +
        (h.publicada_el ? " · Publicación · " + fecha(h.publicada_el) : ""),
    );
    if (h.revision)
      el(
        info,
        "p",
        [estados[h.revision], h.motivo_revision].filter(Boolean).join(" · "),
      );
    if (h.error_programa) el(info, "p", h.error_programa);
    if (h.programada) {
      el(
        info,
        "p",
        "Programada · " +
          fecha(h.programada) +
          " · " +
          (h.destino
            ? h.fanfic_capitulos.find((x) => x.id === h.destino)?.titulo ||
              "Capítulo"
            : "Historia") +
          (h.version !== h.version_programada
            ? " · Reprogramá los cambios"
            : ""),
      );
      if (propia)
        btn(info, "Cancelar programación", () =>
          decision(
            "Cancelar programación",
            { p_historia: h.id, p_version: h.version, p_accion: "cancelar" },
            fin,
            h.titulo,
          ),
        );
    }
  }
  function panel(root) {
    const secciones = {
      revision: "Solicitudes",
      denuncias: "Denuncias",
      social: "Denuncias sociales",
      escritores: "Escritores",
      cola: "Programadas",
      registro: "Historial",
    };
    let sec = "revision",
      pag = 0,
      turno = 0;
    const nav = el(root, "div", "", "ff4-fila");
    const filtros = el(root, "form", "", "ff4-filtros");
    const q = campo(filtros, "Historia, capítulo o escritor", "search");
    q.maxLength = 120;
    const estado = campo(filtros, "Estado", null, {}),
      motivo = campo(filtros, "Motivo", null, { "": "Todos", ...motivos }),
      dia = campo(filtros, "Fecha local", "date");
    el(filtros, "button", "Buscar", "admin-pestana activa").type = "submit";
    filtros.onsubmit = (e) => {
      e.preventDefault();
      pag = 0;
      cargar();
    };
    const msg = el(root, "p");
    msg.role = "status";
    const lista = el(root, "div"),
      pie = el(root, "div", "", "ff4-fila");
    function elegir(k) {
      sec = k;
      pag = 0;
      filtros.reset();
      q.value = dia.value = "";
      motivo.value = "";
      for (const b of nav.children)
        b.classList.toggle("activa", b.textContent === secciones[k]);
      estado.replaceChildren();
      const opciones =
        {
          revision: ["revision", "aprobar", "rechazar", "corregir"],
          denuncias: ["pendiente", "revisada", "descartada"],
          escritores: ["restringido", "activo"],
        }[k] || [];
      for (const o of opciones) estado.add(new Option(estados[o], o));
      estado.add(new Option("Todos", ""));
      estado.parentElement.hidden = !opciones.length;
      motivo.parentElement.hidden = k !== "denuncias";
      dia.parentElement.hidden = k === "escritores";
      cargar();
    }
    for (const [k, v] of Object.entries(secciones))
      btn(nav, v, () => elegir(k));
    async function cargar() {
      const turnoActual = ++turno;
      lista.replaceChildren();
      pie.replaceChildren();
      msg.textContent = "Consultando…";
      filtros.hidden=sec==="social";
      if(sec==="social"){msg.textContent="";fanficSocial(lista);return;}
      const f = dia.value ? new Date(dia.value + "T00:00") : null,
        g = f && new Date(f);
      if (g) g.setDate(g.getDate() + 1);
      const { data, error } = await supabaseClient.rpc("fanfic_panel", {
        seccion: sec,
        buscar: q.value.trim(),
        estado_f: estado.value,
        motivo_f: motivo.value,
        desde: f,
        hasta: g,
        pagina: pag,
      });
      if (turnoActual !== turno) return;
      if (error) {
        msg.textContent = err(error);
        return;
      }
      msg.textContent = data.length
        ? "Página " + (pag + 1)
        : "No hay resultados para estos filtros.";
      for (const r of data.slice(0, 20)) {
        const card = el(lista, "article", "", "ff4-card");
        el(
          card,
          "small",
          [estados[r.estado] || r.estado, fecha(r.fecha)]
            .filter(Boolean)
            .join(" · "),
          "ff4-estado",
        );
        el(
          card,
          "h3",
          [r.titulo, r.cap].filter(Boolean).join(" · ") ||
            r.nombre ||
            "Contenido no disponible",
        );
        el(
          card,
          "p",
          [
            r.nombre && "@" + r.nombre,
            r.autor,
            r.habilitado ? "Aprobación inicial completa" : "",
            r.bloqueado ? "Restricción activa" : "",
          ]
            .filter(Boolean)
            .join(" · "),
        );
        if (r.actor) el(card, "p", "Responsable · " + r.actor);
        if (r.motivo) el(card, "p", motivos[r.motivo] || r.motivo);
        if (r.detalle) el(card, "p", r.detalle);
        const fila = el(card, "div", "", "ff4-fila");
        if (
          r.historia &&
          r.titulo &&
          r.titulo !== "Borrador privado" &&
          sec !== "registro"
        ) {
          const link = el(fila, "a", "Ver ficha y capítulos", "admin-pestana");
          link.href =
            "fanfiction.html?revisar=" + encodeURIComponent(r.historia);
        }
        const action = (nombre, act, params) =>
          btn(fila, nombre, () =>
            decision(
              nombre,
              { p_accion: act, ...params },
              cargar,
              [r.titulo, r.cap, r.nombre].filter(Boolean).join(" · "),
            ),
          );
        const base = { p_historia: r.historia, p_version: r.version };
        if (
          sec === "revision" &&
          ["revision", "pendiente"].includes(r.estado)
        ) {
          action("Aprobar", "aprobar", base).disabled = r.bloqueado;
          action("Pedir correcciones", "corregir", base);
          action("Rechazar", "rechazar", base);
        }
        if (sec === "denuncias" && r.estado === "pendiente") {
          action("Marcar revisada", "revisada", { p_denuncia: r.denuncia });
          action("Descartar", "descartada", { p_denuncia: r.denuncia });
          if (r.historia)
            action("Retirar contenido", "retirar", {
              ...base,
              p_capitulo: r.capitulo,
            });
        }
        if (r.autor && ["escritores", "denuncias"].includes(sec))
          action(
            r.bloqueado ? "Revocar restricción" : "Restringir publicación",
            r.bloqueado ? "revocar" : "sancionar",
            { p_autor: r.autor },
          );
      }
      if (pag)
        btn(pie, "Anterior", () => {
          pag--;
          cargar();
        });
      if (data.length > 20)
        btn(pie, "Siguiente", () => {
          pag++;
          cargar();
        });
    }
    supabaseClient.auth.onAuthStateChange?.((evento, sesion) => {
      if (evento === "SIGNED_OUT" || !sesion) {
        turno++;
        lista.replaceChildren();
        pie.replaceChildren();
        root.hidden = true;
        document.querySelectorAll("dialog.ff4").forEach((d) => d.close());
      }
    });
    root.ontoggle = () => {
      if (root.open) elegir(sec);
    };
  }
  window.FanficPublicacion = {
    publicar,
    acciones,
    resumen,
    panel,
    fecha,
    decision,
  };
})();
