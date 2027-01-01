# Colaboraciones · evidencia de laboratorio

Ejecutar desde la raíz con las versiones y variables del workflow fanfic-equipo.yml. Usar bash supabase/tests/equipo.sh --ui para la secuencia SQL y Chromium. Los controles históricos corren en clústeres separados con estudio-local.sh. El esquema de equipo instala las etapas 1–10 y utiliza identidades sintéticas. Las filas son criterios de evaluación, varias comparten una misma prueba. Parcial indica el límite observado.

|Caso|Comprobación|Resultado local|
|---|---|---|
|C001|Anon bloqueado en las 14 RPC|OK|
|C002|Usuario común bloqueado|OK|
|C003|Administrador autorizado|OK|
|C004|JWT vencido al navegar|OK|
|C005|Baja de administrador durante guardado|OK|
|C006|RLS en las diez tablas|OK|
|C007|Sin DML directo|OK|
|C008|Sin TRUNCATE|OK|
|C009|Auxiliares sin EXECUTE|OK|
|C010|Identidad derivada de auth.uid|OK|
|C011|Equipo propio|OK|
|C012|Obra ajena rechazada|OK|
|C013|Equipo único|OK|
|C014|Invitación|OK|
|C015|Auto invitación rechazada|OK|
|C016|Duplicado rechazado|OK|
|C017|Aceptación|OK|
|C018|Rechazo|OK|
|C019|Cancelación|OK|
|C020|Vencimiento|OK|
|C021|Solicitud válida|OK|
|C022|Convocatoria cerrada|OK|
|C023|Ocho integrantes|OK|
|C024|Propietario|OK|
|C025|Coautor|OK|
|C026|Editor|OK|
|C027|Corrector|OK|
|C028|Beta|OK|
|C029|Colaborador|OK|
|C030|Elevación denegada|OK|
|C031|Asignación|OK|
|C032|Retiro|OK|
|C033|Capítulo de otra historia|OK|
|C034|Capítulo sin asignar|OK|
|C035|Guardar Delta|OK|
|C036|Publicado protegido|OK|
|C037|Moderado protegido|OK|
|C038|Versiones privadas|OK|
|C039|Apuntes y objetivos|OK|
|C040|Claves sin SELECT y texto ausente de storage|OK|
|C041|Solicitar revisión|OK|
|C042|Pedir corrección|OK|
|C043|Aprobar|OK|
|C044|Autorrevisión denegada|OK|
|C045|Propuesta|OK|
|C046|Aceptar párrafo|OK|
|C047|Rechazar|OK|
|C048|Retirar|OK|
|C049|Versión vieja|OK|
|C050|Sin publicación por revisión|OK|
|C051|Comentario interno|OK|
|C052|Respuesta|OK|
|C053|Resolución|OK|
|C054|Sin comentario público|OK|
|C055|Crear tarea|OK|
|C056|Asignación|OK|
|C057|Completar tarea propia|OK|
|C058|Acción ajena rechazada|OK|
|C059|Conversión de huso horario|OK|
|C060|Objetivos privados|OK|
|C061|Mismo capítulo|OK|
|C062|Distintos capítulos|OK|
|C063|Conflicto histórico en ambos sentidos|OK|
|C064|Doble aceptación|OK|
|C065|Última plaza simultánea|OK|
|C066|Expulsión durante guardado|OK|
|C067|Borrado de capítulo en carrera|OK|
|C068|Sin conexión y reintento manual|OK|
|C069|Cierre con cambios y respuesta pendiente en Estudio|OK|
|C070|Cambio de identidad|OK|
|C071|Transferencia de obra apta|OK|
|C072|Sin autoridad o sin AMR|OK|
|C073|Transferencia vencida|OK|
|C074|Dos aceptaciones|OK|
|C075|Apunte protegido|OK|
|C076|Sanción impide transferir|OK|
|C077|Abandono|OK|
|C078|Expulsión|OK|
|C079|Disolver conserva obra|OK|
|C080|Bajas de titular e integrante bloqueadas y actor desvinculado tras disolver|OK|
|C081|Alta y edición de perfil|OK|
|C082|Privado por defecto|OK|
|C083|Excluir borrador y capítulos no visibles|OK|
|C084|Total opcional|OK|
|C085|Buscar y paginar 20+5|OK|
|C086|Bloqueo bilateral|OK|
|C087|Consentimiento de crédito|OK|
|C088|Bandeja y unicidad|OK|
|C089|Sin push ni aviso general|OK|
|C090|Alias hostil como texto|OK|
|C091|Límites y carga|OK|
|C092|Paginación e índices|OK|
|C093|200 ciclos y heap tras GC|OK|
|C094|360, 390 y 430|OK|
|C095|1280 y temas|OK|
|C096|Fallo transaccional y duplicado|OK|
|C097|Dos clústeres, 59 filas, FKs, secuencia y escritura posterior|OK|
|C098|Históricas 1–4|OK|
|C099|Históricas 5–9|OK|
|C100|Regresión general con etapa 10 instalada|Parcial · contratos y navegador aislado. Falta integración con servicios reales.|

## D.1

C071–C076 se ejecutan con un permiso temporal exclusivo del laboratorio que se revoca antes del navegador. La migración bloquea la transferencia.

|Caso|Comprobación|Resultado local|
|---|---|---|
|D101|Disolución, archivo y reapertura sin mostrar el hilo anterior|OK|
|D102|Borrador, versión obsoleta, FK de apunte, eliminación explícita y crédito archivado|OK|
|D103|Cascada auth.users simulada, bloqueo del titular y baja tras traspaso y salida explícita del ex titular|OK|
|D104|Cancelación, AMR vencido, bloqueo, baja administrativa y versión privada|OK sintético|
|D105|Consentimiento, seis agregados, moderación y bloqueo|OK|
|D106|Agenda, revisión, asignación, vencimiento, programación y revocación|OK|
|D107|Fragmento alterado, reemplazo exacto y rechazo obsoleto|OK|
|D108|RLS y revocaciones contiguas al CREATE de cada tabla, 14 RPC y nueve auxiliares|OK|
|D109|Fallo de instalación, fallo de restauración interrumpida y comparación posterior|OK|
|D110|Once contratos generales, navegación y avisos simulados|OK en laboratorio|
|D111|AMR real, eliminación real y servicios externos|No ejecutado. Fuera de autorización|

C100 usa la sesión JWT del PostgREST descartable y Chromium para menú, perfil de biblioteca y recomendaciones. Las tablas de publicaciones, respuestas, me_gusta, seguidores y bloqueos son contratos mínimos. Se compara la configuración de once objetos generales y se ejecutan una denuncia y un aviso con destino local. No se ejercitan servicios de identidad, almacenamiento ni entrega externos.

## Integridad de las colaboraciones ante bajas

Pruebas adicionales de `equipo.sh --baja` en PostgreSQL descartable. La sesión de Auth se representa sólo mediante relaciones entre tablas ficticias.

|Comprobación|Resultado local|
|---|---|
|Protección de obra, borrador, integrante y asignación sin privilegios administrativos. Baja ajena permitida|OK|
|Tarea pendiente, propuesta y revisión pendientes. Conservación de textos, comentario y crédito al desvincular el perfil|OK|
|Invitación vigente por cualquiera de sus partes y vencimiento al desvincular|OK|
|Invitación y baja concurrentes en los dos órdenes|OK|
|Alta en equipo y baja concurrentes en los dos órdenes|OK|
|Sin ejecución de transferencia o auxiliar de vencimiento por anon ni authenticated|OK|

## Secuencia de contribuciones

En el laboratorio se reprodujeron los permisos predeterminados de secuencias del proyecto. Con el SQL anterior la prueba detectó SELECT concedido a anon. Con la corrección, en los dos clústeres de `equipo.sh --restore` se rechazaron la consulta directa, nextval y setval para anon y authenticated (SQLSTATE 42501). Se conservaron los permisos de service_role, los privilegios de otra secuencia de control y la escritura posterior a la restauración. No ensayar nextval ni setval en producción.
