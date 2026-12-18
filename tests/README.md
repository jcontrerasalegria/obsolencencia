# Revisión de la aplicación

Ejecutar desde la raíz en Windows:

```powershell
.\runtime\node.exe tests\review.cjs
```

Requiere Chrome instalado en `C:/Program Files/Google/Chrome/Application/chrome.exe` y los puertos 3100 y 9333 libres. Usa el navegador sin ventana, mediante su protocolo de depuración.

Las pruebas crean una copia temporal de la base de datos. El usuario admin y las modificaciones de registros, importaciones y diseños se utilizan exclusivamente en esa copia. Los datos originales no se modifican. Las capturas se escriben en `tests/artifacts`.

Se comprueban acceso de lectura, escritura y administración; edición de celdas y persistencia; los 20 campos editables del detalle; cambios pendientes al navegar y paginar; confirmaciones; renombrar tablas, añadir bloques, ocultar filas y consultar sus totales; guardar y recargar; vista móvil de 390 píxeles sin desbordamiento de página; validación y concurrencia; respuestas a peticiones inválidas; carga de Excel sin duplicados y ausencia de errores JavaScript durante estos flujos.
