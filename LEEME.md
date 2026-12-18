# Obsolescencia · Cuadro de mando

## Generar la entrega

La versión de la app se define en `app/version.json`. Para crear un único ZIP con carpeta `Obsolescencia-VX.Y.Z`, `app/` instalable en IIS sin BBDD y un BAT de prueba local, ejecuta `powershell -NoProfile -ExecutionPolicy Bypass -File .\EXPORTAR.ps1`. Después comprueba el ZIP con `powershell -NoProfile -ExecutionPolicy Bypass -File .\packaging\verify-package.ps1 -Zip <ruta-del-ZIP>`.

En un clon nuevo, el exportador descarga y verifica Node si hace falta. Si no hay `data/app.db`, genera una BBDD de prueba vacía; los datos reales no forman parte del repositorio. Las reglas completas están en `CLAUDE.md`.

Aplicación local para gestionar la obsolescencia de servidores a partir de `cuadro_mando_sinUsuario.xlsm`.
No hay que instalar nada: incluye su propio Node portátil (`runtime\node.exe`) y guarda los datos en SQLite (`data\app.db`).

## Arrancar

1. Doble clic en **`INICIAR-LOCAL.bat`**. Se abrirá `http://localhost:3000`.
2. Entra con **admin / admin**. Cámbiala desde el icono de la llave cuando quieras.
3. Si la base de datos está vacía, al arrancar se carga automáticamente `cuadro_mando_sinUsuario.xlsm` (debe estar en esta carpeta). Las cargas posteriores se hacen con **Cargar Excel**.

Para detener la aplicación, cierra la ventana negra.

## Pestañas

| Pestaña | Qué hace |
|---|---|
| **Obsolescencia** | Listado con búsqueda, filtros, columnas configurables y CSV. El lápiz permite editar una celda; al pulsar una fila se abre la ficha y su historial. Solo son editables las cabeceras del Excel que empiezan por minúscula, excepto c_imagen (hostname). |
| **Cuadro de mando** | Indicadores, tabla Situación x S.O, gráficos y evolución histórica. Se puede personalizar por bloques, elegir campos y filtros, y renombrar filas y columnas sobre la tabla. Las cifras de servidores enlazan a su listado. |
| **Configuración** | Los perfiles con escritura gestionan combos eligiendo columnas del Excel. El administrador también gestiona usuarios, historial de cargas y copias. |

## Perfiles

- **Administrador**: todo, incluida la gestión de usuarios y combos.
- **Lectura y escritura**: carga el Excel, edita los campos permitidos de los servidores y personaliza el cuadro.
- **Combos**: desde Configuración, Administrador y Lectura y escritura pueden elegir un campo de texto de `obs_resumen`, crear su lista con los valores existentes, añadir opciones, renombrarlas o quitar el combo. Todas las opciones se muestran siempre en orden alfabético. Al quitarlo, se conservan los valores de los servidores.
- **Solo lectura**: consulta el listado y el cuadro de mando.

## Cómo funciona la carga del Excel

- Se lee la hoja **obs_resumen** (tabla `tb_resumen`). La clave primaria es **`c_imagen`** (hostname).
- **Incremental**:
  - Si el hostname es nuevo, se da de alta.
  - Si ya existe, se actualizan solo los campos que han cambiado en el Excel desde la carga anterior. Así, lo que se haya editado en la aplicación no se pisa al volver a cargar el mismo Excel.
  - Las celdas vacías del Excel no borran datos. Los servidores que no vienen en el Excel no se eliminan: en su ficha aparecen como «No presente en última carga».
- También se importa la serie histórica mensual de **obs_análisis** (columnas `date`, `2000`… `Total AD`) para el gráfico de evolución.
- Los valores nuevos de Situación, Responsable, Sección e Iniciativa que lleguen en el Excel se añaden automáticamente a los combos.

## Campos editables desde la aplicación

Las columnas de obs_resumen cuya cabecera empieza por minúscula se pueden editar desde el listado o la ficha del servidor. c_imagen (hostname) identifica el registro y es fijo.

## Matriz Situación x S.O

- Filas: los S.O del combo **«S.O en cuadro de mando»** (Administración → Combos). El resto se agrupa en **OTHERS**.
- Columnas: la Situación de los servidores **OPERATING**, en el orden del combo «Situación» («—» = sin situación). A la derecha, el total de OPERATING, los servidores BUILD y SUNSET (por `c_status`) y el total.

## Ficheros

```
INICIAR-LOCAL.bat      lanzador
runtime\node.exe       Node 24 portátil
app\server.js          servidor y API
app\lib\               lector de Excel, base de datos, importador
app\public\            interfaz (HTML/CSS/JS, sin dependencias)
data\app.db            base de datos (haz copia de esta carpeta para tener un backup)
```

## Cuadro de mando editable

- Por defecto muestra indicadores (total, Operating, Build, Sunset, % con situación, sin situación), la tabla **Situación x S.O**, barras, reparto por estado y evolución histórica.
- Los perfiles **Administrador** y **Lectura y escritura** tienen el botón **Personalizar cuadro**. **Añadir bloque** permite elegir el formato; al pulsar un bloque se abre su editor de campos, tamaño y filtros. Se pueden mover o eliminar bloques.
- En modo personalización se pueden renombrar las filas y columnas pulsando sus nombres sobre la tabla. Enter aplica y Esc cancela. Los nombres visibles no cambian los datos originales.
- **Guardar cuadro** conserva el diseño para todos; **Cancelar** descarta los cambios y **Restablecer** recupera el diseño inicial. La aplicación avisa al abandonar cambios pendientes.
- **Actualizar datos** vuelve a consultar los registros y muestra la fecha de la última carga y los servidores visibles tras aplicar filtros.
- **Elegir filtros** permite seleccionar hasta ocho campos y guarda esa elección solo para tu usuario. **Cómo usarlo** abre una guía dentro de la aplicación.
- **Añadir bloque** incluye ejemplos preparados: Operating pendientes de clasificar, Situación por sistema operativo y Evolución. Se pueden adaptar en el editor antes de guardar.
- Al ocultar filas, los totales y el detalle excluyen esas filas. Los totales incluyen las columnas ocultas.
- Cualquier cifra o barra se puede pulsar para ver sus servidores en el listado.

## Copias de seguridad (Administración → Copias de seguridad)

- Copia automática diaria a la hora configurada (por defecto 02:00) y retención configurable.
- Copia automática antes de cada carga de Excel y antes de cada restauración.
- Crear copia manual, descargar, restaurar y eliminar. Las copias se guardan en `data\backups`.
