# Panel de operaciones Papigiras

## Trabajar en el panel

- **Centro de mando.** Selecciona una temporada para ver las salidas de los próximos diez días y las giras en curso. Pulsa un pendiente para abrir las giras afectadas. La preparación contempla bus, chofer, coordinador, nómina, seguro y programa. Las señales distinguen carga completa, pendiente y dato por verificar.
- **Giras.** Busca por colegio o curso, combina filtros de temporada, estado y carga, y abre la ficha. Desde sus seis indicadores puedes asignar transporte y equipo, abrir la nómina y gestionar documentos. La nómina separa alumnos y acompañantes, admite búsqueda y conserva las acciones administrativas de cada persona.
- **Directorios.** Buses, coordinadores, pasajeros, colegios, programas, actividades, proveedores, oficinas y comunas comparten búsqueda, orden y ficha con acciones propias. En una pantalla pequeña, la flecha vuelve al mismo listado. Pasajeros usa las temporadas que informan las giras. En Colegios están disponibles la consulta, la plantilla y el acceso a las giras. El servicio administrativo actual sólo ofrece lectura del catálogo de colegios.
- **Mapa.** Combina giras y coordinadores. Cada gira tiene su color. Puedes abrir la misma selección en una pestaña independiente. Las ubicaciones muestran foto o iniciales y antigüedad de la medición. El panel consulta el GPS cada cinco segundos con la pestaña visible. Una medición de hasta dos minutos, con envío habilitado, aparece como reciente. El filtro histórico se aplica a hitos fechados y geolocalizados. La API entrega la última posición de cada coordinador. La cartografía Esri necesita Internet.
- **Archivos.** Cada gira agrupa vouchers, documentos internos, documentos de la gira y álbumes por hito. La tarjeta muestra el conteo de vouchers. Las descargas usan los permisos de la sesión. **Informes** ofrece las consultas administrativas de actividad y temporada.
- **Actividad de terreno.** El centro de mando cuenta coordinadores asignados a giras en curso y aquellos con señal reciente. El ranking ordena los hitos por autor identificado. El indicador de fotos suma una vez por gira lo que devuelve el informe administrativo, cuya cobertura depende de que la gira tenga fotos y tripulación asociada.
- **Excel y PDF.** Desde el botón de descarga puedes exportar el resultado filtrado completo, incluidas las demás páginas. El Excel incluye hojas Datos y Resumen. El PDF incluye contexto, paginación y encabezados repetidos. En las carpetas se exporta el índice de la vista y cada archivo conserva su descarga individual.

## Compilar y comprobar

Para reproducir la compilación local se utilizó Node 16.20.2 con Angular 14. Ejecutar desde la raíz del panel.

```sh
npm ci --legacy-peer-deps
node tools/check-operations.cjs
node tools/check-exports.cjs
npm run build -- --configuration production
```

## Abrir la administración local con datos oficiales

Compila con Node 16 (`npm run build:administracion`). Ejecuta `npm run administracion` con Node 20 o posterior y abre [Giras](http://127.0.0.1:4324/tours). Inicia sesión con la cuenta administrativa de la agencia. El proceso escucha en la interfaz local del Mac y transmite cada petición a la API oficial con la autorización del usuario. Cierra sesión desde el menú lateral.

La consulta ofrece un enlace a la misma gira en administración. Ambas vistas muestran los coordinadores activos por nombre. El archivo filtrado de Giras incluye el equipo de todas las filas exportadas. La asignación de buses, los choferes, el equipo, el alojamiento y los documentos se vuelven a consultar después del guardado. La API de archivos admite varias entradas por categoría. Cada carga utiliza un nombre de archivo distinto dentro de la gira.

Las operaciones de carga masiva requieren desplegar previamente la API de planillas de WEB-010. Los guardados de preparación de la gira utilizan los servicios existentes. Para verificar estos flujos, compila `administracion` y `consulta` y ejecuta `node tools/check-trip-tasks.mjs` con Playwright y Chromium instalados. `PLAYWRIGHT_MODULE` y `CHROME_BIN` permiten indicar su ubicación. La prueba sustituye la API con registros ficticios que se conservan sólo durante la ejecución.

## Revisar los datos oficiales en el Mac

La vista de consulta usa el frontend completo y el inicio de sesión administrativo de Papigiras. Compilar desde esta rama con la versión de Node indicada arriba.

```sh
npm run build:consulta
```

Arrancar el visor con Node 20 o posterior y abrir [el centro de mando](http://127.0.0.1:4318/dashboard).

```sh
node tools/consulta-oficial.mjs
```

El servicio escucha en la interfaz local. La API oficial autentica al usuario. La credencial de sesión queda en memoria en ese proceso y el navegador recibe una cookie temporal. Cerrar sesión o detener el visor termina el acceso local. Las lecturas pasan por una lista explícita de consultas, incluido el informe anual que la API implementa mediante POST. La vista permite revisar y descargar información. La compilación normal de administración conserva la edición.

Para comprobar la protección sin consumir datos oficiales ejecutar `node tools/check-consulta.mjs` con Node 20 o posterior. Para preparar una publicación usar `npm run build`, que compila la configuración de producción. En el repositorio, el workflow de GitHub atiende incidencias. El manual de continuidad documenta el paso aparte de publicar el directorio compilado. Confirmar el proceso vigente con quien opera el panel antes de publicar.

## Demostración con datos ficticios

```sh
node node_modules/@angular/cli/bin/ng build --configuration preview --output-path dist/preview
node tools/preview.mjs
```

Abrir [la vista previa en el Mac](http://127.0.0.1:4317/vista-previa). Usa dos temporadas ficticias, admite navegación, consultas y descargas y rechaza escrituras. Su servidor escucha en el propio equipo. La configuración de producción usa los servicios administrativos configurados en el proyecto.

## Integración

La entrega es de frontend. El backend conserva el control de sesión, roles y acceso a datos. La etiqueta de agencia se configura mediante el metadato `papigiras-agency`. Para desplegar en un entorno de pruebas de la agencia, compilar con la configuración de ese entorno y verificar con una cuenta administrativa la asignación de personal, una carga y descarga de voucher y una ubicación emitida por un coordinador. La prueba de escritura requiere una gira reservada para ese fin.

## Validación de la temporada 2026

El perfil `production` usa la API oficial de PapiGiras. Las configuraciones `administracion` y `consulta` usan el servidor local de su mismo origen. En el visor local el puerto 4324 permite administrar con la cuenta oficial y el 4318 ofrece consulta. Para comprobar el GPS sin mostrar identidades, abre `/maps?estado=todas&resumen=1` con tu sesión de agencia.

El mapa abre toda la temporada y consulta cada cinco segundos las giras seleccionadas, en curso, con salida al día siguiente o con GPS reciente. La fecha de la última señal indica cuándo el teléfono comunicó una ubicación. El umbral de GPS reciente es de dos minutos. Una sesión iniciada en la app puede carecer de señal GPS. El resumen indica cuántas giras se han podido consultar.

Cuando falta el índice de archivos WEB-023, el panel lee las giras, el equipo y los archivos mediante los servicios oficiales existentes. Un guion identifica una cantidad que el servidor aún no ha confirmado. La galería y los hitos en el mapa requieren la lectura administrativa WEB-021. Las notificaciones instantáneas de fotos requieren WEB-016. El proyecto web se puede revisar e integrar por separado de estas ampliaciones del servidor.
