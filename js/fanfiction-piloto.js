(async function () {
  const estado = document.getElementById("estado");
  const piloto = document.getElementById("piloto");
  const resultado = document.getElementById("resultado");
  const boton = document.getElementById("comprobar");
  try {
    const {data: sesion,error: errorSesion} = await supabaseClient.auth.getSession();
    if(errorSesion || !sesion.session) throw new Error("Iniciá sesión para continuar.");
    const {data: admin,error} = await supabaseClient.rpc("es_administrador");
    if(error || admin !== true) throw new Error("Acceso reservado a administradores.");
    estado.textContent = "Acceso administrativo confirmado.";
    piloto.hidden = false;
    const prueba = document.createElement("button");
    prueba.type = "button";
    prueba.textContent = "Ejecutar pruebas de permisos";
    piloto.appendChild(prueba);
    const informe = document.createElement("p");
    informe.setAttribute("role","status");
    piloto.appendChild(informe);
    prueba.addEventListener("click", async function () {
      prueba.disabled = true;
      try {
        const {error: e1} = await supabaseClient.rpc("fanfic_enviar_revision",{p_historia:"00000000-0000-0000-0000-000000000000"});
        const {error: e2} = await supabaseClient.rpc("fanfic_aprobar_primera_historia",{p_historia:"00000000-0000-0000-0000-000000000000"});
        informe.textContent = e1 && e2 && e1.message.includes("Historia no elegible") && e2.message.includes("Historia no pendiente") ? "Validación de historias inexistentes superada. No se modificaron datos." : "Resultado inesperado: revisar funciones de aprobación.";
      } catch(e) { informe.textContent = e.message; }
      finally { prueba.disabled = false; }
    });

    boton.addEventListener("click", async function () {
      boton.disabled = true;
      resultado.textContent = "Comprobando...";
      try {
        for(const tabla of ["fanfic_escritores","fanfic_historias","fanfic_capitulos"]) {
          const {error} = await supabaseClient.from(tabla).select("*",{head:true,count:"exact"});
          if(error) throw new Error("No se pudo consultar "+tabla);
        }
        resultado.textContent = "Las tres tablas responden correctamente.";
      } catch(e) { resultado.textContent = e.message; }
      finally { boton.disabled = false; }
    });
  } catch(e) { estado.textContent = e.message; }
})();