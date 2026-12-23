# Etapa 9 · Estudio de escritores · Fase B local

Base c5e3d5f59d64d374c5fac783a906d8543a14f945. Migración 20261219210000_fanfic_estudio.sql.
SHA-256 `580ffc64485381f3f023fcaaf03af030a4dc8a902f514c568fdb6f5fddcadf42`.
Ver [matriz](estudio-matriz.md), [resultados locales](estudio-resultados.txt) y [huellas históricas](estudio-historicas.sha256).

## Reproducción

Desde la raíz, como usuario sin privilegios, con initdb, pg_ctl y postgres 17 en PATH, locale C.UTF-8, PostgREST 14.18, Node y pg. Para las suites históricas se necesitan también Playwright y Chromium (variable CHROMIUM). Usar una copia de trabajo descartable para las capturas históricas.

```sh
bash supabase/tests/estudio-local.sh
bash supabase/tests/estudio-local.sh --regresion
```

Cada orden inicializa y detiene su propio clúster temporal en un socket privado. No usa Supabase ni requiere claves reales. El adaptador JWT existe sólo en el fixture. La primera orden instala el esquema acumulativo y ejecuta estudio.cjs. La segunda reproduce las pruebas de las etapas anteriores en esquemas históricos y el recorrido 1–7 sobre 8. La prueba acumulativo de estudio.cjs recorre las ocho etapas sobre la 9, incluida una notificación interna simulada y el aislamiento de biblioteca. No reproduce todos los servicios generales de producción.

## Contrato

Todas las RPC llevan el prefijo fanfic_estudio_. Solo authenticated puede invocarlas entre los roles del cliente. Comprueban auth.uid() y es_administrador() en servidor. Las dos tablas tienen RLS sin políticas permisivas y sin privilegios para PUBLIC, anon o authenticated. Las funciones SECURITY DEFINER usan rutas vacías y objetos calificados. ff9_autor, ff9_control, ff9_palabras, ff9_pagina, ff9_totales y ff9_visibles son auxiliares sin ejecución para esos roles. Ninguna RPC consulta biblioteca, perfiles de lectores, progreso o preferencias de terceros.

* resumen devuelve cantidades y cinco obras recientes. obras admite intervalos de hasta 93 días, inicio incluido y final excluido, sobre publicación de la obra o su programación vigente. No reconstruye fechas históricas de todos los capítulos. El fallo de programación se indica con un booleano.
* estadisticas acepta historia propia o agregado personal. Los seguidores del escritor son globales. Los seguimientos de obras cuentan relaciones, no lectores únicos. El total editorial incluye borradores. Los votos, reacciones, reseñas y comentarios excluyen contenido no disponible y bloqueos. No se mezclan agregados mediante joins multiplicativos.
* actividad acepta comentario, resena o version. Devuelve metadatos de versiones de capítulos en borrador según las restricciones anteriores. La recuperación se delega en fanfic_capitulo. La retención previa de ocho versiones no cambia.
* apuntes recibe historia obligatoria y acciones listar, ver, crear, editar, desvincular, ordenar o eliminar. Lista metadatos. Para editar enviar título, contenido, datos y orden completos. Tipo fijo. Capítulo omitido o nulo conserva el vínculo, otro capítulo válido de la obra lo reemplaza. Si se elimina el capítulo, sólo se anula el vínculo y se incrementa la versión. Para borrar una historia se exige resolver primero sus apuntes y objetivos, incluso archivados. La fase C debe explicar este bloqueo de integridad antes de confirmar el borrado. No eliminar automáticamente planificación. Revisar en D las cascadas de baja de cuenta con el esquema general.
* objetivos acepta listar, crear, editar o eliminar. Historia nula indica solo metas globales. Unidad y origen inmutables. El cambio neto actual es el total vigente menos el inicial, incluso si es negativo. No mide horas ni producción histórica y no congela cifras al vencer. El estado se cambia explícitamente. Una meta activa vencida deja de contar en el resumen.
* Creación, edición, publicación, calendario y moderación reutilizan ficha, capitulo, gestion y despachar existentes. No hay nuevas publicaciones automáticas. Exportación TXT/Markdown, preferencias de dispositivo y representación segura como texto se reservan para C. No interpretar apuntes como HTML.

## Límites y carreras

* 1.000 apuntes por propietario y 200 por obra. Títulos de 1 a 120 caracteres, contenido hasta 16.384 bytes UTF-8, datos hasta 4.096 bytes en representación JSONB textual. Solo cadenas para motivacion, relaciones y personalidad en personaje, contexto y ambientacion en lugar, fecha narrativa en hito. Nota admite objeto vacío. Orden 0–1.000.000 con desempate por UUID dentro de cada tipo. Máximo teórico de contenido más datos por autor de 19,53 MiB antes de títulos, metadatos e índices.
* 100 objetivos por propietario y 20 por obra o ámbito global, incluidos archivados. Palabras o capítulos de 1 a 10.000.000. Inicio UTC al crear y fin entre ese día y 365 días después. Activo, completado o archivado.
* Página 1–10.000 de 20 elementos, excepto resumen y estadísticas. OFFSET estable en datos sin cambios. Refrescar la lista tras una edición. No hay instantánea compartida entre páginas.
* Versiones bigint desde 1. Las mutaciones comparan ID, propietario, obra y versión. Revisar explícitamente al recibir conflicto. Sin reenvío automático. Primero se bloquea la historia en modo compartido al escribir, luego el registro. Las altas exigen READ COMMITTED y serializan recuentos por propietario con un bloqueo asesor transaccional. Las ediciones independientes no toman ese bloqueo. Las operaciones concurrentes de destinos distintos no cambian versiones globales.
* ff9_orden y ff9_metas apoyan listados y límites por propietario. ff9_vinculo y ff9_historia cubren referencias desde capítulos e historias al desvincular o impedir eliminaciones.

## Mediciones

Siete llamadas por RPC y escala, mediana cliente local con caché caliente. Cada lote agrega 2, 20 o 100 escritores, 10 obras por escritor, 5 capítulos de 1.000 palabras por obra, 20 notas sintéticas muy comprimibles de 2 KiB y dos metas por obra. Cada lote se revierte. Las mediciones físicas incluyen el fixture previo y espacio asignado. No proyectar esos bytes a texto real ni interpretar las escalas como concurrencia de 100 usuarios. Los planes EXPLAIN ANALYZE con buffers corresponden a listados de apuntes, metas y ff9_totales de una obra en ese orden. Resumen y estadísticas se miden por escritor. El cálculo de palabras crece con el texto propio. No se modificó fanfic_capitulos. No hay polling, Realtime, Cron nuevo ni servicios de pago.

## Recuperación y límites de la evidencia

Ejecutar el archivo completo dentro de una única transacción gestionada por el instalador. SET LOCAL de 3 s para bloqueos y 30 s por sentencia. En el laboratorio se provocaron dos fallos antes del commit, se verificaron las huellas de 27 tablas de fixture y las definiciones de funciones, y se rechazó una instalación duplicada. La prueba instalar retira exclusivamente las seis RPC, ambas tablas vacías y las auxiliares sin CASCADE en el clúster desechable, comprueba las huellas y reinstala. recuperar verifica, dentro de una transacción revertida, la restauración JSONB de dos filas ficticias con IDs, fechas y versiones. No se ensayó recuperación de producción.

Si una instalación futura fuera ambigua, detenerse, inspeccionar catálogo e historial y no reintentar. Con datos existentes detener escrituras por un mecanismo autorizado, preservar y verificar externamente las tablas y dependencias, ensayar la restauración con las mismas referencias en un clon y solicitar autorización independiente antes de retirar objetos o recuperar. No reutilizar el desinstalador de laboratorio en producción.

Riesgos heredados sin intervención en B según fase A. Privilegios TRUNCATE efectivos en 23 tablas generales, lectura true de biblioteca general, falta de respaldo integral, custodia externa pendiente, atomicidad conjunta de apply_migration e historial no demostrada y validación pendiente de cuentas auténticas. El laboratorio no valida estos puntos ni el despliegue.

## Fase C · Interfaz de escritura

La entrada privada es `fanfiction.html#estudio`. Resumen, Mis obras, Calendario, Estadísticas, Objetivos y productividad, Planificación, Actividad, Exportar y Preferencias comparten el contenedor de rutas del catálogo. El selector de obra conserva el contexto entre herramientas. Desde una obra, Capítulos enlaza con Mis historias y con las versiones del editor. Publicación y moderación conservan las acciones existentes. La planificación reúne personajes, lugares, cronología y notas.

Las seis RPC se consultan al entrar en cada vista. Para búsquedas de obras y metadatos de capítulos se usan también lecturas paginadas con autor explícito y RLS. El panel cuenta borradores visibles y muestra hasta tres próximas publicaciones y tres comentarios recientes. El calendario combina la programación vigente en horario local con metas globales o de la obra seleccionada en fechas UTC. No consulta objetivos por cada obra. Para búsquedas de planificación se recorren páginas de 20 títulos del tipo seleccionado, hasta el límite de la obra. Las respuestas de una ruta abandonada se descartan. Los textos se insertan como texto plano. Los cambios sin guardar viven en el formulario. El cierre o cambio de identidad descarta esa memoria.

En un conflicto se conserva la edición y se muestra el registro vigente si existe. Adoptar la nueva versión exige otra acción para guardar. No hay reintento de escritura al recuperar conexión. Ante respuesta ambigua comprobar el servidor antes de repetir una creación. La opción Sin capítulo asociado usa desvincular cuando existe un vínculo. La eliminación del capítulo también lo quita. El rechazo de integridad al borrar una obra enlaza con los recuentos y acciones individuales, también para metas archivadas.

La descarga local verifica autor, versión de la obra y metadatos de los capítulos visibles. Sólo exporta texto de capítulos seleccionados en su orden, sin imágenes ni formato enriquecido. Markdown escapa puntuación y HTML. No es una copia integral de la obra. Sólo tema y espaciado se guardan localmente por cuenta en el Estudio.

### Reproducción aislada

Con las dependencias de B y el SDK UMD local de @supabase/supabase-js 2.49.4, desde la raíz del repositorio, ejecutar las tres órdenes siguientes. El workflow configura SDK_FILE, CHROMIUM, PATH y NODE_PATH.

```sh
bash supabase/tests/estudio-local.sh
bash supabase/tests/estudio-local.sh --regresion
bash supabase/tests/estudio-local.sh --ui
```

El último modo usa el adaptador de navegador local de la etapa 7 con JWT efímeros, PostgreSQL sin TCP y PostgREST en loopback. Chromium intercepta el SDK, las rutas locales y las solicitudes de autenticación ficticias. Sin sesión real ni proyecto remoto. Se verificaron E09, E10, E45–E48, E57, E61 y E64–E68. La navegación interrumpida se comprobó puntualmente. E62 y E63 requieren pruebas prolongadas de fase D. Las capturas incluyen ocho combinaciones de ancho y tema del panel, cuatro de Mis obras y siete vistas de detalle. El artefacto incorpora SHA256SUMS y retención de siete días.

Siguen pendientes los riesgos heredados registrados en B, las cascadas de baja de cuenta y el consumo sostenido con obras extensas. La comprobación de accesibilidad es básica, sin certificación ni pruebas con lector de pantalla real. La fase C no autoriza instalar SQL, desplegar ni fusionar.

## D.1 · desvinculación
La huella de cabecera sustituye a 21489a958329048961fdb1e573cb2ef233060667dd75777f848d4fa904641915. Ninguna autorización anterior habilita la instalación.

fanfic_estudio_apuntes conserva firma y permisos. Para quitar solo el vínculo enviar p_accion='desvincular', p_historia, p_id y p_version. p_capitulo debe omitirse o ser nulo. p_tipo opcional verifica el tipo. Requiere escritor administrador propietario y vínculo vigente. Los campos editables opcionales p_titulo, p_contenido, p_datos (objeto completo) y p_orden se guardan en el mismo UPDATE cuando se proporcionan. Si se omiten o son nulos quedan intactos. El trigger incrementa la versión una vez. Un conflicto requiere comparar y confirmar de nuevo. editar + NULL sigue conservando el capítulo.

Antes de cualquier instalación futura verificar autorización independiente para el nuevo hash, historial, ausencia de objetos parciales, respaldo actualizado y límites de 3 y 30 segundos. Una única ejecución transaccional. Ante ambigüedad inspeccionar esquema e historial sin reintentar. Verificar permisos y conservación de datos. Sin cambios al procedimiento de recuperación de D, sin reversión destructiva automática.

Pendientes independientes: TRUNCATE en 23 tablas, lectura de biblioteca general, respaldo completo, custodia externa, atomicidad remota, pérdida de planificación por baja de cuenta y validación con escritores auténticos.
