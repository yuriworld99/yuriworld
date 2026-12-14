# Fichas de Fanfiction · Piloto privado

Base 61473a3. Solo administradores. La lista inicial muestra historias propias.
En Filtros y orden, elegir Moderación para incluir las historias que las políticas
permiten revisar. Solo se editan o eliminan borradores propios. La eliminación
incluye sus capítulos en borrador por la FK existente y la imagen de la fila.
Los capítulos se leen al abrirlos y se comprueba la versión de la historia.
La declaración de obra derivada y Yuri/GL es del autor. No se coteja con un catálogo.

## Instalación y recuperación

No instalar automáticamente al abrir el PR. Coordinar el cambio de frontend
con la base. El editor anterior no proporciona metadatos para publicar.
Verificar la versión 20261213234418, el esquema y las políticas. Conservar
una copia privada previa. Ejecutar solo 20261214073500_fanfic_fichas.sql
como una migración nueva mediante una única transacción y registrar su versión
efectiva. El bloque DO revierte ante cualquier error. No hay DML en la instalación.
No reutilizar las cinco migraciones históricas. Validar con sesiones autorizadas
antes del despliegue. No dar acceso público.

Las dos columnas nuevas admiten NULL. Los borradores antiguos pueden completarse
en el editor. El trigger impide pasar a revisión o publicar una ficha incompleta
desde la API anterior. Si hubiese pendientes antiguos sin ficha, detener la
instalación y revisar antes de continuar. La RPC conserva el orden de bloqueo
escritor-historia y la versión de fanfic_operar. No otorga DML directo.
El cliente decodifica las imágenes y recorta una copia WebP simple (480 × 720,
180 kB máximo antes de Base64). SQL comprueba cabecera, dimensiones y longitudes,
no realiza una decodificación completa. No hay URL pública ni objetos pendientes.
La lista carga portadas en línea. Evaluar paginación antes de abrir a más usuarios.

Si hay error tras confirmar, cerrar la edición, volver al frontend anterior y
deshabilitar el trigger fanfic_salida en una transacción de mantenimiento
autorizada antes de volver al flujo anterior. Revocar EXECUTE de fanfic_ficha
a authenticated durante la reversión. Conservar columnas y datos. No borrar
el historial remoto. El cliente anterior no muestra las fichas nuevas.

## Pruebas reproducibles

Usar una copia descartable local de la etapa 1, con el esquema de prueba
de fanfic_fixture.sql ya actualizado, tres perfiles ficticios y tablas de
Fanfiction vacías. Nunca usar una copia de usuarios reales. Base etapa2, socket
privado local. Aplicar solo la nueva migración en la copia. Las pruebas históricas
que crean historias sin ficha corresponden al esquema anterior.

Desde la raíz, con Node, pg, Playwright, Chromium en /usr/bin/chromium,
PostgREST 13 y una copia local de supabase-js 2 en SDK_FILE, definir PGHOST
(ruta al socket), PGUSER y SDK_FILE. En una misma sesión de shell ejecutar

```sh
export PGDATABASE=etapa2
export PGRST_DB_URI="postgresql://$PGUSER@/$PGDATABASE?host=$PGHOST"
export PGRST_DB_ANON_ROLE=anon PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3456
export PGRST_JWT_SECRET=$(openssl rand -hex 32)
postgrest &
rest_pid=$!
mkdir -p /tmp/fanfic-vistas
CAPTURAS=/tmp/fanfic-vistas node supabase/tests/fichas.cjs
node supabase/tests/fichas-db.cjs
SOLO_CAPITULOS=1 node supabase/tests/fichas.cjs
kill "$rest_pid"
```

Esperar que PostgREST cargue el esquema antes de abrir Chromium. SOLO_SESION=1
permite aislar el error de red y JWT vencido. El segundo flujo de Chromium
requiere la historia publicada por el primero. Descartar la base aislada al terminar.
El navegador usa JWT ficticios y el endpoint de usuario local de prueba. La API
de Fanfiction usa PostgREST y PostgreSQL, sin sustituir las respuestas SQL.
El resto del sitio no dispone de datos reales en esta fixture.

## Capturas de Chromium

La carpeta [capturas](tests/capturas) incluye lista, formulario y vista previa
para 1280, 360, 390 y 430 píxeles en claro y oscuro. Datos e imágenes de prueba.
