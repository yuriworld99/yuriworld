(async function () {
  const aviso = document.getElementById("aviso");
  const contenido = document.getElementById("contenido");
  const formulario = document.getElementById("form-eliminar");
  const mensaje = document.getElementById("mensaje");
  const boton = document.getElementById("boton-eliminar");

  function mostrar(texto, tipo) {
    mensaje.textContent = texto;
    mensaje.className = "mensaje " + tipo;
  }

  const { data: datosSesion } = await supabaseClient.auth.getSession();
  const sesion = datosSesion.session;

  if (!sesion) {
    aviso.innerHTML = 'Tenés que <a href="iniciar-sesion.html">iniciar sesión</a> para eliminar tu cuenta.';
    return;
  }

  const { data: esAdmin, error: fallo } = await supabaseClient.rpc("es_administrador");
  if (fallo || typeof esAdmin !== 'boolean') {
    aviso.textContent = "No pudimos verificar tus permisos. Volvé a cargar la página.";
    return;
  }
  if (esAdmin === true) {
    aviso.textContent = "Las cuentas administradoras no se pueden eliminar desde la web.";
    return;
  }

  aviso.hidden = true;
  contenido.hidden = false;

  async function quitarAvisos() {
    try {
      if (!("serviceWorker" in navigator)) return;
      const registro = await navigator.serviceWorker.getRegistration();
      if (!registro) return;
      const suscripcion = await registro.pushManager.getSubscription();
      if (suscripcion) await suscripcion.unsubscribe();
    } catch (error) {
      console.error("No se pudieron quitar los avisos:", error);
    }
  }

  formulario.addEventListener("submit", async function (evento) {
    evento.preventDefault();
    if (boton.disabled) return;

    const password = document.getElementById("password").value;
    const palabra = document.getElementById("palabra").value.trim().toUpperCase();

    if (palabra !== "ELIMINAR") {
      mostrar("Escribí la palabra ELIMINAR para confirmar.", "error");
      return;
    }

    if (!confirm("Último aviso: tu cuenta y todo tu contenido se borrarán para siempre. ¿Continuar?")) {
      return;
    }

    boton.disabled = true;
    mostrar("Comprobando tu contraseña...", "");

    const uid = sesion.user.id;
    let operation;
    let confirmada = false;
    try {
      const actual = await supabaseClient.auth.getUser();
      if (actual.error || actual.data?.user?.id !== uid) throw Error();
      const acceso = await supabaseClient.auth.signInWithPassword({
        email: sesion.user.email, password
      });
      if (acceso.error || acceso.data?.user?.id !== uid || !acceso.data.session?.access_token) {
        mostrar("No se pudo confirmar la contraseña de esta cuenta.", "error");
        boton.disabled = false;
        return;
      }
      operation = crypto.randomUUID();
      mostrar("Verificando las dependencias de tu cuenta…", "");

      // Sin alternativa destructiva si el servicio de bajas no está disponible.
      const { data, error } = await supabaseClient.functions.invoke("baja-segura", {
        headers: { Authorization: "Bearer " + acceso.data.session.access_token },
        body: { expected: uid, operation }
      });
      if (!error && data?.operation === operation && data.status === "assisted") {
        mostrar("La baja automática está pausada. Podés solicitar la baja asistida más abajo.", "error");
        return;
      }
      if (!error && data?.operation === operation && data.status === "blocked") {
        mostrar("La cuenta tiene dependencias pendientes. Revisá tus obras y apuntes o solicitá una baja asistida.", "error");
        boton.disabled = false;
        return;
      }
      if (error || data?.operation !== operation || data.status !== "deleted") {
        mostrar("No pudimos confirmar la baja. No repitas la operación. Conservá esta referencia para soporte: " + operation, "error");
        return;
      }
      confirmada = true;
      const local = await supabaseClient.auth.getSession();
      if (!local.error && local.data?.session?.user?.id === uid) {
        await quitarAvisos();
        const vigente = await supabaseClient.auth.getSession();
        if (vigente.data?.session?.user?.id === uid) {
          const salida = await supabaseClient.auth.signOut({ scope: "local" });
          if (salida.error) throw salida.error;
        }
      }
    } catch {
      if (confirmada) {
        contenido.hidden = true;
        mostrar("La cuenta se eliminó. No se pudo cerrar la sesión local. Cerrá la sesión en este dispositivo.", "error");
        return;
      }
      mostrar(operation ? "No pudimos verificar la baja. No repitas la operación. Referencia para soporte: " + operation :
        "La sesión cambió o no está disponible. Volvé a iniciar sesión.", "error");
      return;
    } finally {
      document.getElementById("password").value = "";
    }

    contenido.hidden = true;
    mostrar("Tu cuenta fue eliminada. Gracias por haber sido parte de YuriWorld 💜", "ok");
    setTimeout(function () {
      window.location.href = "index.html";
    }, 3500);
  });
})();
