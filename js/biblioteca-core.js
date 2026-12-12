(function () {
  "use strict";
  const estados = Object.freeze([["quiero_leer","Quiero leer"],["leyendo","Leyendo"],["completada","Completada"],["abandonada","Abandonada"]].map(Object.freeze));
  const etiquetas = Object.freeze(Object.fromEntries(estados));
  const pestanas = Object.freeze([["todas","Todas"],estados[1],estados[0],["completada","Completadas"],["abandonada","Abandonadas"]].map(Object.freeze));
  function filtrar(filas, estado) {
    return estado === "todas" ? filas : filas.filter(fila => fila.estado === estado);
  }
  async function cambiar(client, user, id, actual, estado) {
    if (!Object.prototype.hasOwnProperty.call(etiquetas, estado)) throw new Error("Estado inválido");
    const quitar = actual === estado;
    const {error} = quitar
      ? await client.from("biblioteca").delete().eq("recomendacion_id",id).eq("user_id",user)
      : await client.from("biblioteca").upsert({user_id:user,recomendacion_id:id,estado,updated_at:new Date().toISOString()},{onConflict:"user_id,recomendacion_id"});
    if (error) throw error;
    return quitar ? null : estado;
  }
  window.YW_BIBLIOTECA = Object.freeze({estados, etiquetas, pestanas, filtrar, cambiar});
})();
