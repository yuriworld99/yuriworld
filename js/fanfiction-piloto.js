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