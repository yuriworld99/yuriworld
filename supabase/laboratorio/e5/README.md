# Seguridad de cuentas · E.5 y E.6.1

## Alcance de desarrollo

Esta rama contiene la seguridad general de cuentas. No instala servicios, no conecta un bucket real, no activa la eliminación automática y no requiere los objetos de colaboración. El fixture exige una base descartable llamada etapa45, sin TCP y con las identidades ficticias del laboratorio. Se rechaza una base habilitada para bajas.

## Validación reproducible

Desde la raíz, con el entorno del workflow de baja segura, ejecutar lo siguiente como usuario sin privilegios de sistema.

```sh
bash supabase/laboratorio/e5/laboratorio.sh
bash supabase/laboratorio/e5/laboratorio.sh '^G(09|1[2-9]) '
```

El segundo comando es una selección opcional. Se necesita Node 22 o posterior, pg, el SDK Supabase y PostgreSQL con initdb y pg_ctl en PATH. El laboratorio utiliza exclusivamente un socket Unix nuevo, esquema reducido, claves efímeras, transporte reservado .invalid y archivos sintéticos en memoria. No cargar fixtures en Supabase. No se recogen credenciales ni se contactan los proveedores.

| Casos | Qué se verifica |
| --- | --- |
| G01–G03 | RLS y permisos, rol de aplicación, firma y sesión ficticias, MFA, cliente anterior y carga propia de administrador |
| G04–G06 | Bloqueo en ambas direcciones, cuentas independientes, versiones, integridad de bytes, canales y acuse repetido |
| G07–G08 | Reinicio, vencimiento, pérdida de exclusión, ausencia confirmada, versión ajena e interrupción |
| G09–G11 | Lectura de Storage y R2, doce competidores por una clave y revocación previa a la reserva |
| G12–G13 | Confirmación y conciliación de ausencia mediante el catálogo SQL de Storage conectado a GUARD |
| G14–G16 | RLS, visibilidad de la transacción, desconexión y respuestas parciales |
| G17–G19 | Cambio de versión o de operación desde otra conexión durante la descarga y ruta duplicada |
| S01–S05 | Recuperación AES-256-GCM combinada, clave anterior, cortes, archivo más reciente, referencia compartida y barrera de cuenta |
| A01 | Simulación independiente sobre una función ficticia y reversión de permisos en el clúster descartable |
| X01 | Cruce sintético, dos recorridos, tres cortes, cambios entre lecturas y salida agregada |

El workflow también verifica la regresión histórica del servicio de cuentas. Las 47 comprobaciones de E.4 permanecen separadas. El archivo privado de contraste D01–D09 y los paquetes anteriores no se publican. Para reproducir los contrastes se requiere la transcripción exacta saneada guardada por el operador. El parche clientes.patch se aplica sólo a copias temporales en sus pruebas. No forma parte del sitio activo.

## E.6.1 · Lectura de Storage

G09 utiliza un catálogo simulado. G12–G19 conectan `catalog(query)` a `montar` con PostgreSQL descartable, una tabla ficticia y descargas simuladas. La proyección anterior de tres campos impedía verificar un objeto existente y devolvía `undefined` si faltaba la fila.

`storageOne` lee identificador, bucket, nombre, versión, ambos campos de propietario, metadatos y metadatos de usuario en una sola consulta parametrizada. Sólo acepta una fila completa de un servidor primario en READ COMMITTED cuando RLS no filtra la lectura para ese rol. El servicio debe disponer de una lectura privada autorizada. La prueba no desactiva RLS ni concede acceso privilegiado a clientes.

El LEFT JOIN devuelve ocho nulos ante una ausencia comprobada. Una respuesta parcial, una ruta ambigua o una lectura sin visibilidad suficiente mantienen la reserva. Sólo el operador puede cerrar la ausencia después del vencimiento y con la barrera activa. Los casos G17 y G18 confirman que un cambio entre las dos lecturas impide emitir un recibo de guardado. La validación con los proveedores auténticos sigue pendiente.

## Contrato de GUARD

- El servidor privado construye `montar({pool,auth,issuer,inspect,r2,storage,excluir})`. El único objeto que corresponde al Worker de cargas es `GUARD` con abrir y cerrar. El SDK y el emisor proceden del servidor. El navegador no puede inyectar el proveedor ni decidir el titular. No hay rutas para cambiar de propietario.
- Al abrir se validan identidad, firma a través del proveedor de Auth, audiencia, emisor, vencimiento, sesión, MFA, ruta, huella y tamaño. Con un bloqueo corto por titular se insertan a la vez la reserva y la intención en vuelo. Cualquier rechazo revierte ambas. Las credenciales no se almacenan en el diario. La cuenta administrativa puede cargar sus archivos, usar inventario de lectura y supervisar recuperación sin disponer de una escritura pública sobre carpetas ajenas.
- Se serializa por cuenta durante las transacciones y por clave mientras hay una operación en curso. La operación externa queda fuera de la transacción. Las altas requieren una condición de creación exclusiva en R2 o upsert desactivado en Storage. Una colisión devuelta por el proveedor se distingue de una reserva denegada. La confirmación exige leer versión, titular, operación y bytes, y verificar SHA-256. Un acuse idéntico ya confirmado no repite la carga.
- El adaptador Storage requiere metadatos de operación y un catálogo de servidor. Una ausencia sólo es definitiva si el adaptador devolvió null con garantías. Un error o una lectura incoherente conserva la reserva. La lectura de confirmación puede consumir hasta 5 MiB adicionales por carga y requiere medir cuota y duración reales. No se prometen costes de producción.
- Vencimiento predeterminado de 120 segundos, limitado por el token y la sesión. Una reserva vencida sigue protegiendo la cuenta. El operador puede conciliar con una instancia nueva y una barrera que garantice que la E/S anterior finalizó. Una versión ajena exige revisión. Nunca reintentar una escritura de resultado incierto. El proveedor de exclusión debe conservar el drenaje de los dos almacenes y de las referencias hasta el final de la operación. En laboratorio esto se simula. La recuperación de una baja exige también la reserva persistente exacta y ausencia de cargas pendientes.
- El diario incluye metadatos vinculables. Definir retención y custodia privada de claves y recibos antes de instalar. No descartar la última copia de una operación pendiente. No se programan limpiezas.

## Verificaciones que faltan antes de instalar

1. Verificar versión activa, exportación íntegra del módulo, SHA-256 de sus bytes sin modificar, rutas, binding, dominio, accesos y métricas. No imprimir texto del Worker, variables, cabeceras de autenticación ni claves. Distinguir la huella del módulo de la del contenedor multipart y de la transcripción saneada.
2. El operador autorizado puede suministrar a `conciliar(listar,cortar)` el adaptador de listado de e4/inventario.mjs y una función que ejecute un SELECT nuevo de e4/corte.sql por corte. El proceso debe manejar los datos en memoria y devolver únicamente agregados. El adaptador de inventario utiliza solo GET con autorización de lectura preexistente, sin escrituras ni capacidad de limpieza. El resultado de dos listados y tres cortes coincidentes no acredita por sí solo un instante transaccional ni propiedad. Una ruta sin referencia queda para revisión. No inferir duplicados de contenido de un ETag.
3. Verificar con los proveedores reales, en un entorno expresamente autorizado, JWT, sesiones revocadas, MFA, recibos, reservas, cuotas, versiones y condiciones de creación. Demostrar que todas las escrituras de clientes viejos y de herramientas internas respetan la exclusión, incluidas las escrituras directas a Storage y las referencias compartidas. La copia administrativa entre titulares requiere un canal asistido y acreditación específica. No reabrirla en el Worker público.
4. Validar restauración independiente y custodia antes de cualquier intervención. Conservar el canal de asistencia. Retirar las dependencias antiguas y probar la compatibilidad antes de cambiar permisos. Sólo después de una autorización nueva se podrá preparar infraestructura remota y la transición coordinada de servidor y clientes.
5. Si hay diferencias, suspender la operación sin liberación automática, preservar el diario y verificar primero acuses, versiones, identidad y referencias. No revertir a una ruta insegura. La operación conjunta de los dos proveedores es reanudable, sin garantía de transacción distribuida.
