# Piloto cerrado de Fanfiction

La migración requiere autorización previa. El script de tests es exclusivamente local.
La rama parte de 63b93be. El menú sigue reservado a administradores.
El único administrador actual puede aprobar su propia primera historia en un paso separado y gestionar su propia sanción.
La declaración Yuri/GL es obligatoria en cada guardado y no clasifica el texto automáticamente.

## Antes de aplicar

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
