# Piloto cerrado de Fanfiction

La migración 20261213234418 ya está instalada. No reaplicar. Las pruebas con escrituras son exclusivamente locales.
La rama parte de 63b93be. El menú sigue reservado a administradores.
El único administrador actual puede aprobar su propia primera historia en un paso separado y gestionar su propia sanción.
La declaración Yuri/GL es obligatoria en cada guardado y no clasifica el texto automáticamente.

## Procedimiento histórico

1. Mantener el frontend anterior. Comprobar que las tres tablas siguen vacías, RLS activo, solo las nueve políticas del rollback y los mismos permisos y funciones. Revisar diferencias contra el rollback y abortar si hay cambios.
2. Guardar una copia de las definiciones y ACL actuales. Ejecutar la migración completa en una única transacción. En psql usar -1 y ON_ERROR_STOP=1. El bloqueo exclusivo puede interrumpir brevemente lecturas y escrituras del piloto. La espera se limita a cinco segundos por bloqueo.
3. Comprobar las tres políticas SELECT, la ausencia de DML directo para anon y authenticated, los permisos de las tres RPC y el cierre a usuarios comunes. Probar dentro de transacciones con ROLLBACK antes de habilitar escrituras del editor.

## Recuperación

Si falla la transacción, ejecutar ROLLBACK si sigue abierta y verificar el catálogo.
Después del commit, detener las escrituras del piloto y restaurar únicamente fanfiction.html y js/fanfiction-piloto.js a la revisión anterior.
Comprobar que no hubo cambios posteriores de esquema ni permisos. Con tablas vacías, ejecutar supabase/rollback/fanfic_etapa_uno.sql completo con ON_ERROR_STOP=1.
El script restaura las dos RPC originales, nueve políticas y permisos de columna.
Elimina las tres políticas nuevas, fanfic_operar, el índice parcial y la columna version. No usa CASCADE.
Comparar pg_policies, pg_get_functiondef, proacl, relacl y attacl con la copia anterior. Verificar tablas vacías y los diagnósticos originales. Registrar la reversión en el historial de despliegues.

Con datos, el rollback aborta. Mantener cerrado el piloto, preservar filas y versiones con una copia verificada y preparar una migración compensatoria revisada en una copia aislada. No vaciar tablas para forzar la reversión.

## Pruebas locales

Usar un clúster PostgreSQL vacío y descartable, PGHOST apuntando a un socket Unix local, pg y jsdom disponibles en Node. La fixture simula auth.uid y dos administradores y reproduce restricciones del esquema inspeccionado. Nunca cargarla en Supabase.

1. Cargar supabase/tests/fanfic_fixture.sql una vez.
2. Ejecutar la migración en una transacción, el rollback, y la migración de nuevo.
3. Ejecutar `node supabase/tests/fanfic.cjs` y `node supabase/tests/fanfic_ui.cjs` desde la raíz.
4. Verificar que el rollback ahora falla con Piloto con datos. Descartar el clúster local.

## Correspondencia del historial

El archivo 20261213234418_fanfic_etapa_uno.sql reemplaza al anterior 20261213000100_fanfic_etapa_uno.sql. No son dos migraciones. Se envió el contenido original de be5d725 dentro de una única sentencia DO con delimitador $atomic$, BEGIN y END, sin capturar errores y sin COMMIT interno, mediante apply_migration con nombre fanfic_etapa_uno. El historial registró una sola sentencia. El SHA-256 de sus bytes UTF-8, sin salto final, coincide con el archivo actualizado.

    0306f6c04ebc712ec53c82ce9768715e690047d6820c3404e300c10dfaa36991

Las cuatro migraciones anteriores se archivaron desde statements[1] del historial de Supabase. No reaplicar en el proyecto existente. Verificar los cinco archivos con `sha256sum -c supabase/fanfic.sha256` desde la raíz. La fixture local ya reconstruye las tablas iniciales, por lo que las pruebas locales con esa fixture utilizan únicamente 20261213234418.

## Concurrencia

fanfic.cjs utiliza dos conexiones persistentes al mismo clúster desechable y cuatro conflictos. Probar guardar frente a revisión, sanción frente a aprobación y publicación doble tanto de historia como de capítulo. A conserva el bloqueo hasta observar su PID en pg_blocking_pids del PID conocido de B. La lectura de pg_stat_activity puede conservar una lista anterior a la conexión B dentro de la transacción. Se reprodujo localmente y pg_stat_clear_snapshot actualizó la lista. La prueba corregida evita enumerar sesiones.

El sondeo cada 5 ms tiene un presupuesto de 600 ms. Los límites de espera de bloqueo, sentencia y transacción inactiva son 1,5 s, 3 s y 4 s. Un timeout no cuenta como rechazo funcional. El informe usa reloj monotónico del cliente. La primera operación, sincronización, confirmación y tiempo posterior a la confirmación se miden por separado. El total de B incluye la espera. Las mediciones incluyen transporte y no equivalen a tiempo de CPU.

Para repetir en un entorno remoto se necesitan dos conexiones persistentes, transacciones con PID estable y datos desechables autorizados. No usar el cargador local de roles, la fixture ni test.uid en producción. Registrar ambos PID antes de iniciar A. Usar el mismo protocolo de observación y abortar si no hay solapamiento.

## Chromium

Desde la raíz, con Playwright, /usr/bin/chromium y SDK_FILE apuntando al archivo JavaScript de @supabase/supabase-js@2 de jsDelivr. Usar el almacén de CA de confianza del entorno.

- Ejecutar node supabase/tests/anonimo.cjs para la comprobación sin sesión. Solo permite lecturas remotas. Comprueba denegaciones de las tres tablas y carga ocho páginas sin entrar en cuentas.
- Para chromium.cjs preparar una base local nueva con la fixture y la migración, sin ejecutar antes fanfic.cjs en esa base. Si el clúster ya tiene los roles anon y authenticated, omitir las dos líneas CREATE ROLE. Usar PostgREST 13.0.7 con un usuario local que pueda cambiar a esos roles. Configurar en la misma shell y ejecutar PostgREST en segundo plano.

```sh
export PGRST_DB_URI="postgresql://postgres@/$PGDATABASE?host=$PGHOST"
export PGRST_DB_ANON_ROLE=anon PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3456
export PGRST_JWT_SECRET=$(openssl rand -hex 32)
postgrest &
pid=$!
trap 'kill "$pid"' EXIT
sleep 1
node supabase/tests/chromium.cjs
```

Las sesiones son locales con JWT efímeros. Se reemplaza el endpoint Auth de usuario en el navegador. Los datos y las RPC pasan por PostgREST y PostgreSQL reales en local. No equivale a probar GoTrue ni sesiones autenticadas de Supabase remoto. No guardar secretos ni copias de datos reales en Git.

## Pares de consultas para el conector SQL

El generador fanfic_pares.cjs reproduce las sentencias de la validación remota. No crea datos ni ejecuta SQL por su cuenta. Mantener fuera del repositorio el manifiesto JSON privado con u (UUID de administrador autorizado), tag (GL-QA- seguido de ocho hexadecimales) e ids (cuatro UUID de historias en orden y luego cinco de capítulos, uno por historia y un segundo para la cuarta). Generar A y B por separado, por ejemplo con `node supabase/tests/fanfic_pares.cjs 1 A < manifiesto.json`. No publicar las sentencias generadas.

Usar únicamente un lote temporal autorizado, comprobado y respaldado. Preparar un escritor sin habilitar ni bloquear, tres historias en borrador y una publicada, versión 1, con el primer capítulo de la cuarta publicado. Cada título de capítulo lleva el tag y sufijo -C1 a -C5. Los textos iniciales son GL. Generar ambas consultas por escenario y enviarlas simultáneamente desde conexiones distintas. No ejecutar otros pares con las mismas señales en paralelo.

1. A guarda el primer capítulo y B intenta enviar la primera historia a revisión.
2. Enviar previamente la segunda historia a revisión. A sanciona y B intenta aprobar la versión 2.
3. Revocar la sanción y aprobar la segunda historia. A y B publican la tercera.
4. A y B publican el segundo capítulo de la cuarta historia.

Las señales transaccionales permiten descubrir el PID de la conexión contraria sin enumerar pg_stat_activity. El encuentro previo espera hasta 20 s sin bloquear filas. Tras la operación de A se verifica directamente pg_blocking_pids cada 5 ms durante un máximo de 600 ms. El lock_timeout es de 1500 ms. Comprobar que los PID cruzados coinciden, A confirma el bloqueo y B rechaza por versión o sanción. Una ausencia de solapamiento invalida la prueba. No repetir a ciegas, contrastar primero el estado de cada UUID. Guardar una copia final y limpiar solo el lote comprobado con una transacción protegida por su huella y conteos.
