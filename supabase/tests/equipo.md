# Etapa 10 · Laboratorio y revisión previa

El único punto de entrada es Estudio → Colaboraciones. La ruta #estudio?v=equipo pasa por el control del piloto y las RPC repiten la autorización. Las funciones públicas reciben p jsonb. El actor sale de auth.uid(). No se guarda el documento compartido en almacenamiento persistente ni se suscribe a cambios.

## Permisos efectivos

|Rol|Capítulo en borrador|Flujo editorial|Administración|
|---|---|---|---|
|Propietario|Todos los de la obra elegible|Edita, revisa y decide propuestas|Equipo, invitaciones, asignaciones y disolución. Transferencia bloqueada|
|Coautor|Asignados y creación con autoasignación|Edita, propone, decide propuestas y solicita revisión|Sinopsis solo en borrador con versión vigente|
|Editor|Asignados|Edita, propone, decide y revisa|Sin cambio de propiedad|
|Corrector|Asignados|Comenta y propone|Sin edición directa|
|Beta|Asignados|Comenta|Sin propuestas|
|Colaborador|Asignados|Comenta y propone|Sin edición directa|

Los tres primeros roles administran tareas. Todos pueden completar las propias. Nadie aprueba su propia revisión. Aprobar no publica. Cada integrante gestiona su crédito. La baja elimina las asignaciones. Los perfiles son opcionales, y las estadísticas optativas agrupan obras, capítulos, valoración media, votos, seguidores y colaboraciones reconocidas sin devolver lectores individuales. El seguimiento usa el circuito social de una obra elegible. Las alertas de invitación y tareas se derivan en la bandeja, sin insertar avisos generales, sin push y sin temporizadores. La actividad se consulta por separado.

## Datos y límites

La propiedad se deriva de la historia. El equipo bloquea la eliminación en cascada de la obra, incluso disuelto. Para una baja, resolver primero las dependencias personales. Una titularidad sin resolver bloquea la operación. Las transferencias permanecen deshabilitadas. Si no es posible, mantener bloqueada la eliminación y proponer para revisión independiente una custodia institucional con consentimiento, copia recuperable y desvinculación de identidad. No hay una ruta automática que se apropie de una obra. Al eliminar un colaborador se conserva el evento con actor nulo.

Las transferencias exigen dos administradores habilitados y sin sanción, coautor receptor, obra publicada sin programación, capítulos publicados sin moderación y ausencia de versiones, apuntes y objetivos vinculados. Ambas confirmaciones requieren AMR password o totp de hasta cinco minutos. No se usan claves del propietario. El anterior titular pasa a coautor sin consentimiento público implícito. La oferta caduca en 72 horas. La aceptación se serializa sobre la obra. No hay renovación automática de versiones.

Una historia admite siete integrantes además del titular. Hay topes de diez equipos propios y veinte como integrante. Invitaciones y solicitudes vencen en siete días, con topes diarios de diez y cinco respectivamente. Se admiten quince pendientes por equipo. La paginación normal es de veinte. Se limitan las propuestas pendientes a treinta por capítulo y las tareas pendientes a cien por equipo. Los archivos por obra frenan altas a 5.000 invitaciones, 10.000 entradas por categoría editorial y 50.000 contribuciones, con excepción de eventos para salir, disolver, expulsar o cambiar crédito. No hay purga por antigüedad. Revisar y ampliar o archivar con consentimiento antes de llegar a esos topes. Al borrar capítulos se retiran asignaciones y el contenido editorial queda desvinculado.

## Revisión antes de cualquier instalación futura

1. Exigir autorización nueva. Comparar el commit definitivo, las 13 migraciones históricas y la huella SQL fijada en el workflow. Confirmar ausencia de objetos parciales y comprobar administradores, permisos, bloqueos, funciones históricas, datos y capacidad disponible en modo lectura.
2. Verificar respaldo y restauración fuera de producción, incluidas secuencias, roles, funciones y permisos. Un respaldo parcial no equivale a una copia completa. No extrapolar la atomicidad del laboratorio al registro remoto.
3. Usar una sola transacción para el archivo íntegro con lock_timeout de 3 s y statement_timeout de 30 s. Ante error o respuesta ambigua, inspeccionar esquema e historial sin reintentar. No ejecutar migraciones anteriores.
4. Esperar 14 migraciones y 31 tablas de Fanfiction si se conserva la base anterior. Comparar RLS, grants, 14 RPC, ocho auxiliares privados, el único disparador de revisión, los índices y las huellas previas. Confirmar que las políticas y tareas existentes se mantienen. Si falla algo, bloquear el despliegue. Una recuperación tras confirmar cambios necesita su propia autorización.
5. Antes de fusionar, verificar AMR real y traspasos en entorno seguro, revisar el tratamiento de datos al disolver o borrar, las dependencias de cuentas y el consumo en obras largas. Mantener fuera de esta etapa los cambios de biblioteca general, privilegios predeterminados y eventos.

## Reproducción

El workflow fanfic-equipo.yml fija herramientas y hashes. El script equipo.sh genera un clúster sin TCP con directorio temporal exclusivo y PostgREST en loopback para --ui. No acepta un destino remoto. equipo.cjs comprueba el aislamiento antes de utilizar datos sintéticos. equipo-ui.cjs bloquea destinos externos. La prueba de restauración recrea el esquema y las dependencias ficticias en otro clúster. Las pruebas históricas de estudio-local.sh corren separadas de las pruebas sobre el esquema nuevo. Ver equipo-matriz.md.

## D.1 · Límites y operación

Huella SQL a5c85166fc145c01a8d9be12556a15fdab9858f2ff386164f2d25b25c4b74314. Este archivo sustituye la versión de laboratorio anterior. No está autorizado para instalación.

Disolver archiva pendientes y créditos previos sin trasladar el consentimiento público a otro equipo. Desde Mis equipos se puede exportar texto con la herramienta histórica (sin notas, imágenes ni historial). El titular puede confirmar eliminar_borrador con UUID y versión de un borrador disuelto. La RPC desvincula el archivo editorial y llama a fanfic_ficha dentro de la misma transacción. Un error restaura el vínculo. Una obra publicada sigue requiriendo resolver la propiedad. El flujo de bajas se valida por separado en E.1 y E.2.

La interfaz de desarrollo requiere [baja-segura](../laboratorio/baja.md). La integración funciona en el laboratorio y requiere una transición independiente antes de publicar el cliente. Se deben comprobar Auth, Storage y R2 reales en un entorno autorizado. No habilitar transferencias sin validar AMR real. La función permanece sin EXECUTE de aplicación. La simulación de AMR usa una concesión de laboratorio exclusivamente sobre el clúster efímero.

La agenda se consulta con tarea_gestionar, acción agenda. Usa vencimientos y las fechas reales de asignación, solicitud de revisión y publicación. No copia objetivos privados. Una propuesta puede agregar al final o sustituir el texto de una operación Delta concreta de hasta 16 KiB. Exige índice, texto original y revisión. Se preservan atributos y otras operaciones. No se fusionan rangos entre bloques.

Reproducir con bash supabase/tests/equipo.sh y las opciones --restore, --general y --ui en ejecuciones separadas. El primer modo reconstruye diez tablas con 59 filas sintéticas, compara JSON y prueba la secuencia en una base nueva. No recupera un proyecto Supabase. La restauración de dependencias de etapas anteriores usa fixtures. La matriz distingue las comprobaciones externas pendientes.

## E.3 · Dependencias de cuentas

La rama general `seguridad/baja-segura` tiene su propio PR #12 sobre las etapas 1–9. Su revisión de referencia es `abf8f62c3ca3f9026444115590dfcfb9ce576e59`. El manifiesto `equipo-baja.sha256` vincula los archivos comunes a esa revisión. La pantalla y el servicio tienen una sola ruta cada uno. No se debe instalar un servicio por PR.

La prueba acumulativa `bash supabase/tests/equipo.sh --baja` añade la extensión privada de `equipo-baja.cjs` sólo en el clúster efímero, valida membresías, tareas, invitaciones, propuestas, revisiones y créditos históricos. El núcleo funciona con el esquema anterior sin esta extensión. La migración de colaboración se mantiene intacta y no instala el control de bajas.

Antes de integrar en el futuro, comprobar de nuevo el árbol conjunto con `git merge-tree --write-tree` y comparar los archivos del manifiesto y los cambios exclusivos de cada PR. Si se modifica el núcleo, actualizar primero la referencia validada. Exigir un servicio real con todos los controles y una vía asistida vigente antes de activar el cliente. Ensayar e instalar bajo autorización los controles adicionales de cuentas con la vía automática pausada antes de activar colaboraciones. Mantener inhabilitadas las transferencias. No ejecutar los fixtures en producción.
