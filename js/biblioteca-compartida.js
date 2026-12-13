// Estados de lectura compartidos. Los identificadores coinciden con Supabase.
const etiquetas = Object.freeze({
  quiero_leer: "Quiero leer",
  leyendo: "Leyendo",
  completada: "Completada",
  abandonada: "Abandonada"
});
const ordenBotones = ["quiero_leer", "leyendo", "completada", "abandonada"];
const ordenPestanas = ["leyendo", "quiero_leer", "completada", "abandonada"];
const plurales = { completada: "Completadas", abandonada: "Abandonadas" };
export const ETIQUETAS = etiquetas;
export const ESTADOS = ordenBotones.map(id => [id, etiquetas[id]]);
export const PESTANAS = [["todas", "Todas"], ...ordenPestanas.map(id => [id, plurales[id] || etiquetas[id]])];
