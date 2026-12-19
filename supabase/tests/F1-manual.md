# F.1 · Laboratorio manual de biblioteca
Base 3e807ca061a48ef01fbbe03e8dacc3782aed501b. Prohibido ejecutar en Supabase. Sin workflow.
En una copia descartable de ese commit con las dependencias de biblioteca.md, guardar el bloque SQL como f1.sql en la raíz. Copiar las primeras 28 líneas de supabase/tests/social-local.sh a un archivo temporal en esa raíz y añadir el bloque Bash. Revisar que termina el primer heredoc JS antes de añadirlo. Solo con autorización local explícita invocar con F1=SOLO_LOCAL bash archivo-temporal.sh. No usar claves, direcciones ni datos de producción.
El arranque de catalogo-ci.sql genera perfiles 01,02,03 y administradores 01 y 02. setup() abre BEGIN y prepara escritor 01, historia 11 y capítulos 21–23. UUID como texto decimal rellenado a 32 caracteres con ceros a la izquierda, convertido a uuid. 21 y 22 publicados, 23 borrador de control. El alta del lote se reutiliza de social.cjs. La colección usa el UUID devuelto por la RPC, sin sustituir su generador. La prueba de límites usa otro clúster (social-local.sh --biblioteca). La de navegador usa --ui8, dos sesiones ficticias y un clúster independiente.
 
|Versión|Cambio esperado|Preferencias, biblioteca, colecciones, miembros, progreso|
|---|---|---|
|0|Inicio|0 0 0 0 0|
|1|Guardar, favorita, más tarde y en curso. Rechazar versión 0 sin cambio|1 1 0 0 0|
|2|Crear colección|1 1 1 0 0|
|3|Renombrar|1 1 1 0 0|
|4|Agregar 11|1 1 1 1 0|
|5|Activar historial y sincronización|1 1 1 1 0|
|6|Visitar 21|1 1 1 1 1|
|7|Completar 21, progreso 50 %|1 1 1 1 1|
|8|Retirar 11, conservar progreso|1 0 1 0 1|

Antes y después comparar recuentos y SHA-256 de filas ordenadas y definiciones. Conservar el esquema base y fixtures del commit, verificar la huella de la migración y guardar cualquier manifiesto en privado. Si hay error cerrar conexión, verificar reversión y detener el clúster aislado. Nunca repetir contra producción. ROLLBACK también revierte el esquema experimental de la misma transacción. En navegador no sirve ROLLBACK entre solicitudes; descartar únicamente el clúster temporal. Si se pierde el aislamiento detener y revisar sin borrar nada.
 
## Bloque Bash

```bash
node <<'JS'
const {setup,q,db}=require('./supabase/tests/social.cjs'),fs=require('fs');
(async()=>{try{
if(process.env.F1!=='SOLO_LOCAL')throw Error('Falta autorización local');
await setup();
await q("set local test.f1='SOLO_LOCAL'");
await q(fs.readFileSync('supabase/migrations/20261218100000_fanfic_biblioteca.sql','utf8'));
await q(fs.readFileSync('./f1.sql','utf8'));
console.log((await q("select (select count(*) from fanfic_historias) historias,(select count(*) from fanfic_capitulos) caps,to_regclass('public.fanfic_biblioteca') etapa8")).rows)
}finally{await db.end()}})().catch(e=>{console.error(e.message,e.where);process.exitCode=1})
JS
```

## SQL local

```sql
-- Solo dentro de setup() local, que ya abrió BEGIN.
DO $$
BEGIN
 IF inet_server_addr() IS NOT NULL OR current_database()<>'etapa45'
 OR current_setting('listen_addresses')<>'' OR current_setting('test.f1',true) IS DISTINCT FROM 'SOLO_LOCAL'
 OR pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%'
 THEN RAISE EXCEPTION 'Entorno no autorizado'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$
DECLARE h uuid:='00000000-0000-0000-0000-000000000011';
 c uuid:='00000000-0000-0000-0000-000000000021';
 k uuid; rev timestamptz;
BEGIN
 IF fanfic_biblioteca_consultar()->>'version' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'base'; END IF;
 PERFORM fanfic_biblioteca_gestionar(0,'guardar',h,'en_curso',true,true);
 BEGIN
  PERFORM fanfic_biblioteca_gestionar(0,'guardar',h);
  RAISE EXCEPTION 'Conflicto omitido';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Versión desactualizada%' THEN RAISE; END IF; END;
 k:=(fanfic_coleccion_gestionar(1,'crear',null,'F1 Lunas')->>'id')::uuid;
 IF k IS NULL THEN RAISE EXCEPTION 'Sin UUID'; END IF;
 PERFORM fanfic_coleccion_gestionar(2,'editar',k,'F1 Sol','GL');
 PERFORM fanfic_coleccion_gestionar(3,'agregar',k,null,null,h);
 PERFORM fanfic_biblioteca_gestionar(4,'preferencias',null,null,null,null,true,true);
 rev:=(fanfic_biblioteca_consultar('capitulos',0,h)#>>'{items,0,revision}')::timestamptz;
 PERFORM fanfic_progreso_gestionar(5,'visitar',h,c);
 PERFORM fanfic_progreso_gestionar(6,'manual',h,c,10000,true,rev);
 IF (fanfic_biblioteca_consultar()#>>'{items,0,porcentaje}')::numeric IS DISTINCT FROM 50 THEN RAISE EXCEPTION 'Progreso'; END IF;
 PERFORM fanfic_biblioteca_gestionar(7,'retirar',h);
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(TABLE fanfic_biblioteca) OR EXISTS(TABLE fanfic_coleccion_historias)
 OR (SELECT count(*) FROM fanfic_progreso)<>1 OR (SELECT count(*) FROM fanfic_colecciones)<>1
 OR (SELECT version FROM fanfic_preferencias_lectura) IS DISTINCT FROM 8
 OR EXISTS(TABLE push_local) OR EXISTS(TABLE notificaciones) THEN RAISE EXCEPTION 'Estado inesperado'; END IF;
END $$;
ROLLBACK;

```

## F.2 · Alcance de la validación privada

La rama se sirvió localmente con una protección temporal que rechaza solicitudes de escritura de la aplicación. Se comprobó la navegación con una sesión administrativa y datos remotos de lectura. No abrir avisos individuales ni pulsar los controles de moderación, seguimiento o guardado. La consulta de notificaciones por sí sola no cambió la huella de la tabla durante el ensayo.

La biblioteca general y la de Fanfiction tienen rutas y resultados independientes. Las vistas del piloto se verificaron vacías. No había capítulos publicados para comprobar el lector real. Las ocho capturas de biblioteca en claro y oscuro y las comprobaciones de sepia a 360, 390, 430 y 1280 px corresponden al laboratorio.

Las escrituras, la recuperación de errores, el progreso y los conflictos entre sesiones se validaron con fixtures locales. Siguen pendientes la persistencia real, una segunda cuenta auténtica, el aislamiento entre lectores reales y el rendimiento con tráfico real. La versión de escritura es global por lector. Tras un conflicto hay que volver a consultar antes de reintentar. La reversión local no constituye un respaldo completo de producción ni demuestra atomicidad del servicio remoto ante fallos.

Este documento no es una migración. No extraer sus bloques en CI ni usar perfiles reales. El workflow de biblioteca ejecuta los ensayos existentes en un entorno descartable.
