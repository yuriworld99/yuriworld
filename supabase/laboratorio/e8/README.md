# E.8 · Preparación de GUARD y decisión de instalación

**Estado de partida.** Desarrollo aislado en seguridad/baja-segura. Instalación y despliegue retenidos. Esta carpeta sólo contiene documentación, controles y laboratorios. Ningún archivo se debe ejecutar contra producción. Las cuentas permanecen en régimen asistido en el candidato. No se habilitan la baja automática, la transferencia de propiedad ni el acceso público a Fanfiction.

## Evidencia reproducible

GitHub Actions conserva el trabajo de seguridad anterior. Usa permisos de lectura, sin persistir credenciales, reproduce los dos commits en una copia temporal y no instala servicios. El manifiesto privado de 51 rutas y las claves de cifrado reales quedan fuera del repositorio, del runner y de los artefactos. El laboratorio usa rutas nuevas.

| Grupo | Control |
|---|---|
| G01, G04, G07, G09, G10, G12, G14 y G16 | Ocho casos dentro de las 26 pruebas de E.5. Se cuentan una vez. |
| T7 01–11 | Transición, clientes antiguos, credenciales sintéticas, reservas, conservación y recuperación cifrada. |
| C01–C06 | Permisos, pausa, acuses, reservas frente a colaboraciones y conservación de créditos en el esquema combinado. |
| W01–W05 | RPC de workerd local, autenticación independiente, redirección, conflicto, respuesta inválida y ausencia de confirmaciones falsas. |
| Regresión conjunta | Pruebas de baja con las dependencias de colaboración y Chromium, en una copia desechable. |
| R01–R03 | Exportación de PostgreSQL, cifrado, rechazo de alteración y recuperación en un clúster independiente. |
| P01–P11 | Validación sintética del presupuesto y rechazo de entradas incompletas. |

Los 30 casos G, T7, C y W son la matriz E.7. Los recuentos de otras suites no se suman a esa cifra. El control de cobertura usa los identificadores de cada caso. Un proceso exitoso sin sus pruebas, una omisión o un duplicado hacen fallar el trabajo. Ver el resumen y el log por paso. El runtime usa el paquete oficial workerd 1.20261225.1 para Linux x64 con huellas independientes del paquete y del binario. La fecha de compatibilidad 2025-12-01 del ensayo exige fetch_redirect_error. Auth y los proveedores de objetos son dobles locales. Las pruebas de PostgreSQL y Chromium se ejecutan con sus motores reales y datos ficticios.

## Resolución preparada de los PR

La propuesta fija el PR 10 en 3cfba8bd06923f415827bcc7ff1b4388eafec403 y la referencia de seguridad del PR 12 en a3e17721730efa48aed536e7aeb963cf70a1be03. El ancestro compartido es 75001b242ea234cabaac6b78ff53adccba728d0b. Detener la integración si una revisión cambia los archivos o sus dependencias.

| Archivo en supabase/laboratorio | Resolución prevista |
|---|---|
| baja-proveedores.cjs | Tomar la versión del PR 12. Verifica referencias sobre todos los destinos, incluso ausentes. Rechaza catálogos filtrados por RLS, lecturas antiguas y rutas ambiguas. |
| baja-segura.cjs | Tomar el control compartido barreraRecuperacion del PR 12, que exige exclusión sobre ambas tiendas y referencias. Conservar e5/integracion.cjs y e5/guard.cjs en el árbol resultante. |
| baja.cjs | Tomar la validación completa previa del PR 12. Verificar contenido y metadatos de todos los objetos presentes antes de restituir el primero que falte. |

Mantener el adaptador de dependencias editoriales, las migraciones y las pruebas del PR 10. Se propone cambiar exclusivamente tres entradas de supabase/tests/equipo-baja.sha256. La copia combinada debe validar las 18 huellas y las 14 migraciones. La rama general conserva sus 13 migraciones. La integración futura debe validar por separado la decimocuarta. No retirar los controles históricos.

Desde la raíz con las dos revisiones disponibles, el siguiente comando genera una propuesta para revisión. No escribe sobre ninguna rama.

```sh
python3 supabase/laboratorio/e8/propuesta.py --patch > /tmp/propuesta-e8.patch
sha256sum /tmp/propuesta-e8.patch
```

SHA-256 del parche generado en el ensayo, con atributos Git estándar, 6a621ff6d0c743e09fe744a02da8d126b4f622ab4bf180b87bc58665f0098316. SHA-256 del manifiesto propuesto be1830786001e3432bf8a16b4da1f0f01d1f7843fa84767f2db7857d8c4f6d76. No aplicar el parche al PR 10 aislado. Requiere las dependencias del PR 12. Tras una autorización futura, resolver los conflictos en una composición revisada, comparar las tres rutas con los blobs fijados, validar el manifiesto y ejecutar ambas CI antes de aprobar cualquier fusión. El ensayo temporal no garantiza que dos ramas futuras se fusionen sin conflictos.

## Ensayo de recuperación y alcance del respaldo

Ejecutar `bash supabase/laboratorio/e8/respaldo.sh` como usuario normal con las herramientas cliente y servidor de la misma versión mayor de PostgreSQL en PATH. Crea dos clústeres sin TCP con sockets privados. El primero aporta un esquema de laboratorio con RLS y 51 registros. Se incluyen 51 objetos simulados con metadatos y una copia lógica en formato personalizado. Se cifran con el formato YW2 y AES-256-GCM, con envoltura RSA-OAEP SHA-256 de la clave de caja. Se apaga el origen y otro proceso rechaza una caja alterada y un identificador de clave erróneo antes de restaurar mediante pg_restore en una transacción. Se comparan roles de prueba, ACL, visibilidad de filas, versiones y huellas después de restaurar en almacenes en memoria.

El rol de prueba se crea explícitamente en destino. La clave privada efímera vive sólo en el directorio privado del ensayo. Los archivos se retiran al terminar el ensayo. No se conservan datos de recuperación en Actions. Este ejercicio no demuestra recuperación de Auth administrado, objetos físicos, secretos de infraestructura ni un respaldo completo de producción. El límite del formato de recuperación de una cuenta es 200 objetos, 32 MiB y 512 KiB de metadatos. No empaquetar todo el sitio en una caja de cuenta.

### Procedimiento de respaldo completo futuro, sujeto a autorización

1. Registrar responsable, versión de PostgreSQL, CLI, hora UTC y objetivo de recuperación. Reservar almacenamiento externo cifrado del titular y una segunda copia offline. Inventariar mecanismos de escritura y automatizaciones. Para un punto coherente, planificar pausa y drenaje autorizados de todos los canales, incluidas URL firmadas y trabajos. Si no se puede demostrar coherencia entre DB y objetos, declarar la copia parcial y cancelar el corte.
2. Usar en la máquina autorizada la autenticación oficial y una identidad de lectura suficiente. No pegar claves en chat, argumentos, logs o Git. Aplicar la [guía oficial de exportación](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) para roles, esquema y datos, con opciones de la versión instalada. Guardar aparte historial, extensiones, propietarios, funciones, políticas, permisos, configuración de Auth, cambios personalizados de auth y storage, tareas y funciones externas. Verificar las exclusiones de los esquemas gestionados. Registrar lo que requiere reconfiguración, rotación o asistencia del proveedor. Un volcado lógico no garantiza recuperar secretos, sesiones ni contraseñas de roles. No iniciar recuperación si una dependencia indispensable queda fuera.
3. Supabase [excluye los archivos físicos del respaldo de la DB](https://supabase.com/docs/guides/platform/backups). Con autorización aparte para la copia, extraer versiones y bytes de Storage y R2 por interfaces oficiales sólo de lectura, conservando rutas exactas, variantes, propietario, metadatos HTTP y personalizados, clase, tamaño y SHA-256. Conservar objetos compartidos, históricos, ambiguos y sin referencias. No usar ETag como SHA-256. Incluir código exacto, bindings y configuración de Worker, DNS relevante, reglas, certificados e identidad de servicios. Guardar por separado las instrucciones de reprovisión para secretos no exportables. No se repitió el inventario de E.5.
4. Cifrar antes de transferir. Para el respaldo completo usar un contenedor de respaldo autenticado por bloques, probado en local y dimensionado para el volumen. Generar identificador de conjunto y manifiesto interno de objetos y partes. Autenticar orden, tamaño, identificador, versión y digest de cada parte y firmar el manifiesto completo. No reutilizar nonces. Generar una clave por copia y envolverla con la clave pública de recuperación del titular cuya huella se verificó por un segundo canal. Mantener la clave privada cifrada en soporte separado y una segunda copia de emergencia bajo su control. Conservar las claves previas mientras haya cajas pendientes. Rotar por nueva envoltura y verificar descifrado antes de retirar versiones anteriores.
5. Verificar firma y SHA-256 de cada copia desde el destino. Descifrar desde el medio externo en una máquina aislada, sin red de salida. Restaurar en orden de dependencias roles, estructura, datos, restricciones, permisos e historial en un clúster compatible nuevo de laboratorio. Mantener desactivados cron, webhooks, emails, push y escrituras externas. Restaurar archivos a destinos vacíos aislados sin sobrescritura. Validar huellas, propietarios, referencias, RLS, cuentas protegidas y roles efectivos. Registrar faltantes, duplicados, tiempo de restauración y último instante recuperable. Exigir cero diferencias inesperadas, pérdida cero del corte y recuperación dentro de la ventana acordada. El operador debe documentar retención y eliminación futura por separado. Conservar la última copia válida durante cualquier incidencia.

## Validación auténtica pendiente

Requiere autorización independiente antes de cualquier escritura o cambio de infraestructura. Confirmar primero si existe un entorno privado ya disponible, sin crear proyectos. Si sólo existe producción y no hay aislamiento demostrable, mantener bloqueado el ensayo auténtico.

| Requisito | Evidencia que se exigirá |
|---|---|
| Procedencia y aislamiento | Exportar y comparar bytes exactos, rutas y configuración del Worker activo. La observación de la versión 5baa9524 no prueba identidad de bytes. Restringir acceso a los bindings y a los prefijos de ensayo. Evitar rutas públicas y fallbacks. Revisar el dominio, r2.dev, TLS y cachés. |
| Adaptador de servidor | Sustituir en una futura revisión los sockets, roles y tablas ficticios por un motor privado autenticado entre servicios. Usar credenciales de servidor con alcance mínimo. Exigir revalidación de sesión, emisor, audiencia, titular, revocación, MFA y reserva persistente. Denegar por defecto si falta el manifiesto o su ancla independiente. |
| Identidades | Dos identidades de prueba preautorizadas, una con privilegios administrativos. Validar sesión vigente, revocada, expirada, operación propia y cruce entre cuentas. No crear cuentas ni usar datos de usuarios reales. Verificar que los receptores de pruebas estén aislados de correo y push. |
| Objetos sintéticos | Autorizar una lista cerrada de rutas y operaciones y un máximo de bytes antes del ensayo. Usar exclusivamente destinos privados aislados. Exigir creación condicional, 12 intentos cruzados con una sola reserva, versión y huella leídas después de la escritura, y cero escrituras tras denegación. |
| Recuperación y deriva | Cortar la comunicación en el adaptador de ensayo antes y después del acuse. Mantener la reserva, reiniciar, conciliar y recuperar en rutas vacías. Ante cambio posterior o referencia compartida, detenerse antes de escribir. Verificar la recuperación con la clave anterior y el rechazo de una caja alterada. |
| Clientes antiguos | Probar clientes cacheados y actuales en el entorno privado. Invalidar la ruta de limpieza, las escrituras directas y las vías privilegiadas que omitan GUARD. Confirmar atención asistida y administración legítima. Sólo tras retirar todos los consumidores, proponer aparte la restricción de urls_en_uso() con comprobación de permisos efectivos y dependencias. |
| Conservación | Confirmar las 51 huellas privadas por el verificador offline E.7. Mantener protegidas las cinco compartidas, 15 discrepancias y 31 sin referencia activa. Registrar sólo agregados. Cualquier futura limpieza de objetos de ensayo necesitará autorización específica por identificador. |

## Medición antes de habilitar

Obtener métricas agregadas de los paneles existentes, sin trazas con datos personales. Registrar fecha UTC, cuenta, proyecto y periodo en evidencia privada. Medir primero la línea base, luego cargas sintéticas autorizadas de 64 KiB, 1 MiB y 5 MiB, incluidas colisión y pérdida de acuse. Tomar muestras secuenciales y concurrentes. Correlacionar invocaciones, errores, lecturas, transferencia y duración mediante un identificador ficticio efímero. Esperar consolidación de las métricas y separar el tráfico normal. Si no es separable, dejar el resultado pendiente.

```sh
node supabase/laboratorio/e8/consumo.cjs --plantilla > presupuesto.json
# Completar el archivo local en privado fuera del repositorio.
node supabase/laboratorio/e8/consumo.cjs --evaluar < presupuesto.json
```

Para cada campo aportar [base, incremento previsto, cuota confirmada]. El archivo sólo acepta cantidades finitas sin unidades. Usar MB y GB decimales. Para consumos periódicos, base incluye el gasto de toda la cuenta hasta hoy y el pronóstico conservador del resto del periodo sin GUARD. Incremento incluye la proyección máxima de cargas, relecturas, rechazos, recuperaciones y copias externas. Para picos, usar el peor valor medido del recorrido completo en base y el margen de crecimiento en incremento. Registrar p95, p99, máximos y errores. Si algún servicio no interviene, documentar su exclusión y consignar incremento cero. No rellenar métricas desconocidas con cero. Validar también almacenamiento de WAL, conexiones disponibles, límites de cada plan y otros consumos ajenos al cálculo.

Fuentes oficiales de referencia para los techos del evaluador, a reconfirmar al medir, [Workers](https://developers.cloudflare.com/workers/platform/limits/), [R2 Standard](https://developers.cloudflare.com/r2/pricing/), [Supabase Free](https://supabase.com/docs/guides/platform/billing-on-supabase) y [Edge Functions](https://supabase.com/docs/guides/functions/limits). Se toma el menor entre el techo conocido y la cuota confirmada. El 80 % es un margen operativo propuesto para este piloto. El programa devuelve 1 ante evidencia incompleta, 2 si cualquier dimensión alcanza el 80 % o supera la cuota y 0 sólo si todas están por debajo del 80 %. El resultado de capacidad por sí solo no autoriza un despliegue.

## Decisión de avance y contingencia

- **Aprobar técnicamente** sólo con revisiones conciliadas y CI verde, 30 casos completos, versión y configuración reales verificadas, las 51 rutas conservadas, pruebas auténticas con acceso privado, asistencia operativa, restauración externa comprobada, límites con margen y cero regresiones de permisos, efectos externos o discrepancias sin explicación. Conservar los PR separados hasta que el titular autorice la integración.
- **Retener** ante cualquier evidencia ausente, coste incierto, consumo desde el 80 %, credencial sin alcance demostrable o falta de ventana de recuperación. No contratar servicios para desbloquear.
- **Cancelar y pasar a contingencia** ante acceso indebido, intento de sobrescritura, fallo de restauración, pérdida de una reserva, duplicados, exposición del piloto, derivación por un cliente anterior, cuota alcanzada, cambio de versión no previsto o riesgo para un archivo protegido.
- **Orden futuro** bajo aprobación independiente. Confirmar respaldo y asistencia, pausar y drenar, cerrar rutas antiguas, retirar limpieza y revisar la ACL, habilitar únicamente cargas privadas controladas, verificar acuses e integridad antes de ampliar tráfico. Ante fallo, cerrar nuevas reservas, conservar operaciones pendientes y acuses, conciliar individualmente sin reintentos ciegos y mantener sólo un servicio asistido seguro. No reactivar rutas inseguras ni revertir datos o permisos sin autorización.
