# Estudio · E01–E80

Se conservan los grupos, intervalos y alcance de A. A definía rangos, no ochenta descripciones literales. Esta es su desagregación operativa en B. Cada fila representa un criterio y puede compartir pruebas con otras. No son 80 ejecuciones independientes.

PG es PostgreSQL 17.12 descartable. API es PostgREST 14.18 local con JWT ficticio. Las filas de fase C remiten a estudio-ui.cjs. Los nombres de fase B remiten a funciones de estudio.cjs o a scripts históricos .cjs en esta carpeta. Los registros seleccionados están en estudio-resultados.txt. Las pruebas históricas no sustituyen las de la interfaz del Estudio.

| ID | Escenario | Entorno | Fase | Resultado | Evidencia |
|---|---|---|---|---|---|
| E01 | Acceso anónimo | API + PG | B | Aprobado | rest + permisos |
| E02 | Usuario común | API + PG | B | Aprobado | rest + permisos |
| E03 | Administrador propietario | API + PG | B | Aprobado | rest |
| E04 | JWT caducado | API + PG | B | Aprobado | rest |
| E05 | Administrador ajeno y revocación | PG | B | Aprobado | concurrencia + adicionales |
| E06 | Resumen de obras y próximos trabajos | PG | B | Aprobado | permisos + adicionales |
| E07 | Sin obras ni palabras | PG | B | Aprobado | permisos |
| E08 | Páginas de 20 sin duplicados | PG | B | Aprobado | limites |
| E09 | Navegación del panel | Chromium local | C | Aprobado | visual |
| E10 | Carga y errores de red del panel | Chromium local | C | Aprobado | interrupciones |
| E11 | Crear obra Yuri/GL | PG | B | Aprobado | acumulativo |
| E12 | Editar ficha propia | PG | B | Aprobado | acumulativo |
| E13 | Estados y borrado condicionado | PG | B | Aprobado | borrado + fichas-db |
| E14 | Revisión y aprobación inicial | PG | B | Aprobado | acumulativo |
| E15 | Escritor sancionado | PG | B | Aprobado | borrado |
| E16 | Agregar y guardar capítulo | PG | B | Aprobado | acumulativo |
| E17 | Ordenar capítulos y proteger publicados | PG | B | Aprobado | capitulos-orden |
| E18 | Publicación tras aprobación | PG | B | Aprobado | acumulativo |
| E19 | Restaurar desde metadatos de versión | PG | B | Aprobado | acumulativo |
| E20 | Palabras Quill, espacios y 250000 caracteres | PG | B | Aprobado | contenido |
| E21 | Totales por obra y escritor | PG | B | Aprobado | contenido + carga |
| E22 | Dos votos, dos comentarios y una reacción sin multiplicación | PG | B | Aprobado | contenido |
| E23 | Media y ausencia de reseñas visibles | PG | B | Aprobado | contenido |
| E24 | Actividad sin usuario_id y exclusión de bloqueados | PG | B | Aprobado | contenido |
| E25 | Seguimientos y consistencia tras moderación | PG | B | Aprobado | contenido |
| E26 | Intervalo de calendario y fecha final exclusiva | PG | B | Aprobado | contenido |
| E27 | UTC e intervalos inválidos | PG | B | Aprobado | contenido + bordes |
| E28 | Programación, sanción y cola | PG | B | Aprobado | borrado + publicacion-acceso |
| E29 | Indicación de fallo sin detalle interno | PG | B | Aprobado | adicionales |
| E30 | Crear metas por obra y globales | PG | B | Aprobado | borrado + limites |
| E31 | Límites simultáneos y valores inválidos | PG | B | Aprobado | limites + permisos |
| E32 | Cambio neto negativo y meta de capítulos | PG | B | Aprobado | borrado + adicionales |
| E33 | Editar, archivar y eliminar | PG | B | Aprobado | concurrencia + recuperar |
| E34 | Períodos vencidos y fechas imposibles | PG | B | Aprobado | adicionales + bordes |
| E35 | Personaje y motivación | PG | B | Aprobado | concurrencia |
| E36 | Lugar y contexto | PG | B | Aprobado | concurrencia |
| E37 | Hito y validación de fecha como texto | PG | B | Aprobado | concurrencia + bordes |
| E38 | Nota privada, tamaño y lectura individual | PG | B | Aprobado | bordes |
| E39 | Orden y versión | PG | B | Aprobado | concurrencia |
| E40 | Aislamiento y vínculo de capítulo | PG | B | Aprobado | permisos + borrado |
| E41 | Comentario visible | PG | B | Aprobado | contenido |
| E42 | Respuesta en actividad | PG | B | Aprobado | contenido |
| E43 | Reseña y puntuación | PG | B | Aprobado | contenido |
| E44 | Moderación de reseña, comentario e hilo | PG | B | Aprobado | contenido + acumulativo |
| E45 | Exportación TXT y Markdown | Chromium local | C | Aprobado | descargas |
| E46 | Propiedad de la descarga | Chromium local | C | Aprobado | acceso |
| E47 | Contenido seguro en archivo | Chromium local | C | Aprobado | descargas |
| E48 | Interrupción de exportación concurrente | Chromium local | C | Aprobado | descargas |
| E49 | Dos sesiones del mismo escritor | PG | B | Aprobado | concurrencia |
| E50 | Ediciones paralelas independientes | PG | B | Aprobado | concurrencia |
| E51 | Eliminar durante edición y eliminación doble | PG | B | Aprobado | concurrencia |
| E52 | Cambios de orden y versión obsoleta | PG | B | Aprobado | concurrencia |
| E53 | Alta al límite y eliminación de vínculos | PG | B | Aprobado | limites + borrado |
| E54 | RLS en ambas tablas | PG | B | Aprobado | permisos |
| E55 | Permisos directos, TRUNCATE y auxiliares | PG | B | Aprobado | permisos + bordes |
| E56 | Suplantación, parámetros y cruce de historia | API + PG | B | Aprobado | rest + permisos |
| E57 | XSS al renderizar texto y datos | Chromium local | C | Aprobado | fichas |
| E58 | Sanción impide programar y permite notas | PG | B | Aprobado | borrado + adicionales |
| E59 | Medianas de seis RPC | PG | B | Aprobado | carga |
| E60 | Planes, índices y bytes | PG | B | Aprobado | carga |
| E61 | Carga bajo demanda de la interfaz | Chromium local | C | Aprobado | acceso |
| E62 | Memoria prolongada en navegador | Chromium local | D | Aprobado | estudio-d-ui.cjs · 200 ciclos y 20 interrupciones |
| E63 | Navegación repetida y solicitudes pendientes | Chromium local | D | Aprobado | estudio-d-ui.cjs · 200 ciclos y 20 interrupciones |
| E64 | 360 px claro y oscuro | Chromium local | C | Aprobado | visual |
| E65 | 390 px claro y oscuro | Chromium local | C | Aprobado | visual |
| E66 | 430 px claro y oscuro | Chromium local | C | Aprobado | visual |
| E67 | 1280 px claro y oscuro | Chromium local | C | Aprobado | visual |
| E68 | Teclado, foco, accesibilidad y lector sepia | Chromium local | C | Aprobado | visual + integracion |
| E69 | Instalación limpia y límites locales | PG | B | Aprobado | instalar |
| E70 | Fallo intermedio y final con rollback | PG | B | Aprobado | instalar |
| E71 | Desinstalación vacía y recuperación de registros | PG | B | Aprobado | instalar + recuperar |
| E72 | Reinstalación, duplicado y conservación | PG | B | Aprobado | instalar |
| E73 | Etapa 1 permisos y revisión | PG | B | Aprobado | acumulativo + fanfic |
| E74 | Etapa 2 fichas | PG | B | Aprobado | acumulativo + fichas-db |
| E75 | Etapa 3 edición y recuperación | PG | B | Aprobado | acumulativo + capitulos-db |
| E76 | Etapa 4 publicación y moderación | PG | B | Aprobado | acumulativo + publicacion-db |
| E77 | Etapa 5 catálogo | PG + Chromium histórico | B | Aprobado | acumulativo + catalogo |
| E78 | Etapa 6 lector | PG + Chromium histórico | B | Aprobado | acumulativo + lector |
| E79 | Etapa 7 interacciones y denuncias | PG | B | Aprobado | acumulativo + social |
| E80 | Etapa 8 biblioteca y aislamiento | PG | B | Aprobado | acumulativo + biblioteca |

## Fase D · laboratorio aislado
- `bash supabase/tests/estudio-local.sh --fase-d` comprueba bloqueo real (3009 ms), reversión, rechazo de duplicación, bajas y carga simultánea. Con apuntes vinculados se restringe el borrado de obra y escritor. El capítulo se desvincula. En la simulación de auth.users → profiles se pierden apuntes y metas por cascada. Pendiente validar el flujo completo de baja antes de habilitarlo.
- Con los requisitos de --ui, usar ESTUDIO_D=mem, export o general en tres clústeres separados. En Chromium local, 200 viajes de ida y vuelta tras calentamiento, heap GC 3452468 → 3740376 bytes, DOM 404, 141 listeners, 2 temporizadores al final. Tras otras 20 interrupciones, 3745508 bytes y cero solicitudes pendientes. No demuestra estabilidad indefinida.
- Exportación Markdown de 24 capítulos en dos lotes, 4331676 bytes en 192 ms. Texto hostil escapado, nombre saneado, sin segunda descarga con JWT caducado. Dos autores con 20 capítulos extensos adicionales cada uno, estadísticas en 96 y 101 ms, 187 bytes por respuesta serializada. Valores orientativos locales.
- La edición actual conserva el vínculo al enviar null. Propuesta pendiente de autorización independiente: acción explícita de quitar con versión obligatoria y validación de propiedad en la misma transacción. Mantener la semántica actual para conservar y reemplazar. No se cambia el contrato instalado.

## D.1 · extensión independiente de E01–E80
Se implementa la propuesta de D en la migración local 580ffc64485381f3f023fcaaf03af030a4dc8a902f514c568fdb6f5fddcadf42. Sin instalación remota.

| Caso | Evidencia local aprobada |
|---|---|
| V01 | estudio.cjs · cuatro tipos sin vínculo, asociación, cambio y editar con null |
| V02 | estudio.cjs · desvincular, comparar campos y reasociar |
| V03 | estudio.cjs · otra historia, otro escritor y versión antigua |
| V04 | estudio.cjs · dos desvinculaciones sobre la misma versión |
| V05 | estudio.cjs · borrar apunte durante desvinculación |
| V06 | estudio.cjs · borrado de capítulo frente a desvinculación |
| V07 | estudio-ui.cjs · conservar selección y edición al resolver conflicto explícitamente |
| V08 | estudio-ui.cjs · cuatro tipos, desconexión y guardado explícito, captura desvincular-390 |
