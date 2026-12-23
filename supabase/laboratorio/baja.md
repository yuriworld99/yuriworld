# E.1 · Baja segura de cuentas · Exclusivamente laboratorio

**Bloqueo de despliegue.** Este cambio sustituye la llamada del navegador por el contrato de baja-segura. No crea una función en la nube ni instala una migración. Sin un servicio autorizado, la baja no se ejecuta. No publicar esta interfaz por separado. El antiguo eliminar_mi_cuenta no está definido en el repositorio. Su revisión, la eliminación del acceso obsoleto y la comprobación de las políticas de carga de otros clientes son requisitos previos para producción.

## Orden y garantías

1. La interfaz comprueba permisos, identidad y contraseña, desactiva el segundo envío y envía exclusivamente el identificador esperado y el de la operación con la sesión reautenticada. No interpreta URLs, no recibe un cliente privilegiado y no tiene una ruta de borrado alternativa. Sólo acepta un recibo correlacionado.
2. baja-http.cjs recibe un Request y adaptadores de servidor. Se exige confirmar al usuario y verificar los claims firmados de la misma sesión, con contraseña reciente de hasta cinco minutos. La identidad indicada por el navegador sólo se utiliza tras compararla con la autenticada.
3. El adaptador de PostgreSQL usa una conexión dedicada, exclusión por cuenta y bloqueos de las filas padre de identidad, perfil y escritor. Rechaza administradores, titulares de obras incluso sin equipo, apuntes, objetivos, membresías, asignaciones, invitaciones pendientes y tareas sin resolver. Comprueba también FKs directas restrictivas. El cierre no disuelve equipos, transfiere obras ni descarta planes. Resolver las dependencias desde los flujos autorizados antes de solicitar una baja. La FK de las contribuciones conserva el evento y desvincula el actor.
4. El proveedor de laboratorio simula exclusión de escrituras, inventario completo tanto de Storage como de R2, comprobación de versión, titularidad y ausencia de referencias compartidas. No se deduce propiedad del nombre. Rutas no reconocidas, más de 200 objetos o más de 32 MiB derivan a revisión. El comprobante de ambos inventarios debe proceder del servidor.
5. Una segunda conexión guarda un registro privado de recuperación antes de retirar objetos. Se vuelven a leer bytes, rutas y huellas SHA-256. En este laboratorio los datos sintéticos se codifican en base64, **sin cifrado**. Nunca almacenar archivos reales de esta forma. Se usa Storage API remove por nombre exacto bajo reserva y el contrato de R2 con versión. Cualquier error, resultado parcial o resto detiene el proceso.
6. Se vuelve a verificar identidad y dependencias. La baja de la identidad ficticia, la cascada sobre profiles y el recibo de confirmación se confirman juntos. El registro se queda sin archivos al confirmar. La transacción SQL no cubre proveedores externos. La compensación es un procedimiento separado.

## Recuperación de laboratorio

No reintentar automáticamente. Conservar la referencia. El operador invoca recuperar con el identificador original en otra conexión. Si existe recibo confirmado, no restaura archivos. Si hay un pendiente de la misma operación y sigue existiendo la cuenta, verifica las huellas, compara los objetos presentes y repone únicamente los faltantes sin sobrescribir. Comprueba tipo, contenido e inventario antes de retirar la copia. Si hay discordancia, identidad ausente o fallo de recuperación, mantiene la operación pendiente para revisión. Ningún usuario de la aplicación puede acceder al registro ni ejecutar la recuperación desde el navegador.

## Reproducción y cobertura

Desde la raíz, con las dependencias de fanfic-equipo.yml, ejecutar bash supabase/tests/equipo.sh --baja. El clúster es efímero, sin TCP. La tabla auth.users_ficticios y el esquema laboratorio se crean en el fixture. El navegador intercepta todas las solicitudes. La copia y los proveedores ficticios se destruyen al terminar el laboratorio. No son respaldo de producción.

|Caso|Evidencia local|
|---|---|
|E01|Registro privado sin acceso de anon ni authenticated|
|E02|Cuentas protegidas y dependencias rechazadas antes de retirar objetos|
|E03|Suplantación y verificación fallida|
|E04|Crédito sin vínculo, recibo confirmado y doble solicitud|
|E05|Otro propietario, referencia compartida, ruta y bucket no válidos|
|E06|Inventario incompleto y error al leer|
|E07|Error devuelto por proveedor y respuesta incompleta|
|E08|Interrupción, restauración fallida y reanudación|
|E09|Cambio de versión y restos tras éxito aparente|
|E10|No sobrescribir un archivo cambiado|
|E11|FK detectada antes y error SQL tardío compensado|
|E12|Solicitudes simultáneas, alta de administrador y escritor en espera|
|E13|SDK devuelve error sin lanzar excepción|
|E14|Expiración antes de confirmar la baja y restauración|
|UI|Administrador, permisos desconocidos, cambio de cuenta, dependencia, servicio ausente, recibo ajeno, éxito y error de cierre local|

## Requisitos de una fase independiente

Verificar la función antigua, cascadas indirectas, Storage, propietarios, contenido compartido, R2, procesos administrativos, sesiones y tokens todavía válidos. Diseñar exclusión efectiva de todas las rutas de modificación, incluso cargas directas, sin confiar en un chequeo de versión seguido de una retirada no condicional. La reserva de la prueba es un contrato simulado. No mantener conexiones con bloqueos largos durante operaciones remotas. Diseñar una reserva duradera con expiración, reconciliación, cifrado fuera del frontend y retención acotada. Validar que la restauración preserva propietario, metadatos y permisos reales. Comprobar Auth y revocación de sesiones en un entorno autorizado antes de habilitar. No borrar metadatos de Storage mediante SQL.

Referencias oficiales consultadas: https://supabase.com/docs/guides/auth/managing-user-data y https://supabase.com/docs/guides/storage/management/delete-objects
