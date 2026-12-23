# E.2 · Baja segura de cuentas en desarrollo

**No desplegar el PR por separado.** La pantalla de E.1 requiere el servicio interno `baja-segura`. El servicio de este directorio funciona exclusivamente en el laboratorio de `equipo.sh`. No se incluye una migración para producción. No está conectado a usuarios, buckets, secretos ni procesos remotos.

## Contrato

- `baja-segura.cjs` construye el servicio con el SDK de Supabase, transporte local obligatorio a un dominio reservado, adaptadores privados e identificación de clave activa. El único método para la interfaz es `request(Request)`. La aplicación envía POST con su bearer y únicamente `expected` y `operation` (UUID). No se aceptan rutas, cuentas alternativas, clave de servicio ni decisiones de autorización desde el cliente.
- `baja-http.cjs` limita el cuerpo a 1 KiB y devuelve respuestas sin caché. Sólo `deleted` con el UUID original confirma la baja. `blocked` indica dependencias anteriores a la reserva. Ante error, `review`, tiempo agotado o recibo ajeno, conservar la referencia y consultar al operador. Nunca repetir el borrado automáticamente.
- El servidor llama a getUser y getClaims, valida emisor, audiencia, rol, identificador de sesión, titular, vigencia y contraseña de los últimos cinco minutos. Comprueba también la existencia, edad y nivel de la sesión en PostgreSQL. Un token recién refrescado no basta. La política MFA del laboratorio requiere aal2 si corresponde. No hay identidad, contraseña ni clave persistidas por el coordinador.
- `baja-pg.cjs` requiere un socket local, base efímera sin TCP y tablas ficticias. `baja-fixture.sql` define el esquema privado con RLS, sin permisos para roles de aplicación. Las reservas funcionan con una conexión dedicada, bloqueo de sesión por cuenta y unicidad parcial. Cada transacción con bloqueos de fila es corta. Nunca usar agrupación por transacción para este bloqueo.
- El precontrol protege administración, obras y borradores, planificación, integrantes, asignaciones, invitaciones vigentes, tareas, propuestas y revisiones pendientes. Comprueba FK directas restrictivas y vuelve a validar antes de la baja. Los eventos y los aportes resueltos conservan su contenido al desvincularse del perfil. Ninguna transferencia de propiedad se habilita.
- Cada operación de carga o referencia debe tomar una intención privada en `en_vuelo` antes de escribir y liberarla sólo después de conocer el resultado. Se rechazan nuevas intenciones durante una reserva. El adaptador de proveedores exige que se hayan detenido las escrituras externas y drenado las anteriores. Si hay una intención incierta, el operador debe conciliarla. La simulación no certifica que los escritores externos participen en el protocolo.

## Inventario, copia y confirmación

1. Reservar la cuenta antes de listar. El catálogo consulta exclusivamente metadatos de Storage por propietario y ruta en páginas de 100. El adaptador R2 recorre el bucket por cursor hasta `truncated=false`, incluso con páginas cortas. Exige metadatos de titularidad y versión. Inspecciona referencias en perfiles, publicaciones, listas de imágenes, recomendaciones, respuestas y portadas de historias. Deben configurarse todos los alias internos. El inventario se detiene ante rutas dudosas, referencias compartidas o titularidad desconocida.
2. Los límites defensivos por baja son 200 archivos, 32 MiB brutos, 512 KiB de manifiesto, 100 páginas R2 y 20.000 filas de referencias. Al superarlos se requiere revisión. Estos límites no son una medición de capacidad en producción.
3. `baja-cifrado.cjs` guarda un contenedor binario con metadatos y huellas SHA-256. Cifra los datos con AES-256-GCM, nonce aleatorio de 96 bits y clave de datos nueva de 256 bits. Envuelve esa clave con otra clave independiente del servidor, también con autenticación GCM. La versión del formato, el titular, la operación, la versión de clave y el vencimiento quedan vinculados criptográficamente. Sólo se guarda el contenedor cifrado y su identificador de clave. Se vuelve a leer y descifrar desde PostgreSQL antes de retirar el primer objeto.
4. El proveedor comprueba la reserva y la versión, retira por ruta exacta y revisa las respuestas. Storage usa remove del SDK. R2 exige ausencia de la clave después del borrado. No se borra por SQL ningún metadato de Storage. Si queda algún objeto o el inventario no concluye, se detiene el proceso.
5. Validar nuevamente la sesión, efectuar signOut global, exigir cero sesiones y armar una autorización de 15 segundos. Sólo entonces solicitar la baja a Auth. En el laboratorio los disparadores sobre la identidad ficticia comprueban dependencias y confirman el recibo dentro de la misma transacción. Se verifica la ausencia de identidad, perfil y sesiones y la purga del cifrado antes de responder al navegador.

## Recuperación y retención

Las claves de envoltura llegan como KeyObject desde un almacén privado inyectado. Las pruebas generan claves aleatorias efímeras. Conservar las versiones anteriores separadas de los archivos hasta resolver todos sus pendientes. Probar la rotación y la recuperación independiente antes de conectar un custodio persistente.

- El operador utiliza `reconcile(uid, operation)` en una instancia nueva, después de comprobar que terminó la E/S anterior. No se expone por HTTP. Si el recibo confirma la baja, no restaura ni reenvía nada. Si la cuenta sigue existiendo, desarma la autorización bajo bloqueo y restaura sólo los objetos faltantes. Verifica propietario, tipo, metadatos y bytes recuperados. Se admite un identificador físico nuevo para Storage. No se sobrescribe contenido discrepante.
- Al confirmar o compensar se retiran el contenedor y el identificador de clave del registro. La ventana de trabajo es de 24 horas. `reconcileDue()` revisa hasta 20 casos de más de 15 minutos o próximos al vencimiento. No toma trabajos con el bloqueo aún activo. Ejecutar desde el operador y revisar las incidencias. No instala tareas ni elimina la última copia ante un fallo. La retención excepcional de incidentes, la eliminación de recibos y el ciclo de copias de la base requieren un plazo y responsable verificables antes de operar.
- Una restauración de archivos no reactiva sesiones cerradas ni recupera la identidad después de una baja confirmada. La transacción de Auth no engloba a los dos proveedores. Una discrepancia o una clave ausente obliga a conservar evidencias y escalar.

## Reproducción

Desde la raíz, con las versiones y dependencias del workflow fanfic-equipo, ejecutar `bash supabase/tests/equipo.sh --baja`. PostgreSQL es descartable. Las ocho comprobaciones de Chromium interceptan todas las solicitudes. El SDK usa transporte local y los servicios de identidad, R2 y Storage son ficticios. El laboratorio no constituye un respaldo de producción.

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
|E12|Solicitudes simultáneas, alta de administrador y escritor rechazadas durante la reserva|
|E13|SDK devuelve error sin lanzar excepción|
|E14|Expiración antes de confirmar la baja y restauración|
|UI|Administrador, permisos desconocidos, cambio de cuenta, dependencia, servicio ausente, recibo ajeno, éxito y error de cierre local|
|E15–17|Cifrado aleatorio, integridad del contenido y contexto, clave incorrecta, rotación y reserva tras fallo|
|E18–21|AMR, MFA, revocación incompleta, crédito editorial, respuesta perdida y confirmación falsa|
|E22–30|SDK, segundo cursor, titularidad en ambos proveedores, imagen compartida, ciclo, reserva ausente, errores e interrupción|
|E31–34|101 objetos, última página ambigua, escrituras en curso, exclusión y recuperación por vencimiento|
|E35|Reserva perdida entre proveedores y restauración tras reiniciar|

## Transición futura sujeta a aprobación

1. Separar seguridad de cuentas y colaboraciones. Preparar un contrato privado que proteja primero las dependencias instaladas. Agregar las comprobaciones de equipo de forma coordinada antes de habilitar esos objetos. Este fixture exige el esquema acumulativo 1–10.
2. Verificar el Worker y todos los escritores de archivos, establecer un inventario con atribución fiable y validar restauración con propietario original. Ensayar sesiones reales, revocación, cargas concurrentes y versiones anteriores en un entorno autorizado. Validar presupuesto, respaldo, custodia y conciliación atendida.
3. Preparar el servicio privado y una vía asistida de baja comprobada antes del corte. Publicar sólo cuando el cliente compatible y la ruta asistida estén listos. Las versiones viejas deben perder el acceso al borrado directo de archivos y a la ruta antigua en el mismo corte de permisos. Migrar antes los demás usos legítimos de esas operaciones. Drenar peticiones en curso y exigir sesiones vigentes también a clientes antiguos. No confiar en que el navegador renueve su caché.
4. Habilitar únicamente después de comprobar la compatibilidad de la interfaz, el servicio, el control de cargas, el acceso a los proveedores y los recibos. Si falla el corte, detener nuevas bajas automáticas, mantener atención asistida y reconciliar pendientes. Nunca recuperar rutas inseguras, revertir identidades ni repetir solicitudes inciertas.

Fuentes oficiales de [Auth](https://supabase.com/docs/guides/auth/managing-user-data), [sesiones](https://supabase.com/docs/guides/auth/sessions), [Storage](https://supabase.com/docs/guides/storage/security/ownership), [Workers R2](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) y [límites de Edge Functions](https://supabase.com/docs/guides/functions/limits).
