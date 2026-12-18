# Instrucciones del proyecto

Al preparar exportaciones o entregas, sigue `CLAUDE.md`. La petición de «exportar» implica preparar un único ZIP cuya carpeta raíz lleva la versión de `app/version.json`, con una carpeta `app/` instalable en IIS y un `.bat` para probar esa misma aplicación en local. Comprueba el ZIP final después de extraerlo con `packaging/verify-package.ps1`.
