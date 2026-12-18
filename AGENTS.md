# Instrucciones del proyecto

Usa `app/` como fuente de la aplicación. Para cambios y entregas, sigue `CLAUDE.md` y el flujo de `README.md`. Al preparar una versión nueva, actualiza `app/version.json`, genera un único ZIP con `EXPORTAR.ps1` y comprueba el ZIP final después de extraerlo con `packaging/verify-package.ps1`. La carpeta `app/` del ZIP se instala en IIS sin BBDD; el BAT y `local-data/` son solo para la prueba local.
