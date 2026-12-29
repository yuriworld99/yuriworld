# E.7 · Servicio privado GUARD y transición asistida

## Decisión

El candidato está preparado para revisión de desarrollo. Mantener el piloto exclusivamente administrativo. La instalación sigue bloqueada y las bajas automáticas y las transferencias permanecen deshabilitadas. Todo el SQL de esta carpeta pertenece a una base desechable. Nunca enviarlo a Supabase. El servicio remoto, el aislamiento efectivo de proveedores y la custodia externa siguen pendientes.

## Qué se ejecutó

| Evidencia | Resultado |
| --- | --- |
| T7 · 01–04 | Manifiesto alterado, pausa, asistencia, operaciones pendientes, permisos de clientes anteriores, retiro y privilegios heredados. Se conservó la ejecución final aprobada. |
| T7 · 05–08 | 51 rutas sintéticas en ambos canales, suplantación, MFA, canal incorrecto, una reserva concedida entre 12 solicitudes, reinicio, expiración, drenaje y Worker sin limpieza. |
| T7 · 09–11 | Se rechazó el último destino protegido antes de escribir el primero. La recuperación con clave anterior y la respuesta perdida de R2 terminaron con una escritura por proveedor y ambas huellas correctas. Sin API de baja o transferencia en GUARD. |
| E.5 afectada | G01, G04, G07, G09, G10, G12, G14 y G16 aprobadas sobre el contrato anterior sin ancla. |
| Cruce con etapa 10 | C01–C06 aprobadas. Interruptor latente, RLS desactivada, permisos sobrevenidos, carga propia administrativa durante pausa, colaboraciones en ambos órdenes, concurrencia entre conexiones. Siete cuentas ficticias conservadas. |
| Worker en workerd | W01–W05 aprobadas. Entrada única, autenticación independiente, respuesta errónea o ajena, acuse privado, colisión, confirmación ambigua y redirección. |
| Regresión conjunta | El comando equipo.sh --baja terminó correctamente en la copia combinada, incluidos los nueve casos de Chromium, compatibilidad de equipos, dependencias, recuperación y créditos. Es la regresión del subsistema de cuentas. |

Las once T7 se contaron una sola vez. El contenedor de Node aparece además como prueba padre. T7-08 había fallado inicialmente por una importación prematura de crearWorker en la prueba. La segunda ejecución ya estaba aprobada y se conservó. El último registro de cada grupo está identificado más abajo. Duración y rutas efímeras pueden cambiar al reproducir.

PostgreSQL 17.12, Node 24.22.3, pg 8.23.1, SDK de Supabase 2.49.4, Chromium 156.0.8078.79 y Playwright 1.66.0. Se utilizó workerd 2026-12-25 de @cloudflare/workerd-linux-64 1.20261225.1. El binario se verificó con la integridad SHA-512 del paquete. El transporte RPC se ejecutó en el motor real local. Auth, capacidad de exclusión externa, Storage y bucket son dobles de laboratorio. En C01–C06 las identidades son estáticas. En T7 y W7 el SDK trabaja con tokens de prueba firmados localmente. No hay un despliegue de este adaptador.

## Reproducción manual

Usar un usuario sin privilegios, dependencias locales y PostgreSQL con initdb y pg_ctl en PATH. Para W7 añadir workerd al PATH. Se crea un clúster nuevo con socket Unix privado y TCP deshabilitado. Los procesos de trabajo usan datos inventados. No pasar credenciales ni usar el inventario físico como fixture. Los comandos son independientes. Ejecutar sólo el grupo afectado.

```sh
(cd supabase/laboratorio/e5 && sha256sum -c SHA256SUMS)
(cd supabase/laboratorio/e7 && sha256sum -c SHA256SUMS)
bash supabase/laboratorio/e7/laboratorio.sh
bash supabase/laboratorio/e5/laboratorio.sh '^G(01|04|07|09|10|12|14|16) '
bash supabase/laboratorio/e7/binding.sh
bash supabase/laboratorio/e7/cruce.sh
bash supabase/laboratorio/e7/cruce.sh --regresion
```

El cruce requiere Git, Python 3 y las dos revisiones locales fijadas. Para la regresión de navegador, usar el Chromium del laboratorio. El interruptor --regresion reproduce el comando ejecutado sobre el árbol temporal. No se ha solicitado un flujo automático de CI.

## Condición de compatibilidad con el PR 10

- PR 12 de seguridad general, base de E.7 en 43fba3d9b0dbdd76d3b3b2541fad34590376902d.
- PR 10 de colaboraciones en 3cfba8bd06923f415827bcc7ff1b4388eafec403.
- Ancestro común 75001b242ea234cabaac6b78ff53adccba728d0b.
- Las dos ramas añaden versiones distintas de baja-proveedores.cjs, baja-segura.cjs y baja.cjs en supabase/laboratorio. La prueba utiliza las tres versiones del PR 12 para conservar la recuperación y los controles más recientes, y el adaptador de dependencias del PR 10. El cruce es una copia temporal, sin fusionar ramas.
- En esa composición, el manifiesto de equipo original verifica 15 de 18 archivos. El candidato para integración sólo sustituye esas tres huellas. Se comprobó el original frente al commit de equipo y cada reemplazo frente al de seguridad. Resultado 18 de 18 y 14 migraciones de laboratorio verificadas. El archivo original permanece intacto.
- Antes de integrar, revisar esas tres resoluciones, actualizar el manifiesto de equipo en su rama bajo autorización y volver a ejecutar ambas CI. El workflow del PR 12 supone 13 migraciones en su rama aislada. Si se reutiliza con la composición de 14, fijar explícitamente la migración adicional y su huella en vez de retirar la validación. Ningún resultado local sustituye las comprobaciones de la futura integración.

## Modelo de seguridad

1. En el ensayo de runtime, subir-img.mjs se carga íntegro. Sólo tiene una entrada local de prueba. La salida de autenticación termina en un doble interno. El proveedor y el motor se conectan mediante sockets Unix y no hay rutas hacia los proveedores. El módulo privado binding.mjs expone abrir y cerrar por RPC. No ofrece fetch público, listado, conciliación, restauración, eliminación ni cambio de propietario. El servidor deberá impedir el acceso directo al adaptador MOTOR. El puente HTTP privado de la prueba está limitado al socket Unix del laboratorio. No exponerlo a Internet.
2. Con compatibilityDate 2025-12-01 el motor rechazó redirect error sin fetch_redirect_error. Se fijó esa opción para el Worker y el servicio privado en la configuración de ensayo. W05 exige que una respuesta 307 no reenvíe el cuerpo ni el bearer. Se corrigió también el transporte local para conservar el esquema HTTPS de la petición y denegar salida de red IPv4 e IPv6. No se relajó la validación de origen ni se modificó el candidato de E.4.
3. El servidor revalida usuario, emisor, sesión, MFA y vencimiento. La reserva persiste y usa exclusión por cuenta y unicidad de ruta entre proveedores. El ancla de 51 claves se valida fuera del navegador y se transmite sólo dentro de la transacción. El ajuste SQL local identifica la versión de la lista. No autentica al invocador. Usar roles privados sin acceso del cliente ni credenciales de propietario. El superusuario del clúster temporal y las tablas ficticias no constituyen una configuración de producción.
4. GUARD admite sólo cargas propias. Se conserva la carga propia del administrador. Las operaciones asistidas sobre otras cuentas precisan autoridad y titularidad verificables por separado. La reserva sin confirmar permanece incluso tras vencer. Sólo el operador puede resolverla tras demostrar que ambos proveedores y las referencias terminaron sus operaciones.
5. En el ensayo conjunto se aplican transicion.sql, barrera.sql, corte.sql y retirar.sql en ese orden. El control adicional exige el modo asistido, verifica los permisos y la forma de las políticas y bloquea nuevas reservas por deriva. Los ensayos T7 de base preceden a esa capa adicional. El ensayo combinado verifica la capa con C01–C06 y W01–W05. Comprobar también el contenido exacto de las políticas reales antes de cualquier cambio. Los nombres y modos de tres políticas por sí solos no acreditan sus predicados.
6. El manifiesto privado anterior se comprobó sin listar R2. Mantener protegidos los cinco objetos compartidos, 14 discrepancias de Storage, una de ruta, nueve históricos y 22 sin referencia. Los últimos dos grupos conservan los 31 sin referencia activa. No deducir titularidad de la carpeta. El verificador local sólo imprime el total. La lista individual permanece fuera de Git. El operador tendrá que fijar la huella del archivo y el ancla por un canal independiente del servicio.
7. La restauración limita la caja a 200 objetos, 32 MiB de archivos y 512 KiB de metadatos. AES-256-GCM protege contenido y clave de datos, con identidad, operación, versión de clave y vencimiento autenticados. La versión anterior de la clave debe permanecer recuperable mientras haya cajas pendientes. No exponer claves ni respaldos en repositorios, navegador o registros. Ensayar custodia y rotación externas antes de instalar.

## Secuencia futura bajo autorización independiente

1. Fijar las revisiones y la huella del módulo realmente exportado, además del enrutamiento, versiones, binding y permisos. La versión 5baa9524 y la configuración documentada por el titular no acreditan los bytes desplegados. Reservar una ventana controlada. Conservar dependencias y ACL originales en privado. Verificar el canal de asistencia sin exigir una sesión activa y preparar recuperación externa comprobada.
2. Verificar en el entorno autorizado el contrato privado del servicio, identidad entre servicios, secretos del servidor, control de sesión, límites y permisos efectivos. Mantener sin exposición pública GUARD, MOTOR y las capacidades del operador. Usar rutas sintéticas independientes autorizadas para una futura validación auténtica, sin afectar objetos ni cuentas existentes. Ante falta de aislamiento, cancelar.
3. Habilitar sólo la vía asistida. Pausar nuevas escrituras en todos los caminos y drenar cargas, referencias e intenciones en curso. Considerar las sesiones antiguas, URLs firmadas, claves de servicio, herramientas administrativas y escrituras directas. Asegurar alternativas legítimas para perfiles, muro, recomendaciones y portadas. Comprobar el bloqueo directo del cliente antiguo tanto en Storage como en la RPC de baja. Conservar lectura ordinaria. Una política RLS no protege por sí sola frente a un rol privilegiado.
4. Retirar el recurso de limpieza, rutas alternativas, revisiones alcanzables y consumidores programados. Comprobar que no hay efectos de mantenimiento por GET ni consumidor legítimo pendiente. Revocar la credencial antigua por un procedimiento independiente. Nunca probar el mecanismo antiguo suministrando una clave en una URL.
5. En una intervención separada, verificar la firma sin argumentos, ausencia de sobrecargas, dependencias, concesiones directas e indirectas y huella de prosrc de urls_en_uso. La referencia anterior es f4bc30100b20356fe313bf5df717926a578be3902133575f81001d964cd6987b. La propuesta mínima es retirar EXECUTE a anon y authenticated con RESTRICT. Conservar la función, el propietario y los usos internos legítimos. Si PUBLIC, roles heredados o proxies conservan la capacidad, cancelar y revisar. Verificar accesos efectivos y definiciones antes de confirmar la transacción. El ensayo usa una función de marcador y no representa una revocación real.
6. Publicar sólo tras autorización la interfaz compatible con acuse guard-v1, sin reintento de resultado incierto, retirada directa ni carga alternativa sin reserva. Habilitar cargas gradualmente tras verificar lista protegida, versiones, controles y lecturas de confirmación. Probar sesión y cliente antiguos y actuales. Mantener bajas automáticas y transferencias desactivadas.
7. Ante error, pasar a pausa conservando la vía asistida y la posibilidad de cerrar operaciones conocidas. Congelar los casos ambiguos, conservar diario, claves, versiones y archivos. Conciliar desde una instancia nueva sin asumir éxito por expiración. Si se perdió la respuesta, leer primero. Para compensar, validar la caja completa, titularidad y referencias y exigir creación condicional sin sobrescritura. Releer y comparar metadatos y SHA-256. Detenerse ante archivo cambiado, compartido o protegido. No hay una transacción distribuida entre proveedores.
8. Limitar la reversión a una versión segura que siga imponiendo la reserva o mantener servicio asistido. Nunca reactivar la limpieza, la baja anterior ni los permisos inseguros como mecanismo de recuperación. Revisar manualmente las operaciones inciertas como máximo cada 15 minutos y atender de inmediato las próximas a vencer. No programar tareas adicionales.

## Capacidad y planes actuales

- Opción preferida para ensayar el ingreso de cargas. Un [Service Binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/) con acceso exclusivo desde el Worker. Requiere validar disponibilidad, identidad del servicio, transporte privado del motor hacia PostgreSQL y compatibilidad del adaptador antes de instalar. [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) documenta 100.000 solicitudes diarias, 10 ms de CPU, 128 MB y 50 subsolicitudes por invocación. Medir hash, autenticación y lecturas con 5 MiB. La CPU del Worker anterior no predice este coste.
- [R2 Standard](https://developers.cloudflare.com/r2/pricing/) incluye 10 GB-mes, un millón de operaciones A y diez millones B al mes. Una escritura y una lectura de confirmación consumen ambas clases. No asumir que las cuotas completas están libres.
- Alternativa a evaluar en el proyecto existente. [Supabase Free](https://supabase.com/docs/guides/platform/billing-on-supabase) documenta 500 MB de base por proyecto, 5 GB de transferencia y 500.000 invocaciones Edge. Las [funciones](https://supabase.com/docs/guides/functions/limits) disponen de 256 MB, 2 segundos de CPU y 150 segundos de duración en Free. Requerir autenticación entre servicios y aislamiento de roles. Las relecturas de Storage pueden sumar 5 MiB por confirmación.
- Para recuperación, preferir un operador privado autorizado con almacenamiento cifrado externo bajo control del titular. La caja de 32 MiB más las copias en memoria puede exceder el margen del Worker. Medir antes de habilitar. Si faltan cuota, custodia o un transporte privado verificable, mantener el modo asistido. No se creó infraestructura ni se contrataron servicios.

## Huellas locales SHA-256

El manifiesto SHA256SUMS de esta carpeta cubre el código, el procedimiento y las dependencias locales relevantes. Las huellas de ejecución identifican registros concretos, incluidos tiempos variables. Las trazas, la lista privada y el binario quedan fuera de Git.

| Evidencia | SHA-256 |
| --- | --- |
| Lista privada E.5 | c6daf094890b64d8d79e6a67042651500582ea5d3c31f7c9ef2710f420c4a80f |
| Ancla de las 51 huellas ordenadas | fc7e418a89c7a6ff3a85db61ec9d273968117bdfbaa2d1e8ee5f963f78f83fa3 |
| T7 conservado | c9c05fc67b753986f959751e1ba597725a4e88ce73a084139b274f927b8cabb4 |
| Ocho regresiones E.5 | bddb08bf80490da5657d365aa27d3c1d5dce61f0dfa24143a9b7ebd1e0b029ca |
| Regresión conjunta | d613c3ab4867126ef1ffd32e19a764f1b666d5a01fe346bb827beb6b9e7970b2 |
| C01–C06 | 8a920a4f4094f6447ec922a588389ed847524f10effd903bf7107ab119b6c98a |
| W01–W05 | d8b8876a2d2061e9274a90a6c05de1998ff73cf355604f245beab4f097af9e25 |
| Manifiesto combinado propuesto | be1830786001e3432bf8a16b4da1f0f01d1f7843fa84767f2db7857d8c4f6d76 |
| Manifiesto privado de evidencias | 39523f95e87b1cdd45e17b25a150fe77fab454c79986734eacabcf127c8a1759 |
