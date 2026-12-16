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

Solo fanfic_social recibe EXECUTE para authenticated y exige es_administrador() antes de resolver cualquier identificador. El propietario se obtiene de auth.uid(). Las seis tablas y fanfic_limites usan RLS sin políticas permisivas y sin privilegios directos. Los límites conservan como máximo una ventana de marcas por cuenta y grupo, incluidas las retiradas. Los mensajes repetidos en el mismo hilo en menos de un minuto se tratan como reintentos. Las páginas entregan 20 elementos y uno de control.

La transacción bloquea historia y capítulo publicados antes de los cambios, valida el hilo y controla versiones también al moderar. Los votos, reacciones y seguimientos son operaciones de estado deseado. La restricción única de los avisos evita repetir un aviso por actor, destinatario, tipo y objeto mientras se conserve. No se incluyen textos de comentarios en avisos. El nuevo prefijo ff_social_ queda excluido del disparador push. Los avisos previos mantienen su ruta. Las notificaciones de publicaciones usan inserciones en conjunto en la misma transacción. Medir el coste de distribución con muchos administradores antes de cualquier ampliación de acceso.

## Reversión y revisión previa

- No se ha autorizado ninguna instalación remota. El archivo de migración contiene BEGIN y COMMIT. Ante un error hay que abortar la transacción completa.
- Antes de pedir la instalación, comparar el esquema real y guardar una copia privada de restricciones, políticas, disparadores, permisos y datos afectados. Revisar especialmente notificaciones_push, avisar_push, push_enviada, las claves de profiles, las restricciones de tipos y las políticas generales. La migración comprueba la firma básica del disparador y aborta ante incompatibilidad. Confirmar también que ningún otro proceso externo envíe avisos del piloto.
- social.cjs ensaya social-reversion.sql dentro de un punto de restauración, verifica que rechaza una instalación con datos y restaura una vacía. Comprueba la eliminación de la función auxiliar y el disparador original. El archivo de ensayo exige socket local, sin TCP y base de fixture. No ejecutarlo en producción.
- Si una futura instalación confirmada necesitara retirarse, detener el uso de la interfaz social, preservar las interacciones y preparar una migración compensatoria revisada contra el respaldo. Con datos existentes, revocar el acceso a la RPC y desactivar únicamente los disparadores sociales de publicación tras autorización. Mantener RLS, exclusión de push y referencias hasta decidir la recuperación. No eliminar tablas con contenido ni alterar el historial. Revertir los archivos web a la versión previa mediante PR independiente.
- No se ha probado el servicio push real, una segunda sesión real ni la distribución masiva en producción. Las cifras locales no son una garantía de rendimiento remoto.
