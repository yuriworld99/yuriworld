# Etapa 7 · piloto de interacciones sociales

Solo administradores. La ficha y el lector hacen la primera consulta social al abrir su sección. La pantalla de moderación consulta únicamente al abrir la cola social. No hay polling ni suscripciones nuevas. Se mantiene el progreso fuera del panel. Las imágenes de esta carpeta son montajes a escala de los escenarios ficticios.

- [Lector en claro, oscuro y sepia](social-lector.jpg) en 360, 390, 430 y 1280 px.
- [Ficha en claro y oscuro](social-ficha.jpg) en 360 y 1280 px.

## Pruebas sin Supabase remoto

Desde la raíz, con Node, pg, Playwright, Chromium en /usr/bin/chromium, initdb y pg_ctl en PATH, PostgREST 13, curl, openssl y el SDK supabase-js 2 ya descargado en un archivo local. Usar un usuario sin privilegios de sistema y el puerto local 3456 libre.

```sh
SDK_FILE=/ruta/local/supabase.js bash supabase/tests/social-local.sh
```

El script crea un clúster temporal sin TCP, carga el fixture de etapa 4 y ejecuta las pruebas en serie. Las inclusiones se resuelven desde catalogo-ci.sql. La prueba de concurrencia crea una copia de la base local y verifica los bloqueos mediante pg_blocking_pids. El navegador intercepta los recursos externos. El doble de push registra tipos en una tabla local sin peticiones HTTP. La integración final usa el SDK real contra PostgREST en loopback y confirma cambios únicamente en el clúster descartable. No ejecutar social-integracion.cjs por separado en una base reutilizable. Las capturas originales quedan en capturas-social, capturas-catalogo y capturas-lector. No subir datos reales.

## Contrato de acceso

Solo fanfic_social recibe EXECUTE para authenticated y exige es_administrador() antes de resolver cualquier identificador. El propietario se obtiene de auth.uid(). Las seis tablas sociales, fanfic_limites y fanfic_entregas usan RLS sin políticas permisivas y sin privilegios directos. Los límites conservan como máximo una ventana de marcas por cuenta y grupo, incluidas las retiradas. Los mensajes repetidos en el mismo hilo en menos de un minuto se tratan como reintentos. Las páginas entregan 20 elementos y uno de control.

La transacción bloquea historia y capítulo publicados antes de los cambios, valida el hilo y controla versiones también al moderar. Los votos, reacciones y seguimientos son operaciones de estado deseado. fanfic_entregas reserva una clave única por destinatario, actor, evento y objeto para acciones reversibles y publicaciones. La reserva comparte la transacción con el aviso y sobrevive al borrado en la bandeja. Solo contiene identificadores y tipo, y se elimina al borrar cualquiera de las dos cuentas. Los comentarios y respuestas solo notifican al crearse con una identidad nueva. No se incluyen textos de comentarios en avisos. El prefijo ff_social_ queda excluido del disparador push. La restricción ff7_formato exige push_enviada IS TRUE incluso al actualizar, y fanfic_aviso_inmutable de etapa 4 impide convertir el aviso a otro tipo. El destinatario conserva la lectura y el borrado. Los avisos previos mantienen su ruta. Las notificaciones de publicaciones usan inserciones en conjunto en la misma transacción. Medir el coste de distribución con muchos administradores antes de cualquier ampliación de acceso.

## Reversión y revisión previa

- No se ha autorizado ninguna instalación remota. El archivo de migración requiere un cliente que incluya el historial en la misma transacción. Ante un error hay que abortar la transacción completa.
- Antes de pedir la instalación, comparar el esquema real y guardar una copia privada de restricciones, políticas, disparadores, permisos y datos afectados. Revisar especialmente notificaciones_push, avisar_push, push_enviada, las claves de profiles, las restricciones de tipos y las políticas generales. La migración comprueba la firma básica del disparador y aborta ante incompatibilidad. Confirmar también que ningún otro proceso externo envíe avisos del piloto.
- social.cjs ensaya social-reversion.sql dentro de un punto de restauración, verifica que rechaza una instalación con datos y restaura una vacía. Comprueba la eliminación de la función auxiliar y el disparador original. El archivo de ensayo exige socket local, sin TCP y base de fixture. No ejecutarlo en producción.
- Si una futura instalación confirmada necesitara retirarse, detener el uso de la interfaz social, preservar las interacciones y preparar una migración compensatoria revisada contra el respaldo. Con datos existentes, revocar el acceso a la RPC y desactivar únicamente los disparadores sociales de publicación tras autorización. Mantener RLS, exclusión de push y referencias hasta decidir la recuperación. No eliminar tablas con contenido ni alterar el historial. Revertir los archivos web a la versión previa mediante PR independiente.
- No se ha probado el servicio push real, una segunda sesión real ni la distribución masiva en producción. Las cifras locales no son una garantía de rendimiento remoto.


## C.2 · compatibilidad y operación

Entorno local validado con PostgreSQL 17.11 y PostgREST 14.18. social-fixture.sql se carga únicamente en la base desechable. Reproduce las claves, columnas y políticas relevantes de C.1 y utiliza un receptor local de tipos de aviso. social.cjs comprueba 6401 avisos y 11 denuncias sintéticas, compara las columnas originales, definiciones, índices, políticas y disparadores, y ensaya un error antes del cierre. social-pares.cjs verifica también los archivos completos, la reversión explícita tras error y la republicación con 5001 destinatarios habilitados y 5000 excluidos.

Antes de instalar se requiere autorización separada. Releer el SHA del PR, el historial remoto, los tipos admitidos, los permisos y el contrato del disparador. Guardar en ubicación privada un inventario de tablas, ACL, políticas, índices, restricciones y funciones afectadas, incluidos avisar_push, fanfic_proteger_aviso y sus disparadores. Conservar las definiciones sensibles cifradas fuera del repositorio, comprobar el manifiesto SHA-256 y la posibilidad de restaurar desde un respaldo vigente del proveedor. Registrar recuentos y huellas agregadas de las columnas anteriores sin exportar datos personales. No usar el respaldo de etapa 6 como respaldo actualizado.

Aplicar exclusivamente 20261216010000_fanfic_social.sql una sola vez con el mecanismo de migración autorizado. El archivo carece de delimitadores externos y fija mediante SET LOCAL lock_timeout de 3 s y statement_timeout de 30 s por sentencia. Ante un fallo, revertir la transacción abierta y comprobar objetos e historial antes de cualquier reintento. Tras una pérdida de conexión o resultado incierto, verificar primero si hubo confirmación. Nunca repetir a ciegas. Cotejar SQL registrado, ACL, políticas, disparador, avisos, denuncias y Cron. No generar pruebas remotas sin permiso.

La reversión de ensayo rechaza también una instalación con solo reservas de entrega. Ante una reversión futura, preservar esas reservas junto a las demás interacciones. Mantener la exclusión del push en vigor mientras existan avisos sociales. No ejecutar el archivo de ensayo en el proyecto real.

## Fase B · ampliación del PR 7

La ficha abre por separado reseñas y comentarios. La RPC distingue el hilo de ficha (capítulo nulo) del hilo del lector. La clave externa compuesta exige la misma historia y ámbito y un padre raíz. El distintivo de escritor se calcula con la autoría de la historia. La sanción de publicación no se extiende a la conversación. Para comentarios se usan denunciar_comentario y reaccion_comentario con el identificador de comentario, historia y capítulo cuando corresponda. El aviso ff_social_reaccion_comentario se dirige al comentarista. El borrado del aviso no reinicia la entrega.

Se conserva la preferencia de dispositivo de js/push.js y suscripciones_push. No se encontró un interruptor independiente de avisos internos por tipo en los componentes revisados. El disparador general no consulta push_enviada antes de llamar por HTTP. Por ello se conserva el filtro del PR y se prueba la ruta de los 16 tipos anteriores con un receptor local, sin HTTP real.

Pruebas en PostgreSQL 17.12, PostgREST 14.18 y Chromium local con social-local.sh:

- F01–F10, S01–S10 y M01–M03 en social.cjs, social-browser.cjs y social-integracion.cjs. Se incluyen 41 comentarios con páginas de 20, 20 y 1, respuestas cruzadas, autor sancionado y bloqueos en ambos sentidos.
- C01–C05 y P01 en social-pares.cjs, con dos conexiones y detección de bloqueos. Se comprueban también permisos, avisos y republicación.
- N01–N04 y B01 en social.cjs, social-pares.cjs y social-integracion.cjs. Se provoca un fallo antes del COMMIT y se verifica la recuperación de definiciones y datos ficticios.
- P02, R02 y V01–V03 en social-browser.cjs y lector.cjs. Las capturas de ficha incluyen comentarios en 360 y 1280 px. Se comprueba el área de desplazamiento antes y después del panel.
- R01 y R03 tienen alcance parcial. El ejecutor incluye catálogo, lector y contratos compartidos en el esquema reducido. Adicionalmente se ejecutaron fanfic.cjs, fichas-db.cjs, capitulos-db.cjs, capitulos-orden.cjs --instalada, publicacion-db.cjs y publicacion-acceso.cjs en bases descartables con las migraciones correspondientes hasta cada etapa, sin instalar la etapa 7 en esas bases históricas. No equivale a una regresión completa del sitio en producción.

La reversión local también retira ff7_cap_historia. Antes de instalar revisar el tiempo de bloqueo del índice compuesto sobre fanfic_capitulos. Permanecen pendientes la segunda cuenta común real y la validación con contenido real autorizado de etapa 6.

## C.2-T · transacción de la CLI e historial

Con Supabase CLI 3.6.0 en PATH, ejecutar desde la raíz:

```sh
SDK_FILE=/ruta/local/supabase.js bash supabase/tests/social-local.sh --cli
```

El ensayo crea otro clúster descartable. La preparación utiliza un socket privado. Solo la fase de CLI escucha en 127.0.0.1:57432 con SCRAM y una contraseña efímera. El entorno del subproceso no hereda las credenciales de Supabase. El workflow verifica el SHA-256 del archivo comprimido de la CLI y el de la migración.

El inventario de social-cli.cjs contiene solo versiones, nombres y huellas SHA-256 de las diez migraciones anteriores. Cada una tenía una única sentencia almacenada cuyo contenido coincide byte por byte con el archivo local. Se copian a un directorio temporal con los prefijos registrados. Cambian cinco prefijos, sin tocar los archivos históricos ni el historial remoto. El ensayo exige que el dry-run muestre solo la migración social.

En cada copia se observa el xid y se validan los límites en el primer DDL, un índice intermedio, el último GRANT y el INSERT de historial. Los fallos se provocan con objetos de prueba externos al SQL. Se compara el catálogo y los datos anteriores, se retira el fallo local y se comprueban el reintento y la segunda ejecución sin duplicados. Las pruebas de bloqueo y de sentencia consumen aproximadamente 33 segundos. El historial simulado ya existe, como en el proyecto original. La preparación interna de la tabla de historial de la CLI es independiente del lote.

El código de migration-apply.ts de la CLI 3.6.0 ejecuta secuencialmente archivos con control explícito de transacción. Sin esos delimitadores, la migración 7 se ejecuta en un solo lote compatible que incluye el registro de versión. No agregar sentencias incompatibles como CREATE INDEX CONCURRENTLY. No ejecutar con autocommit ni asumir que el conector HTTP usa el mismo código.

La correspondencia debe verificarse de nuevo contra el historial vigente antes de una eventual instalación. El acceso de la CLI a un proyecto alojado requiere autorización propia de plataforma para obtener un rol temporal o una conexión PostgreSQL autorizada. El conector no transfiere esa sesión a la CLI. No se ha probado una instalación remota ni se dispone de un respaldo completo de producción. El respaldo parcial de definiciones no permite reconstruir todas las filas. Mantener bloqueada la instalación hasta resolver el acceso al mecanismo verificado y obtener autorización independiente. No reparar el historial manualmente.
