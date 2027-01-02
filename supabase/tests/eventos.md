# Eventos literarios · Etapa 11

Propuesta para el piloto administrativo de Fanfiction Yuri/GL. La ruta es `fanfiction.html#eventos`. El alcance elegido comprende retos de escritura y convocatorias. No se implementan premios, votaciones de lectores, rankings, invitaciones externas ni integraciones con otros servicios.

## Uso y privacidad

- La agenda muestra convocatorias abiertas y próximas. Se puede filtrar por plazo, consultar las inscripciones propias, revisar borradores y abrir el archivo. Las páginas contienen hasta 20 elementos. Las fechas se guardan con zona horaria y se presentan en horario local.
- El creador puede editar un borrador privado. Al publicar se fijan las bases y las fechas. La apertura es inclusiva y el cierre exclusivo, según el servidor. Al vencer el plazo se deja de admitir obras. Las vistas cambian al consultar. Sin sondeos ni Cron.
- Por evento se admite una obra por titular y una inscripción por obra. Solo puede inscribirla su titular habilitado y sin sanción. Se exige aceptar las bases. Una retirada voluntaria permite reinscribir dentro del plazo con la revisión vigente. No se borra la historia. Un rechazo no puede eludirse volviendo a inscribir.
- Otra persona administradora revisa la solicitud. Puede admitir, rechazar o excluir con motivo. Quien presenta la obra no puede moderarla. El motivo se devuelve solo al titular. Una obra admitida se abre en su ficha habitual. Se aplica la visibilidad de la etapa 10 en cada consulta, junto con los bloqueos entre cuentas. Las sanciones no ocultan automáticamente obras ya admitidas.
- El organizador puede cancelar con motivo o finalizar al terminar el plazo y resolver pendientes elegibles. Si pierde la administración, otra cuenta administradora puede gestionar el cierre de eventos publicados. Sus borradores no pasan a otros usuarios. Los eventos cancelados dejan de mostrar la lista de participantes. Una cuenta eliminada deja sin creador el evento. La baja de la obra o del escritor elimina la inscripción dependiente.
- Con una sola cuenta administrativa no se puede completar un circuito de aprobación propia. Con cero obras elegibles tampoco se puede probar la inscripción en el sitio. Estos límites se mantienen deliberadamente.

## Contrato del backend

La propuesta `supabase/migrations/20270102060000_fanfic_eventos.sql` depende del esquema acumulado hasta Colaboraciones. Conserva las 14 migraciones anteriores.

SHA-256 `1aef88a646b409e0d9e78a377f9e897aac973b3c593a0a702ee705bc49357ff0`

Las tablas `fanfic_eventos` y `fanfic_inscripciones` tienen RLS sin políticas permisivas ni acceso de tabla para los clientes. Dos funciones internas calculan la fase y la visibilidad. Las tres RPC toman un objeto JSONB llamado `p`, fijan el esquema de búsqueda vacío y exigen `ff10_actor()` al entrar. Solo reciben EXECUTE los clientes con sesión. La identidad se obtiene de Auth. El identificador enviado por la interfaz se contrasta con la sesión como protección adicional ante cambios de cuenta.

| RPC | Operaciones | Control |
|---|---|---|
| `fanfic_eventos_consultar` | agenda, abierto, proximo, mis, archivo, borradores, obras, revision, elegir | Páginas desde 0. Detalle por evento. Sin correos ni identificadores de perfiles en las respuestas. |
| `fanfic_evento_gestionar` | crear, editar, publicar, cancelar, finalizar | Evento y revisión desde la primera edición. Confirmación Yuri/GL al guardar. |
| `fanfic_evento_participar` | inscribir, retirar, aceptar, rechazar | Primera inscripción con revisión 0 y revisión de bases. Para actualizar se exige identificador y revisión de la inscripción. |

Las escrituras se serializan por evento. Para inscribir y admitir se bloquean a continuación el escritor y la historia. La interfaz conserva la edición ante una versión obsoleta y no reintenta escrituras automáticamente. Se carga una página por petición, sin consultas sociales adicionales ni nuevos servicios. No se envían notificaciones ni se modifica la publicación de historias.

## Laboratorio reproducible

Dependencias de referencia en `.github/workflows/fanfic-eventos.yml`. Usar Node 22 o posterior, pg, Playwright, el SDK local de Supabase, PostgreSQL 17, PostgREST 14.18, Chromium y OpenSSL. Ejecutar desde la raíz en un entorno aislado sin credenciales reales. Dejar libre el puerto local 3456.

```bash
export SDK_FILE="$(pwd)/node_modules/@supabase/supabase-js/dist/umd/supabase.js"
export CHROMIUM="$(node -p "require('playwright').chromium.executablePath()")"
node supabase/tests/catalogo-rutas.cjs
bash supabase/tests/equipo.sh --eventos
```

El modo de Eventos reutiliza el clúster efímero de la etapa 10 por socket Unix. La base rechaza TCP y PostgREST solo escucha en loopback. Los perfiles y sesiones son ficticios. El navegador intercepta las peticiones externas. Las capturas quedan en `capturas-eventos/` y en el artefacto de CI durante siete días.

| Evidencia | Cobertura |
|---|---|
| Instalación y recuperación | Fallo inducido al final del DDL, rollback, intento duplicado, restauración y comparación de las filas sintéticas de ambas tablas en el clúster descartable. |
| Seguridad | Permisos efectivos con concesiones predeterminadas permisivas, usuario común, anónimo, sesión incorrecta, aislamiento de borradores, moderación propia y ajena, bloqueo y sanción. |
| Integridad | Fechas, visibilidad de obra y capítulos, filtros, retirada, reinscripción, rechazo, cierre, dependencias de la historia y caducidad. |
| Concurrencia | Dos conexiones y espera comprobada con pg_blocking_pids en cuatro carreras. Inscripción doble, revisión contra retiro, cancelación contra inscripción y edición simultánea. |
| Recursos | Mil eventos adicionales y tres páginas disjuntas. Sin consultas de Eventos antes de abrir la sección. |
| Navegador | Agenda, ficha, formularios, cuatro anchos, claro y oscuro, dos sesiones, persistencia en la base local, entradas HTML, cambios obsoletos, desconexión, cambio de cuenta y salida con una consulta pendiente. Regreso a Estudio y Colaboraciones. |

## Condiciones para una instalación futura

1. Obtener autorización independiente. Verificar la huella y el historial remoto por contenido. Confirmar la ausencia de instalación parcial, las dependencias de las etapas 7 y 10, los permisos, los bloqueos y el respaldo recuperable. La restauración de datos ficticios no acredita un respaldo de producción.
2. Aplicar únicamente el archivo de Eventos dentro de una transacción administrada por el instalador. Conserva límites locales de tres segundos para bloqueos y treinta para sentencias. No se ha probado la atomicidad conjunta del historial y del esquema en el mecanismo remoto.
3. Ante un error o resultado incierto, detenerse. Inspeccionar historial y objetos en lectura antes de decidir la recuperación. No reintentar ni retirar datos por cuenta propia. Tras confirmar, verificar RLS, ACL, tres RPC, dos auxiliares, índices, restricciones y conservación de los objetos anteriores, incluidas las transferencias bloqueadas.
4. Validar la interfaz privada y los rechazos con identidades autorizadas. No fusionar ni desplegar sin permiso separado. Para una incidencia posterior, priorizar retirar la entrada del frontend mediante un cambio revisado y conservar los datos en las tablas privadas. Una reversión de esquema o restauración requiere respaldo y autorización específicos.
