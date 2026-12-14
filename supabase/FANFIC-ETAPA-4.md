# Publicación y moderación privada

Rama fanfic/etapa-4, base 4b992c6. No fusionar ni habilitar el catálogo. La base
remota necesita autorización antes de cualquier instalación. Primero comparar
las definiciones de la etapa 3 y las restricciones compartidas con las inspeccionadas.
La migración preparada es 20261214213500_fanfic_publicacion.sql. Aplicarla como
un único bloque DO y comprobar el contenido registrado, incluso si Supabase asigna
otro número. No volver a aplicar las migraciones históricas.

## Ciclo y acceso

Fanfiction exige sesión administrativa también para simular al escritor durante el
piloto. La autorización usa es_administrador y las escrituras siguen pasando por
RPC. fanfic_operar delega en la función anterior renombrada y privada para guardar
borradores. Las entradas antiguas de aprobación siguen disponibles. Las decisiones
que necesitan motivo se realizan desde la interfaz nueva. El autor conserva sus
borradores. El revisor puede leer los capítulos de una solicitud pendiente.
La aprobación publica el primer capítulo y habilita las salidas directas siguientes.
El rechazo o pedido de cambios devuelve la obra al autor. La primera salida no se
puede programar antes de obtener la aprobación.

Los estados narrativos no cambian. La retirada propia devuelve el último capítulo
a borrador o devuelve la obra completa con sus capítulos. Los retiros administrativos
no se revierten desde los controles de autor. Si se modera el único capítulo visible,
también se retira la historia. Las restricciones son indefinidas, cancelan los turnos
pendientes y permiten escribir. La revocación no reactiva fechas anteriores.

En Administración, abrir Fanfiction y elegir una de las cinco vistas. Cada página
lee hasta 21 resultados para presentar 20 y detectar la siguiente. El enlace de
revisión abre la ficha y permite desplegar los capítulos. En Fanfiction, elegir
Moderación en Filtros y orden para denunciar obras publicadas de otra cuenta del
piloto. Se mantiene la unicidad por denunciante, tipo y objeto. La API del panel
omite al denunciante. La cola general sigue separada. Las decisiones no se automatizan.

## Superficie compartida

Se amplían tres CHECK con los tipos anteriores intactos. La validación puede bloquear
temporalmente denuncias y notificaciones, por lo que se recomienda una ventana de
baja actividad y un respaldo de esquema previo. Se crean políticas restrictivas solo
para los objetos nuevos de denuncias y un disparador que protege los tipos ff_ de
notificaciones sin impedir marcar como leídas. La identidad del denunciante no se
usa como actor. Los avisos usan el propio destinatario como referencia y textos
fijos sin motivos privados. Comprobar en remoto la compatibilidad del disparador
existente notificaciones_push antes de generar avisos. No se cambió el servicio
push ni se ensayó su entrega externa. El historial es interno a Fanfiction.

## Reloj del servidor

La consulta de pg_available_extensions mostró pg_cron disponible sin instalar.
La migración no lo activa ni registra tareas. Confirmar cuota y autorización antes
de habilitar [Supabase Cron](https://supabase.com/docs/guides/cron) y registrar
una sola tarea con el propietario de la función. El siguiente SQL queda pendiente de permiso.

~~~sql
select cron.schedule('fanfic-etapa4','* * * * *','select public.fanfic_despachar()');
~~~

Sin la tarea no hay ejecución automática. El proceso no depende del navegador.
Se guarda un instante timestamptz por historia, con destino opcional de capítulo.
La interfaz convierte la hora local a ISO UTC, rechaza horas inexistentes y usa
la primera coincidencia de una hora ambigua de cambio estacional. El servidor
exige fecha futura finita. Cada cambio invalida la versión del turno anterior.
Reprogramar o cancelar antes de cambiar de destino. El despachador usa un índice
parcial, bloqueo de transacción y SKIP LOCKED, hasta 25 obras vencidas por pasada.
Comprueba autorización del escritor, estado, sanción, versión, contenido y orden.
Una edición posterior produce error visible y exige reprogramar. Un fallo de
infraestructura que aborte el bloque revierte la tanda y permite reintentar.
Revisar cron.job_run_details. El retraso puede superar un minuto con carga,
pausas del proyecto o bloqueos. No hay garantía de hora exacta.

A un minuto son 1440 invocaciones diarias, sin consultas periódicas del navegador.
Se consumen CPU, almacenamiento de avisos, bitácora y registros de Cron. Vigilar
cuotas y retención. No se contrató ningún servicio. Para desactivar, con permiso,
usar select cron.unschedule('fanfic-etapa4'). No desinstalar la extensión compartida.

## Reproducción aislada

Usar una copia descartable del esquema de etapa 3 sin datos, basada en
fanfic_fixture.sql con tres perfiles ficticios, auth.uid por test.uid o JWT
local y administradores 1 y 2. La copia usada aquí partió del piloto aislado
y las definiciones del editor verificadas frente al catálogo. No usar perfiles
reales ni conectar los scripts al proyecto. Requiere PostgreSQL local sobre socket,
Node con pg y playwright, Chromium en /usr/bin/chromium, PostgREST local, una clave
JWT aleatoria y una copia del SDK supabase-js v2. Desde la raíz del repositorio,
con PGHOST apuntando al directorio del socket y PGUSER al propietario local:

~~~bash
set -e
export PGDATABASE=etapa4
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/publicacion-fixture.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261214213500_fanfic_publicacion.sql
node supabase/tests/publicacion-db.cjs
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/publicacion-visual.sql
export PGRST_DB_URI="postgresql://$PGUSER@/$PGDATABASE?host=$PGHOST"
export PGRST_DB_ANON_ROLE=anon PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3456
export PGRST_JWT_SECRET="$(openssl rand -hex 32)"
export SDK_FILE=/ruta/al/sdk-local.js
postgrest &
pid=$!
trap 'kill "$pid"' EXIT
sleep 1
node supabase/tests/publicacion-ui.cjs
node supabase/tests/publicacion-flujo.cjs
~~~

Las pruebas de cola adelantan el vencimiento solo en la copia local. Los ensayos
incluyen sesiones simultáneas, cambios de versión, permisos y compatibilidad de tipos.
El fixture compartido reproduce los campos, políticas y restricciones necesarios,
sin servicios externos. Las capturas son de cuentas ficticias. Ver
[galería](tests/capturas-publicacion/). El recorrido interactivo consume sus datos,
por eso se ejecuta al final.

## Próxima validación y recuperación

1. Tras autorización, verificar respaldo privado del esquema y tablas vacías,
   registrar la migración y cotejar su huella. Comprobar RLS, ACL, los tres CHECK,
   el disparador y las dos rutas de aprobación. No activar tareas por defecto.
2. Para pruebas remotas preferir transacciones con reversión. Si se requiere
   persistencia, aprobar primero un lote mínimo de un escritor, una historia y dos
   capítulos de prueba. Usar prefijo aleatorio y registrar los UUID devueltos
   por cada paso, incluidos avisos, bitácora y denuncias. No abrir el editor con
   recuperación cifrada para este lote. No cambiar perfiles o administradores.
3. Exportar en privado solo los registros propios del lote, verificar su SHA-256 y
   preparar un manifiesto con las ocho tablas de tests/publicacion-limpieza.sql.
   Por cada tabla usar un objeto UUID a huella de fila con zona UTC, calculada por
   encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'). Usar {} para
   tablas sin filas. Comparar con el registro original de UUID y el respaldo,
   nunca autorizar a partir del recuento solamente. Presentar el SQL completo
   y pedir consentimiento separado. La plantilla aborta si hay claves, filas
   imprevistas o cambios y excluye los tipos históricos. No ejecutarla en producción
   como parte de la migración. Confirmar después las cantidades y la cuenta.
4. Para deshacer antes de uso real, detener primero la tarea con autorización,
   volver al frontend anterior y revisar rollback/fanfic_publicacion.sql.
   Requiere tablas privadas vacías y ausencia de avisos y denuncias de la etapa.
   Si hay datos, mantener el esquema, exportar y preparar una corrección hacia
   adelante. No borrar historial remoto ni usar CASCADE.
5. Solicitar autorización independiente de fusión. Verificar luego el contenido
   desplegado, acceso y privacidad en producción antes de cerrar la etapa.
