# Fanfiction · Editor privado de capítulos

Base 4596eb6. La ruta sigue siendo fanfiction.html. Solo administradores.
La ficha, el orden de publicación, el requisito de revisión inicial y las sanciones
siguen usando las RPC de las etapas anteriores. No hay lector público.

## Escritura

Desde la tarjeta elegí Agregar capítulo o abrí uno y elegí Editar capítulo.
Para renombrar, editá su título. El tipo, volumen, parte y notas están en el
desplegable. Volumen y parte son etiquetas libres. El orden global de lectura
es el orden de los capítulos. Los publicados no se desplazan ni se eliminan.
Una duplicación agrega un borrador al final. Usá Anterior y Siguiente en la
tarjeta. Pulsá una imagen para editar la descripción, reemplazarla o quitarla.

Ctrl o Cmd con B, I y U aplica formato. Z deshace y Shift+Z rehace.
F busca texto literal, K edita un enlace HTTP(S) y S guarda y vuelve a la lista.
El cálculo de lectura usa 220 palabras por minuto. La comparación muestra ambas
versiones en paralelo o apiladas en móvil. Una restauración crea otra instantánea.
Para importar, revisá la vista previa y confirmá el reemplazo. El pegado es texto plano.

## Datos, seguridad y límites

- Quill 2.0.3 se sirve localmente desde js/vendor/quill con su licencia BSD.
  Procede del paquete npm quill@2.0.3, archivos dist/quill.js, dist/quill.core.css,
  dist/quill.js.LICENSE.txt y LICENSE. Sin servicio de edición externo.
- El contenido simple continúa en contenido, usado para publicación y compatibilidad.
  documento es un JSONB de operaciones Delta y metadatos, sin HTML. El servidor
  limita tipos, marcas, enlaces y formatos. La interfaz filtra de nuevo al leer.
  Una modificación del texto desde el cliente antiguo invalida el formato anterior.
  El historial solo registra cambios mediante la nueva RPC.
- Máximo 250000 caracteres de texto, 12000 operaciones, 1,2 MB de JSONB
  serializado, 3000 caracteres por nota y 100 por etiqueta de volumen o parte.
  Máximo cuatro imágenes por capítulo, 5 MiB de entrada, 24 MP, WebP de hasta
  1280 px por lado y 150000 bytes por imagen. El navegador decodifica y recodifica,
  el servidor valida estructura y dimensiones sin decodificar los píxeles.
  No se crean objetos públicos. Las imágenes se eliminan con la fila, salvo
  copias en versiones o duplicados. La codificación Base64 añade cerca del 33 %.
- TXT UTF-8 o DOCX estándar, entrada de hasta 5 MiB. El importador nativo limita
  el ZIP a 1500 entradas y el XML principal descomprimido a 3 MB. Verifica CRC,
  rechaza macros detectadas, DTD, entidades y objetos incrustados. Solo extrae
  párrafos y marcas básicas. No importa estilos complejos, enlaces ni imágenes de Word.
- La lista incluye metadatos. Los capítulos y las versiones se leen bajo demanda.
  Se guarda tras 6 segundos de inactividad con título y confirmación Yuri/GL.
  La versión agregada de la historia evita sobrescrituras incluso entre capítulos
  diferentes. Ante conflicto, copiar los cambios y recargar. No hay fusión automática.
- Cada escritor tiene una clave aleatoria obtenida mediante fanfic_clave. La copia
  local usa AES-GCM y un identificador por usuario, historia, capítulo y sesión
  de edición. Se intenta guardar tras 350 ms y al ocultar la pestaña. Reabrí el
  mismo capítulo o Agregar capítulo para recuperar. Se requiere la cuenta original
  con conexión al abrir. Una copia caduca al revisarla después de 7 días. El cierre
  abrupto antes del cifrado, la falta de clave o cuota local y la limpieza de datos
  del navegador pueden impedir la recuperación. No protege una sesión comprometida.
- Hasta ocho versiones por capítulo. Se conserva el estado anterior como máximo
  una vez cada cinco minutos en ediciones ordinarias. Los guardados idénticos
  no crean filas y restaurar fuerza una copia. El límite teórico por capítulo con
  ocho versiones ronda 19,8 MB antes de compresión e índices (1,2 MB de JSON
  más hasta 1 MB de texto UTF-8 por estado). Para 100 capítulos de 20000 bytes
  de texto ASCII sin imágenes, nueve estados representan unos 36 MB más metadatos.
  Las imágenes y los capítulos extensos pueden consumir rápidamente la cuota.
  Supervisar base, transferencia y escrituras antes de ampliar el piloto.

## Instalación y reversión

No ejecutar en el proyecto remoto sin autorización. Verificar la versión previa
20261214074639 de fanfic_fichas y conservar una copia privada. Aplicar únicamente
20261214090000_fanfic_capitulos.sql en una transacción. El bloque DO no captura
errores y limita la espera por bloqueo a 4 segundos. No migra ni borra filas.
La versión asignada por Supabase puede diferir del nombre local. Validar su hash,
las nuevas RPC, RLS, acceso por propietario y ausencia de DML directo antes de
desplegar el frontend. Los perfiles reales no se usan en las pruebas locales.

Si falla la instalación, revertir la transacción. Si ya se confirmó, detener la
edición y volver al frontend anterior. Conservar el esquema aditivo si hay datos.
El archivo rollback/fanfic_capitulos.sql solo revierte estructuras nuevas vacías,
bajo bloqueo, sin CASCADE. Se detiene ante claves, versiones o documentos.
Con datos, respaldar primero y acordar por separado una recuperación que conserve
las imágenes, el formato, el historial y las claves. No editar el historial remoto.

## Reproducción local

Usar una copia descartable de la base ficticia de etapa 2 con tres perfiles de
fanfic_fixture.sql, sin registros de Fanfiction. Nunca apuntar a producción.
Requisitos: PostgreSQL local, pg, Node, Chromium en /usr/bin/chromium, Playwright,
Python 3 y PostgREST 13. Definir PGHOST como ruta de socket local, PGUSER y
SDK_FILE como ruta a una copia local de supabase-js 2. Desde la raíz ejecutar

```sh
export PGDATABASE=etapa3
psql -1 -v ON_ERROR_STOP=1 -f supabase/migrations/20261214090000_fanfic_capitulos.sql
export PGRST_DB_URI="postgresql://$PGUSER@/etapa3?host=$PGHOST"
export PGRST_DB_ANON_ROLE=anon PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3456
export PGRST_JWT_SECRET=$(openssl rand -hex 32)
export CAPTURAS=$(mktemp -d)
python3 supabase/tests/docx-prueba.py "$CAPTURAS"
export DOCX="$CAPTURAS/test.docx"
postgrest &
pid=$!
```

Esperar la carga del esquema. Ejecutar cada grupo sobre una copia local vacía
con la nueva estructura ya instalada. Descartar la copia de datos entre grupos.

1. Seguridad y dos conexiones: node supabase/tests/capitulos-db.cjs
2. Interfaz: node supabase/tests/capitulos-db.cjs --preparar y luego
   node supabase/tests/capitulos-ui.cjs. También admite los casos individuales
   crear, imagen, importar, vistas, red y orden en esa secuencia.
3. Formato: preparar como en el grupo 2 y ejecutar
   node supabase/tests/capitulos-ui.cjs marcas, luego
   node supabase/tests/capitulos-limites.cjs y node supabase/tests/capitulos-ui.cjs movil.
4. Regresiones: node supabase/tests/fichas.cjs y luego
   SOLO_CAPITULOS=1 node supabase/tests/fichas.cjs.

Finalizar con kill "$pid" y descartar la base local. El adaptador usa JWT
efímeros y simula la pérdida de conexión y el vencimiento de sesión. Las RPC
se ejecutan en PostgREST y PostgreSQL locales. Las [24 capturas](tests/capturas-capitulos)
cubren editor con barra, vista previa y comparación del historial en ambos temas.
