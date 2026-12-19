# Etapa 8 · Biblioteca privada · Fase B

Solo entorno aislado. No hay instalación remota ni cambios en la aplicación.
Desde la raíz con PostgreSQL 16/17 en PATH, Node 22/24 y pg, usar las dependencias y SDK_FILE del workflow fanfic-biblioteca.yml.

    bash supabase/tests/social-local.sh --biblioteca
    bash supabase/tests/social-local.sh

La segunda orden requiere Chromium y PostgREST. Ambas crean clústeres distintos sin TCP PostgreSQL, con claves y usuarios ficticios. La primera ejecuta además la regresión de social-acumulativo sobre la etapa 8. La segunda mantiene las pruebas históricas. El simulador de push solo registra tipos localmente.

## Contrato

Una migración nueva 20261218100000_fanfic_biblioteca.sql. Requiere las once anteriores, roles anon/authenticated, auth.uid(), profiles, es_administrador(), bloqueos, fanfic_social_bloqueo, fanfic_normalizar, fanfic_historias, fanfic_capitulos y su índice único ff7_cap_historia, fanfic_seguimientos_historias. Sin cambios en sus definiciones. Las referencias agregan disparadores internos de integridad en tablas referenciadas. Al eliminar el perfil, historia o capítulo se eliminan las relaciones correspondientes en cascada.

Las cinco tablas tienen RLS sin políticas permisivas. Sin privilegios directos para PUBLIC, anon ni authenticated. El propietario de las RPC debe ser de confianza. Las cuentas privilegiadas de infraestructura quedan fuera del aislamiento de clientes. Solo authenticated puede invocar las cuatro RPC SECURITY DEFINER con ruta vacía. Las cuatro exigen identidad administrativa y derivan el propietario de auth.uid(). Los dos auxiliares ff8_reservar y fanfic_biblioteca_disponible son internos. No se acepta un usuario objetivo.

- fanfic_biblioteca_consultar devuelve versión, preferencias, generaciones e items. Vistas biblioteca, favoritas, tarde, seguidas, pendientes, continuar, ficha, capitulos, historial y colecciones. Páginas desde 0 de 20 elementos. Enviar p_version desde la segunda página para detectar cambios propios. Orden fecha, titulo, lectura, actualizacion o manual con desempate estable. La instantánea de publicaciones externas puede variar entre páginas. Las consultas agregan por conjuntos, sin petición por obra. El porcentaje pondera todos los capítulos visibles por igual. Solo la marca manual completa un capítulo. Pendientes incluye capítulos visibles sin completar de obras guardadas o seguidas. La última publicación permite indicar actualizaciones.
- fanfic_biblioteca_gestionar aplica guardar, retirar o preferencias. Guardar crea la entrada si falta, conserva campos omitidos y separa estado personal y editorial. Retirar por UUID elimina pertenencias, conserva seguimiento, historial y progreso. Sin escritura en sistemas sociales.
- fanfic_progreso_gestionar acepta visitar, manual, guardar, importar, borrar_historial, borrar_progreso, vaciar_historial y vaciar_progreso. Borrar requiere historia y admite capítulo opcional, vaciar exige ambos identificadores nulos. Se permite borrar datos propios por UUID aunque el contenido haya desaparecido de las listas. Cada marca sincronizada requiere posición entera de 0 a 10000 y revisión exacta de capitulos. Conservar la cadena timestamptz completa, sin redondear microsegundos en JavaScript. Si editado es true, revisar antes de restaurar. Importar requiere consentimiento del cliente y nunca pisa progreso existente. Visitar registra una sola última visita por capítulo. Desactivar no borra registros previos. Ambas preferencias inicialmente desactivadas. Con sincronización activa e historial apagado, marca conserva la secuencia lógica del último guardado sin almacenar fecha de visita. Si ambas están desactivadas se mantiene exclusivamente el lector local. Ordenar la importación de antiguo a reciente.
- fanfic_coleccion_gestionar permite crear, editar, eliminar, intercambiar dos colecciones, agregar, quitar y ordenar dos historias guardadas. Máximos de 50 colecciones por usuario, 500 historias por colección, 60 y 300 caracteres de nombre y descripción. Privacidad invariable. Tratar todo texto como texto plano en fase C.

Todas las mutaciones requieren la versión global del lector. Devuelven la siguiente versión o un objeto con id y version en colecciones. La actualización condicional de preferencias serializa las peticiones de una misma identidad. Una repetición con la versión consumida se rechaza sin duplicar efectos. No hay repetición transparente de respuestas. Un cambio independiente del mismo usuario también puede provocar conflicto. Releer y reconciliar, nunca sustituir automáticamente la versión de una cola antigua. Al borrar, descartar operaciones locales anteriores a la generación correspondiente. El servidor no puede distinguir una importación voluntaria de un cliente que reetiquete datos antiguos como nuevos. Limitar los futuros envíos a cambios efectivos y agrupar guardados. Sin polling, Realtime, Cron, push ni servicios adicionales.

## Pruebas y recuperación

Cobertura funcional agrupada para B01–B42, sin atribuir a cada caso original un resultado individual ausente. biblioteca.cjs prueba roles, separación entre administradores, permisos de tablas y auxiliares, estados, favoritos, lectura diferida, seguimiento independiente, historial, preferencias, importación, edición de capítulo, versiones y limpieza, claves compuestas, acceso retirado, fechas futuras, moderación y bloqueos en ambos sentidos. Comprueba intercambio y eliminación concurrentes, dos guardados y borrado durante guardado mediante pg_blocking_pids. Comprueba paginación completa, filtros, orden manual, límite de colecciones y carga. El plan completo parametrizado con valores de la vista inicial y tres planes de acceso se imprimen en consola. Los tiempos son locales con caché caliente, sin red externa. No equivalen al plan genérico de producción.

El instalador debe envolver todo el archivo en una única transacción. SET LOCAL de 3 s y 30 s. En el clúster descartable se induce división por cero a mitad y al final, se compara una firma de definiciones y se comprueba rechazo de duplicados. Después de confirmar, únicamente sin datos nuevos, se retiran las seis funciones y cinco tablas mediante RESTRICT, se compara la firma y se reinstala. No ejecutar ese retiro en producción. Ante fallo futuro comprobar historial y objetos antes de actuar. Con datos nuevos se requiere respaldo cifrado verificable, restauración aislada y autorización independiente antes de cualquier reversión.

Pendientes de otras fases: interfaz, consentimiento real, persistencia entre dispositivos, navegación, temas, accesibilidad, pruebas de usuario común real, carga real, migración remota, respaldo actualizado y despliegue. Persisten las limitaciones de etapa 7 sobre respaldo parcial sin pg_dump completo, atomicidad conjunta del historial de Management API no demostrada ante fallos y escrituras sociales positivas verificadas solo en laboratorio. Las pruebas de sistemas generales usan contratos parciales locales.

## Incidencia prioritaria independiente · biblioteca general

La inspección de fase A informó TRUNCATE efectivo para anon y authenticated sobre public.biblioteca. RLS no controla TRUNCATE. El privilegio SQL no prueba que exista una ruta HTTP explotable. No se ha intentado ejecutarlo. Revisar herencias, PUBLIC, privilegios por defecto, funciones privilegiadas, API expuesta y dependencias. Bajo autorización separada revocar únicamente TRUNCATE en esa tabla a los roles concedentes necesarios. Verificar has_table_privilege antes y después y probar lectura, alta, cambio de estado, retiro propio y denegación de operaciones ajenas en una copia aislada. Revisar por separado la lectura general abierta. Ninguna corrección incluida aquí.

## Fase C · Interfaz privada y pruebas aisladas

La interfaz vive en fanfiction.html#biblioteca. La ficha usa un panel bajo demanda. No se consulta la biblioteca al abrir Descubrir. El lector consulta una marca al entrar en un capítulo autorizado para conocer las preferencias de la cuenta. Solo envía visitas si hay consentimiento. El progreso local de etapa 6 conserva su temporización. Con sincronización habilitada, los envíos automáticos se agrupan a intervalos de 60 s tras el primero, con excepciones para decisiones manuales y salida del capítulo. Cerrar el navegador no garantiza completar una petición.

La versión sigue siendo global por lector. Los formularios vuelven a consultar ante conflicto y requieren una nueva decisión. El lector compara revisión, posición y marca de completado con la instantánea anterior. Si solo cambiaron otros datos ofrece enviar el pendiente. Si cambió el mismo capítulo permite elegir qué marca conservar. Nunca selecciona el máximo. Un cambio de generación de progreso posterior al guardado invalida conservadoramente la cola, incluso si se limpió otro capítulo. El historial no tiene cola de reenvío. La marca de progreso pendiente se guarda por usuario, historia y capítulo en localStorage. El bloqueo del almacenamiento local impide garantizar persistencia tras recargar. Los cambios de formularios no se reenvían automáticamente. Cada importación local requiere consentimiento y comprobación remota de pertenencia y revisión.

Con las dependencias de fanfic-biblioteca.yml, desde la raíz y en serie (PostgREST usa el puerto local 3456):

    bash supabase/tests/social-local.sh --ui8
    bash supabase/tests/social-local.sh
    bash supabase/tests/social-local.sh --biblioteca

La primera orden prueba Chromium con dos contextos independientes del mismo lector y un tercero sin autorización, SDK local, JWT efímeros, PostgREST de bucle local y PostgreSQL descartable. Se esperan rechazos P0001 de versiones obsoletas. Los errores de red se inducen en Playwright. Las capturas de 360, 390, 430 y 1280 px en ambos temas se guardan en capturas-biblioteca y como artefacto durante siete días. Los ensayos históricos de lector y social usan una respuesta sin sincronización para la consulta nueva. La integración de las cuatro RPC se comprueba por separado contra el esquema acumulativo. No certifica sesiones reales, instalación remota, condiciones de red móvil reales ni accesibilidad integral.

## D.1 · Matriz de validación independiente

Numeración adoptada en D.1 sobre la reconstrucción de D. No se ha establecido equivalencia con la numeración histórica de A.
PG corresponde a biblioteca.cjs, UI a biblioteca-ui.cjs, AC a social-acumulativo.cjs y LAB a ensayos locales independientes. Identidades y datos ficticios.

|Caso|Cobertura|Evidencia|
|---|---|---|
|B01|Administradores autorizados|PG, UI|
|B02|Anon rechazado|PG|
|B03|Usuario común rechazado|PG, UI|
|B04|Dos administradores aislados|PG, UI|
|B05|RLS en cinco tablas|PG|
|B06|Sin permisos de tabla incluido TRUNCATE|PG, LAB|
|B07|Auxiliares privados|PG|
|B08|Guardar desde ficha|UI|
|B09|Retirar y quitar pertenencias|PG, UI|
|B10|Duplicados|PG|
|B11|Favorita|UI|
|B12|Leer más tarde|UI|
|B13|Cinco estados|UI|
|B14|Retirar conserva seguimiento|PG|
|B15|Título normalizado|PG, UI|
|B16|Género y etiqueta|PG|
|B17|Combinaciones de filtros y orden|PG combinaciones|
|B18|20 por página y desempate|PG, UI|
|B19|Crear colección|UI|
|B20|Editar colección|UI|
|B21|Eliminar colección|PG, UI|
|B22|Agregar y quitar obra|UI|
|B23|Orden de colecciones|PG, UI|
|B24|Orden dentro de una colección|PG, UI|
|B25|50 colecciones, 500 obras y concurrencia|PG carga y limite|
|B26|Restaurar posición|UI|
|B27|Decisión manual|PG, UI|
|B28|Importación voluntaria|PG, UI|
|B29|Sincronización desactivada|PG, UI|
|B30|Historial desactivado|PG|
|B31|Visita voluntaria|UI|
|B32|Borrar visita|UI|
|B33|Vaciar historial|PG, UI|
|B34|Borrar progreso independientemente|PG|
|B35|Conflictos simultáneos|PG, UI|
|B36|Conflictos independientes|UI|
|B37|Limpieza concurrente|PG, UI|
|B38|Pérdida de red y recarga|UI|
|B39|Cuota y almacenamiento bloqueado|UI|
|B40|Cambio de cuenta, cierre y privacidad|UI|
|B41|Visibilidad, bloqueos y moderación|PG, UI, LAB|
|B42|Instalación y recuperación descartables|AC, PG, LAB|

B17 cubre seis vistas por cuatro órdenes, más la colección por cinco órdenes. Se cruzan con seis opciones de estado y la presencia o ausencia de búsqueda, género y etiqueta. Se comprueba la secuencia completa de UUID con datos deterministas. El dominio de texto libre se representa mediante valores de prueba.

B25 hace competir dos conexiones por el puesto 500. Tras rechazar la versión desactualizada intenta agregar la obra 501 con versión vigente. Comprueba rollback de la versión y repetición de una pertenencia existente.

Para prolongar la prueba de Chromium ejecutar FF8_CICLOS=200 bash supabase/tests/social-local.sh --ui8. El heap se mide tras recolección de basura. Los umbrales son de regresión local y no garantizan estabilidad indefinida. La CI registra SHA-256 para cada PNG y conserva las capturas siete días.

B42 cubre en PostgreSQL descartable los fallos durante DDL, recuperación sin datos nuevos y reinstalación. El laboratorio adicional con CLI 3.6.0 ejercitó DDL, permisos, registro, confirmación diferida y límites de tiempo, sin acreditar la atomicidad de Management API. La instalación real, el acceso real, la recuperación del proveedor y el tráfico real quedan fuera de esta matriz.

## F.3 · Favorita al salir del lector después de un conflicto

Reproducir con `bash supabase/tests/social-local.sh --ui8` en el laboratorio anterior.
Dos pestañas de una cuenta ficticia marcan el mismo capítulo. Una conserva el
cambio y la otra elige «Usar cuenta». Un evento de desplazamiento tardío deja
otra marca pendiente al salir. La versión es global por lector.

En la traza previa al parche, ambas enviaron la versión 21. A obtuvo 22 y B
recibió P0001 y consultó 22. Al navegar, B guardó la posición con versión 22
y leyó el panel en paralelo. El guardado devolvió 23, pero el panel mostró 22.
Favorita fue rechazada correctamente. La espera de red del navegador anterior
a la navegación no cubría escrituras iniciadas durante la salida.

El panel espera las operaciones de progreso en vuelo de la misma instancia
antes de solicitar su instantánea. No se actualiza una versión a ciegas ni se
repite el cambio. Si interviene otra sesión se conserva la revisión explícita.
Una petición pendiente puede demorar la carga hasta que responda o falle.

La prueba fuerza el desplazamiento de ida y vuelta, retiene el envío antes de
PostgREST y verifica el estado de carga. Tras liberarlo exige una versión más,
una sola acción de favorita sobre esa versión, confirmación visible y el valor
final en PostgreSQL. La estrella comienza activa. La prueba verifica su
desactivación. Las pruebas posteriores conservan los escenarios de conflicto,
desconexión y cierre de sesión. El escenario con la barrera falla en el código
anterior. No se amplió el tiempo de espera.
