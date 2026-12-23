# Etapa 10 · Laboratorio y revisión previa

El único punto de entrada es Estudio → Colaboraciones. La ruta #estudio?v=equipo pasa por el control del piloto y las RPC repiten la autorización. Las funciones públicas reciben p jsonb. El actor sale de auth.uid(). No se guarda el documento compartido en almacenamiento persistente ni se suscribe a cambios.

## Permisos efectivos

|Rol|Capítulo en borrador|Flujo editorial|Administración|
|---|---|---|---|
|Propietario|Todos los de la obra elegible|Edita, revisa y decide propuestas|Equipo, invitaciones, asignaciones, disolución y oferta de transferencia|
|Coautor|Asignados y creación con autoasignación|Edita, propone, decide propuestas y solicita revisión|Sinopsis solo en borrador con versión vigente|
|Editor|Asignados|Edita, propone, decide y revisa|Sin cambio de propiedad|
|Corrector|Asignados|Comenta y propone|Sin edición directa|
|Beta|Asignados|Comenta|Sin propuestas|
|Colaborador|Asignados|Comenta y propone|Sin edición directa|

Los tres primeros roles administran tareas. Todos pueden completar las propias. Nadie aprueba su propia revisión. Aprobar no publica. Cada integrante gestiona su crédito. La baja elimina las asignaciones. Los perfiles son opcionales, y las estadísticas se limitan al recuento visible. El seguimiento usa el circuito social de una obra elegible. Las alertas de invitación y tareas se derivan en la bandeja, sin insertar avisos generales, sin push y sin temporizadores. La actividad se consulta por separado.

## Datos y límites

La propiedad se deriva de la historia. El equipo bloquea la eliminación en cascada de la obra, incluso disuelto. Para una baja, resolver dependencias personales y transferir una obra elegible antes de eliminar la cuenta. Si no es posible, mantener bloqueada la eliminación y proponer para revisión independiente una custodia institucional con consentimiento, copia recuperable y desvinculación de identidad. No hay una ruta automática que se apropie de una obra. Al eliminar un colaborador se conserva el evento con actor nulo.

Las transferencias exigen dos administradores habilitados y sin sanción, coautor receptor, obra publicada sin programación, capítulos publicados sin moderación y ausencia de versiones, apuntes y objetivos vinculados. Ambas confirmaciones requieren AMR password o totp de hasta cinco minutos. No se usan claves del propietario. El anterior titular pasa a coautor sin consentimiento público implícito. La oferta caduca en 72 horas. La aceptación se serializa sobre la obra. No hay renovación automática de versiones.

Una historia admite siete integrantes además del titular. Hay topes de diez equipos propios y veinte como integrante. Invitaciones y solicitudes vencen en siete días, con topes diarios de diez y cinco respectivamente. Se admiten quince pendientes por equipo. La paginación normal es de veinte. Se limitan las propuestas pendientes a treinta por capítulo y las tareas pendientes a cien por equipo. Los archivos por obra frenan altas a 5.000 invitaciones, 10.000 entradas por categoría editorial y 50.000 contribuciones, con excepción de eventos para salir, disolver, expulsar o cambiar crédito. No hay purga por antigüedad. Revisar y ampliar o archivar con consentimiento antes de llegar a esos topes. El borrado explícito del capítulo elimina sus dependencias editoriales por FK. No equivale a desasignarlo.

## Revisión antes de cualquier instalación futura

1. Exigir autorización nueva. Comparar el commit definitivo, las 13 migraciones históricas y la huella SQL fijada en el workflow. Confirmar ausencia de objetos parciales y comprobar administradores, permisos, bloqueos, funciones históricas, datos y capacidad disponible en modo lectura.
2. Verificar respaldo y restauración fuera de producción, incluidas secuencias, roles, funciones y permisos. Un respaldo parcial no equivale a una copia completa. No extrapolar la atomicidad del laboratorio al registro remoto.
3. Usar una sola transacción para el archivo íntegro con lock_timeout de 3 s y statement_timeout de 30 s. Ante error o respuesta ambigua, inspeccionar esquema e historial sin reintentar. No ejecutar migraciones anteriores.
4. Esperar 14 migraciones y 31 tablas de Fanfiction si se conserva la base anterior. Comparar RLS, grants, 14 RPC, ocho auxiliares privados, el único disparador de revisión, los índices y las huellas previas. Confirmar que las políticas y tareas existentes se mantienen. Si falla algo, bloquear el despliegue. Una recuperación tras confirmar cambios necesita su propia autorización.
5. Antes de fusionar, verificar AMR real y traspasos en entorno seguro, revisar el tratamiento de datos al disolver o borrar, las dependencias de cuentas y el consumo en obras largas. Mantener fuera de esta etapa los cambios de biblioteca general, privilegios predeterminados y eventos.

## Reproducción

El workflow fanfic-equipo.yml fija herramientas y hashes. El script equipo.sh genera un clúster sin TCP con directorio temporal exclusivo y PostgREST en loopback para --ui. No acepta un destino remoto. equipo.cjs comprueba el aislamiento antes de utilizar datos sintéticos. equipo-ui.cjs bloquea destinos externos. La prueba de restauración compara filas JSON en la misma estructura descartable. Las pruebas históricas de estudio-local.sh corren separadas de las pruebas sobre el esquema nuevo. Ver equipo-matriz.md.
