# Catálogo privado de Fanfiction

En fanfiction.html, «Descubrir» abre #catalogo tras la verificación administrativa.
El editor conserva su ruta inicial y el enlace de revisión. La búsqueda se envía
con Buscar. El fragmento de la URL conserva los filtros y la página. La ficha
enumera capítulos sin mostrar su contenido.

## Pruebas locales

Desde la raíz, ejecutá `node supabase/tests/catalogo-rutas.cjs` para probar la
navegación con controles y respuestas de prueba.

Para la integración usá exclusivamente una copia descartable local de la etapa 4
con el fixture de publicación, perfiles ficticios 1 (luna) y 3 (común), auth.uid()
basado en test.uid y sin la migración del catálogo. Se requieren pg, Playwright
y Chromium. Indicá el directorio del socket y la base local correspondiente.

```sh
PGHOST=/ruta/al/socket PGUSER=postgres PGDATABASE=etapa43813 \
CHROMIUM=/usr/bin/chromium node supabase/tests/catalogo.cjs
```

El script usa una sola conexión local y revierte el esquema y los datos al terminar.
Chromium intercepta el transporte para consultar esa transacción y no usa credenciales
ni servicios remotos. Las capturas se escriben en capturas-catalogo/ para su revisión.
Revisá las ocho combinaciones y el comportamiento de los filtros antes de fusionar.

## Alcance y pendientes

La migración incorpora una RPC solo para administradores, un normalizador interno
y un índice parcial. No modifica políticas, permisos anteriores ni Cron.
La RPC limita la portada de descubrimiento a tres fichas por sección, diez opciones
por faceta, las búsquedas a nueve obras por página y el detalle a treinta títulos
y tres sugerencias. La fecha de actualización corresponde al último capítulo publicado.
Las portadas WebP se incluyen en la respuesta limitada y se renderizan con carga
diferida. La búsqueda normalizada y los grupos pueden recorrer los metadatos visibles
en el servidor. Falta medir el coste con el volumen de prueba.

No aplicar en producción sin autorización independiente. Antes de abrir el piloto,
verificar con una sesión común autenticada real en producción que la vista, el panel
y la RPC del catálogo deniegan el acceso. Esta prueba pendiente de la etapa 4
no se sustituye por el rol del fixture. La fusión requiere autorización separada.
