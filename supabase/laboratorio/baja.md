# E.3 · Baja segura de cuentas en desarrollo

**Mantener el despliegue bloqueado hasta validar los servicios.** La pantalla de E.1 requiere el servicio interno `baja-segura`. El servicio de este directorio funciona exclusivamente en el laboratorio de `estudio-local.sh`. No se incluye una migración para producción. No está conectado a usuarios, buckets, secretos ni procesos remotos.

## Contrato

- `baja-segura.cjs` construye el servicio con el SDK de Supabase, transporte local obligatorio a un dominio reservado, adaptadores privados e identificación de clave activa. El único método para la interfaz es `request(Request)`. La aplicación envía POST con su bearer y únicamente `expected` y `operation` (UUID). No se aceptan rutas, cuentas alternativas, clave de servicio ni decisiones de autorización desde el cliente.
- `baja-http.cjs` limita el cuerpo a 1 KiB y devuelve respuestas sin caché. Sólo `deleted` con el UUID original confirma la baja. `blocked` indica dependencias anteriores a la reserva. Ante error, `review`, tiempo agotado o recibo ajeno, conservar la referencia y consultar al operador. Nunca repetir el borrado automáticamente.
- El servidor llama a getUser y getClaims, valida emisor, audiencia, rol, identificador de sesión, titular, vigencia y contraseña de los últimos cinco minutos. Comprueba también la existencia, edad y nivel de la sesión en PostgreSQL. Un token recién refrescado no basta. La política MFA del laboratorio requiere aal2 si corresponde. No hay identidad, contraseña ni clave persistidas por el coordinador.
- `baja-pg.cjs` requiere un socket local, base efímera sin TCP y tablas ficticias. `baja-fixture.sql` define el esquema privado con RLS, sin permisos para roles de aplicación. Las reservas funcionan con una conexión dedicada, bloqueo de sesión por cuenta y unicidad parcial. Cada transacción con bloqueos de fila es corta. Nunca usar agrupación por transacción para este bloqueo.
- El precontrol protege administración, obras, borradores y planificación privada. Las dependencias futuras se validan en un módulo separado. Comprueba FK directas restrictivas y vuelve a validar antes de la baja. El esquema general no habilita transferencias ni depende de objetos pendientes de instalación.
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

Desde la raíz, con las versiones y dependencias del workflow baja-segura, ejecutar `node supabase/tests/baja-e3.cjs` y `bash supabase/tests/estudio-local.sh --baja`. PostgreSQL es descartable. Las nueve comprobaciones de Chromium interceptan todas las solicitudes. El SDK usa transporte local y los servicios de identidad, R2 y Storage son ficticios. El laboratorio no constituye un respaldo de producción.

|Caso|Evidencia local|
|---|---|
|E01|Registro privado sin acceso de anon ni authenticated|
|E02|Cuentas protegidas y dependencias rechazadas antes de retirar objetos|
|E03|Suplantación y verificación fallida|
|E04|Recibo confirmado y doble solicitud|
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
|UI|Administrador, permisos desconocidos, cambio de cuenta, dependencia, servicio ausente, recibo ajeno, pausa asistida, éxito y error de cierre local|
|E15–17|Cifrado aleatorio, integridad del contenido y contexto, clave incorrecta, rotación y reserva tras fallo|
|E18–21|AMR, MFA, revocación incompleta, respuesta perdida y confirmación falsa|
|E22–30|SDK, segundo cursor, titularidad en ambos proveedores, imagen compartida, ciclo, reserva ausente, errores e interrupción|
|E31–34|101 objetos, última página ambigua, escrituras en curso, exclusión y recuperación por vencimiento|
|E35|Reserva perdida entre proveedores y restauración tras reiniciar|
|E36–39|Corte incompleto, antigua RPC y retirada directa bloqueadas, permisos y retorno asistido|
|E40–41|Copia legítimamente vencida, recuperación de metadatos y conflicto en la restitución|
|E42|Custodia, pérdida del acceso, recuperación y rotación de claves ficticias|
|E43|Conciliación offline de dos inventarios y referencias|
|E44|Escritura condicional en ambos adaptadores|

## Custodia privada

El módulo de custodia usa RSA-OAEP con SHA-256 y claves de 3072 bits o más para proteger la clave de envoltura del servicio. La etiqueta vincula su identificador. En las pruebas el par vive sólo en memoria. Para una instalación real, el responsable debe mantener la clave privada fuera del servicio y del repositorio. Verificar por otro canal la huella de la pública, guardar sólo el contenedor protegido en custodia independiente y ensayar la restitución desde otro proceso. No retirar una versión antigua sin reconciliar antes sus registros. Si se pierde el acceso a una clave necesaria, suspender las bajas automáticas. El plazo de trabajo no autoriza destruir copias de incidentes.

## Conciliación R2 de solo lectura

El analizador offline no tiene cliente de red. Usar únicamente archivos privados y fuera del árbol Git. Recoger la versión activa del Worker, sus rutas y nombres de bindings, los controles de identidad, titularidad, sustitución, método y acceso, las métricas de operaciones y el consumo. No exportar secretos, cabeceras de sesión ni el contenido de objetos. Confirmar todos los alias de CDN, los orígenes de cargas y las operaciones pendientes antes de certificar el alcance.

1. Tomar un listado completo paginado de R2, un corte coherente de las referencias vigentes de PostgreSQL y un segundo listado de R2. La lista de campos de referencia está en `baja-proveedores.cjs`. Incluir cada imagen de las publicaciones, los alias históricos de R2 y los archivos que el inventario de copias identifique. Separar referencias exclusivas de Storage. Investigar por separado referencias externas, enlaces embebidos, copias históricas y rutas dudosas.
2. Normalizar la clave exacta con el bucket lógico y la ruta. Pseudonimizar en privado con HMAC-SHA-256 y la misma clave aleatoria externa para ambos recorridos y el corte de referencias. Aplicar dominios distintos para rutas, cuentas, cursores, versiones y alcance. La cuenta de la ruta y el actor usan el mismo dominio que el titular. No aceptar como titular una ruta ni metadatos proporcionados por el cliente. Si el servidor no puede acreditar un titular, usar null. Para comparar contenido usar exclusivamente SHA-256 comprobado del objeto o null. Un ETag no demuestra igualdad de contenido.
3. El JSON de entrada contiene `scope` (huella del alcance), `complete` (true únicamente al terminar ambos listados y las referencias), `first` y `second` (listas de páginas), y `references` (pares key, actor). Cada página lleva cursor, next y objects. El cursor inicial y el next final son null. Cada objeto lleva key, version, owner, pathOwner, bytes y sha256. Las huellas se codifican en hexadecimal minúsculo. El ejemplo sintético está en `supabase/tests/baja-e3.cjs`.
4. Ejecutar `node supabase/laboratorio/baja-inventario.cjs < inventario-privado.json` en el entorno privado. Rechazar discrepancias o listados parciales. El programa verifica coherencia interna, no la autenticidad ni la exhaustividad de un exportador. Los resultados sin referencia son candidatos a revisión, nunca una orden de eliminación. Los dos recorridos no descartan una modificación transitoria entre ellos.

## Orden obligatorio antes de una futura instalación

1. Mantener separada la corrección general sobre el esquema 1–9. Antes de añadir un módulo nuevo, integrar sus dependencias en el precontrol y la confirmación, y ensayar las dos ramas juntas. No ejecutar el SQL de laboratorio en Supabase.
2. Fijar los commits revisados. Obtener y verificar restauración de definiciones, autorizaciones y archivos en un entorno aislado. Resolver las ambigüedades del inventario, preparar las claves y comprobar la revocación efectiva de sesiones. Confirmar capacidad de memoria, cuota, retención y atención de incidencias. Cancelar ante una dependencia sin resolver.
3. Verificar la capacidad de respuesta del canal de privacidad publicado, incluso sin sesión. El operador debe comprobar al titular por un canal independiente y validar dependencias. Una petición por correo nunca autoriza por sí sola una eliminación. No pedir contraseña, códigos ni claves. Registrar el caso y resolverlo por el circuito protegido.
4. Preparar bajo autorización una versión específica del servicio para el esquema real, con conexión dedicada y permisos mínimos. Probar sin habilitar la vía automática. Sustituir los usos legítimos de retirada directa en perfil, publicaciones, recomendaciones, muro y administración por operaciones de servidor que comprueben titularidad y referencias. Ensayar altas, edición y limpieza de fallos con clientes anteriores y actuales. Exigir a todos los escritores del Worker y Storage la reserva persistente. No continuar si queda una ruta sin control.
5. Poner el servicio en modo asistido, drenar operaciones y bloquear las vías antiguas de retirada en ambos proveedores. En una transacción de permisos revisada aparte, retirar la ejecución antigua a los roles de aplicación, incluidas concesiones heredadas, y cerrar la retirada directa manteniendo las demás operaciones legítimas. Verificar con dos clientes la denegación efectiva incluyendo caché y JWT anteriores. Los controles del laboratorio emplean tablas y roles ficticios. No copiar sus nombres a producción.
6. Activar la interfaz compatible en modo asistido y comprobar el canal anterior al corte. Activar la baja automática sólo tras verificar recuperación y recibos en un entorno auténtico autorizado, sin sesiones residuales. Revisar operaciones inciertas al menos cada 15 minutos y atender de inmediato las vencidas. No se crea un Cron.
7. Si falla algo, volver a modo asistido sin reactivar la RPC ni la retirada directa. Drenar E/S, comprobar el recibo, bloquear solicitudes duplicadas y conciliar individualmente. Ante objeto modificado, propietario ambiguo, identidad ausente sin recibo o fallo de clave, aislar el caso sin sobrescribir ni purgar. La reversión de la interfaz no revierte una baja confirmada.

Referencias oficiales de [Auth](https://supabase.com/docs/guides/auth/managing-user-data), [sesiones](https://supabase.com/docs/guides/auth/sessions), [Storage](https://supabase.com/docs/guides/storage/security/ownership), [condiciones en R2](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) y [límites de Edge Functions](https://supabase.com/docs/guides/functions/limits).
