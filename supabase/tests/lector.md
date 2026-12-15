# Lector del piloto administrativo

La URL de lectura es `fanfiction.html#leer/<uuid-historia>/<uuid-capitulo>`.
El fragmento mantiene los filtros del catálogo. Las flechas izquierda y derecha
cambian de capítulo. Inicio vuelve arriba. Escape cierra primero el panel o el
enfoque y después vuelve al catálogo. Las marcas y los ajustes se guardan solo en
el navegador, bajo `yw.ff6.<usuario>.`. No se guarda el contenido. La posición se
expresa como fracción del desplazamiento y la estimación usa 220 palabras/minuto.
El final de un texto desplazable marca la lectura salvo desmarcado explícito.
Los capítulos que caben en pantalla se pueden marcar manualmente.

## Seguridad y coste

La ficha anterior solo devolvía títulos. La RPC propuesta añade los UUID
autorizados, sin cambiar la firma ni la salida de fanfic_catalogo. Requiere
auth.uid() y es_administrador(). No concede permisos de tabla, no cambia RLS y
no modifica Cron. Reutiliza el índice parcial de etapa 5. La consulta recorre
metadatos de una historia y devuelve como máximo treinta entradas de índice.
Solo se lee el cuerpo de un capítulo al abrirlo. Al recuperar visibilidad se
comprueba su disponibilidad con metadatos. No hay suscripción en vivo.
Las llamadas de lectura no escriben en Supabase. No hay sincronización entre
dispositivos. El navegador compartido no es una bóveda de preferencias.

## Reproducción exclusivamente local

Usar un clúster desechable vacío sin TCP con base etapa45 y usuario postgres.
Instalar pg y playwright y definir CHROMIUM con la ruta al ejecutable.
Desde la raíz, con PGHOST apuntando al directorio del socket y sin DATABASE_URL:

```sh
export PGUSER=postgres PGDATABASE=etapa45
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/catalogo-ci.sql
node supabase/tests/lector.cjs
# Regresión acotada cuando se modifiquen rutas o ficha
node supabase/tests/catalogo-rutas.cjs
node supabase/tests/catalogo.cjs
```

El fixture de etapa 4 solo se inicializa una vez en un clúster nuevo.
Las pruebas cargan las etapas 5 y 6 en una transacción local y hacen rollback.
El transporte de Chromium se sustituye por consultas al PostgreSQL local, sin
claves ni contacto con producción. El workflow de la rama de etapa 6 usa ese
fixture y publica las doce capturas ficticias con sus SHA-256 durante siete días.

Antes de cualquier apertura pública sigue pendiente verificar con una segunda
cuenta común autenticada en producción el rechazo del lector, el catálogo y
las RPC. No crear esa cuenta sin permiso. La instalación remota y la fusión
requieren autorizaciones independientes.
