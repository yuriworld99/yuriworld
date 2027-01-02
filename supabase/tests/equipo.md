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

Los tres primeros roles administran tareas. Todos pueden completar las propias. Nadie aprueba su propia revisión. Aprobar no publica. Cada integrante gestiona su crédito. La salida o expulsión del equipo retira las asignaciones. Los perfiles son opcionales, y las estadísticas optativas agrupan obras, capítulos, valoración media, votos, seguidores y colaboraciones reconocidas sin devolver lectores individuales. El seguimiento usa el circuito social de una obra elegible. Las alertas de invitación y tareas se derivan en la bandeja, sin insertar avisos generales, sin push y sin temporizadores. La actividad se consulta por separado.

## Datos y límites

La propiedad se deriva de la historia. El equipo bloquea la eliminación en cascada de la obra, incluso disuelto. Para una baja, resolver primero las dependencias personales. Una titularidad sin resolver bloquea la operación. Las transferencias permanecen deshabilitadas. Si no es posible, mantener bloqueada la eliminación y proponer para revisión independiente una custodia institucional con consentimiento, copia recuperable y desvinculación de identidad. No hay una ruta automática que se apropie de una obra. Tras una baja permitida se conserva el evento con actor nulo.

Las transferencias exigen dos administradores habilitados y sin sanción, coautor receptor, obra publicada sin programación, capítulos publicados sin moderación y ausencia de versiones, apuntes y objetivos vinculados. Ambas confirmaciones requieren AMR password o totp de hasta cinco minutos. No se usan claves del propietario. El anterior titular pasa a coautor sin consentimiento público implícito. La oferta caduca en 72 horas. La aceptación se serializa sobre la obra. No hay renovación automática de versiones.

Una historia admite siete integrantes además del titular. Hay topes de diez equipos propios y veinte como integrante. Invitaciones y solicitudes vencen en siete días, con topes diarios de diez y cinco respectivamente. Se admiten quince pendientes por equipo. La paginación normal es de veinte. Se limitan las propuestas pendientes a treinta por capítulo y las tareas pendientes a cien por equipo. Los archivos por obra frenan altas a 5.000 invitaciones, 10.000 entradas por categoría editorial y 50.000 contribuciones, con excepción de eventos para salir, disolver, expulsar o cambiar crédito. No hay purga por antigüedad. Revisar y ampliar o archivar con consentimiento antes de llegar a esos topes. Al borrar capítulos se retiran asignaciones y el contenido editorial queda desvinculado.

## Revisión antes de cualquier instalación futura

1. Exigir autorización nueva. Comparar el commit definitivo, las 13 migraciones históricas y la huella SQL fijada en el workflow. Confirmar ausencia de objetos parciales y comprobar administradores, permisos, bloqueos, funciones históricas, datos y capacidad disponible en modo lectura.
2. Verificar respaldo y restauración fuera de producción, incluidas secuencias, roles, funciones y permisos. Un respaldo parcial no equivale a una copia completa. No extrapolar la atomicidad del laboratorio al registro remoto.
3. Usar una sola transacción para el archivo íntegro con lock_timeout de 3 s y statement_timeout de 30 s. Ante error o respuesta ambigua, inspeccionar esquema e historial sin reintentar. No ejecutar migraciones anteriores.
4. Esperar 14 migraciones y 31 tablas de Fanfiction si se conserva la base anterior. Comparar RLS, grants, 14 RPC, nueve auxiliares privados, los dos disparadores de revisión de capítulos y vencimiento de invitaciones, los índices y las huellas previas. Confirmar que las políticas y tareas existentes se mantienen. Si falla algo, bloquear el despliegue. Una recuperación tras confirmar cambios necesita su propia autorización.
5. Antes de fusionar, comprobar que las transferencias siguen sin EXECUTE y revisar las dependencias de cuentas y el consumo en obras largas. Mantener fuera de esta etapa los cambios de biblioteca general, privilegios predeterminados y eventos.

## Reproducción

El workflow fanfic-equipo.yml fija herramientas y hashes. El script equipo.sh genera un clúster sin TCP con directorio temporal exclusivo y PostgREST en loopback para --ui. No acepta un destino remoto. equipo.cjs comprueba el aislamiento antes de utilizar datos sintéticos. equipo-ui.cjs bloquea destinos externos. La prueba de restauración recrea el esquema y las dependencias ficticias en otro clúster. Las pruebas históricas de estudio-local.sh corren separadas de las pruebas sobre el esquema nuevo. Ver equipo-matriz.md.

## Límites y operación

Huella SQL 5e657003642ea8bd3d429b04f07a279b89e15d0974977f1d6bccb53160e64724. Sustituye la huella 3c4d02c4f287b4f3afc189752c6aeb6a637a31dc160d4662372c348fc905ddf4 únicamente para revocar los privilegios de PUBLIC, anon y authenticated sobre la secuencia de contribuciones. Verificar la nueva huella y los permisos efectivos antes de cualquier despliegue.

Disolver archiva pendientes y créditos previos sin trasladar el consentimiento público a otro equipo. Desde Mis equipos se puede exportar texto con la herramienta histórica (sin notas, imágenes ni historial). El titular puede confirmar eliminar_borrador con UUID y versión de un borrador disuelto. La RPC desvincula el archivo editorial y llama a fanfic_ficha dentro de la misma transacción. Un error restaura el vínculo. Una obra publicada sigue requiriendo resolver la propiedad.

No habilitar transferencias sin validar AMR real. La función permanece sin EXECUTE de aplicación. La simulación de AMR usa una concesión de laboratorio exclusivamente sobre el clúster efímero.

La agenda se consulta con tarea_gestionar, acción agenda. Usa vencimientos y las fechas reales de asignación, solicitud de revisión y publicación. No copia objetivos privados. Una propuesta puede agregar al final o sustituir el texto de una operación Delta concreta de hasta 16 KiB. Exige índice, texto original y revisión. Se preservan atributos y otras operaciones. No se fusionan rangos entre bloques.

Reproducir con bash supabase/tests/equipo.sh y las opciones --restore, --general y --ui en ejecuciones separadas. El primer modo reconstruye diez tablas con 59 filas sintéticas, compara JSON y prueba la secuencia en una base nueva. No recupera un proyecto Supabase. La restauración de dependencias de etapas anteriores usa fixtures. La matriz distingue las comprobaciones externas pendientes.

## Protección de colaboraciones en PostgreSQL

El PR #10 se instala independientemente del PR #12. El navegador general y el procedimiento de baja de cuentas quedan fuera del cambio. No se necesita un servicio adicional.

- La FK de historia protege al titular. La FK de integrante usa `ON DELETE RESTRICT` incluso si la cuenta pierde el rol de administración. No se elimina un equipo como efecto colateral de una baja.
- Las FK con `SET NULL` y restricciones de integridad impiden dejar sin autor revisiones o propuestas pendientes, sin responsable tareas pendientes o sin partes invitaciones vigentes. Al desvincular a una parte de una invitación ya vencida, el disparador privado la deja en estado `vencida`.
- Se debe resolver o archivar el trabajo pendiente y salir, expulsar o disolver explícitamente cuando corresponda. Si ya no hay permisos, se requiere intervención editorial autorizada. El historial conserva contribuciones, textos y créditos con la identidad desvinculada.
- Antes de instalar hay que verificar en lectura la cadena real de FK desde Auth a perfiles, escritores e historias y confirmar que la baja existente no retire antes las dependencias protegidas. Detenerse si difiere del contrato o si el SQL ya figura instalado total o parcialmente.
- El cliente general existente intenta retirar archivos de Storage antes de llamar a la RPC de baja. Una transacción SQL rechazada no recupera esos archivos. No ensayar bajas reales ni ofrecer garantías sobre archivos externos. Mantener la intervención general separada y las transferencias bloqueadas.

Ejecutar `bash supabase/tests/equipo.sh --baja` en el laboratorio. Simula la FK de Auth, retira el rol del piloto y comprueba los rechazos, las bajas admisibles y la preservación del archivo. Usa dos conexiones y observa los bloqueos de PostgreSQL en ambos órdenes para invitaciones y membresías. No usa servicios externos.
