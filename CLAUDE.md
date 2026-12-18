# Instrucciones de exportación de Obsolescencia

Cuando se pida «exportar», preparar **un único ZIP** que sirva para la prueba local y para la instalación en IIS. La carpeta `app/` del ZIP es la que el personal de destino copia y pega en IIS. El `.bat` y los datos de prueba local quedan fuera de esa carpeta. El nombre de la carpeta raíz del ZIP debe ser `Obsolescencia-VX.Y.Z`, con la misma versión visible en el título, la pantalla de acceso y la cabecera de la aplicación.

## Desde una copia nueva del repositorio

1. Leer la versión de `app/version.json`. Al publicar una versión nueva, actualizar ese archivo antes de exportar; es la fuente única para el nombre de la carpeta y la versión visible.
2. Ejecutar `powershell -NoProfile -ExecutionPolicy Bypass -File .\EXPORTAR.ps1`. El ZIP se crea en `entrega/`. El script usa `runtime/node.exe` si existe; si no está en el clon, descarga Node 24.15.0 de nodejs.org y verifica su SHA256 oficial.
3. Si existe `data/app.db` local, el ZIP lleva una copia consistente en `local-data/`. En un clon sin esa BBDD se genera una BBDD local nueva y vacía, con `admin/admin`; **los datos reales no se pueden reconstruir desde Git**. Nunca introducir la BBDD de trabajo en el repositorio.
4. Ejecutar `powershell -NoProfile -ExecutionPolicy Bypass -File .\packaging\verify-package.ps1 -Zip <ruta-del-ZIP>`. El verificador extrae el ZIP en una carpeta temporal, arranca su BAT, comprueba la subruta, recursos, acceso, API y versión, y simula la copia de `app/` junto a una BBDD existente. Si Chrome está instalado, también comprueba la interfaz renderizada.
   Si se modifica el exportador o sus dependencias, ejecutar también `powershell -NoProfile -ExecutionPolicy Bypass -File .\packaging\verify-fresh-clone.ps1` para comprobar el caso sin `runtime/` ni `data/`.
5. Si se ha modificado la aplicación y se dispone de la BBDD de trabajo y del runtime local, ejecutar además `.\runtime\node.exe tests\review.cjs`. Ese test usa una copia temporal de la BBDD existente. En un clon sin datos reales, el verificador del ZIP es la comprobación reproducible.
6. Revisar el contenido del ZIP y los LEEME antes de entregarlo. La prueba local no sustituye una comprobación final en el IIS real.

## Estructura del ZIP

```text
Obsolescencia-VX.Y.Z/
  app/                  carpeta que se copia a IIS
    server.js
    lib/
    public/
    runtime/node.exe
    web.config
  INICIAR-LOCAL.bat      arranca app/ desde la carpeta extraída
  LEEME-LOCAL.md
  LEEME-IIS.md
  local-data/app.db      BBDD solo para prueba local
```

- `app/` debe contener todo lo necesario para que IIS arranque la aplicación sin instalar Node ni ejecutar `npm install`. Adaptar las rutas del servidor y del `web.config` a la estructura real del paquete.
- `INICIAR-LOCAL.bat` debe arrancar **esa misma** `app/`, usando `local-data/` para SQLite y abrir la URL local correspondiente. Si no se entrega BBDD local, la aplicación puede crear una nueva en esa carpeta.
- Si existe una BBDD local de origen, guardar una copia consistente de SQLite en `local-data/`, nunca dentro de `app/`. No copiar a ciegas `app.db` mientras tenga cambios pendientes en `app.db-wal`. Explicar en `LEEME-LOCAL.md` si se incluyen datos existentes o una BBDD nueva vacía.
- **No incluir ninguna BBDD ni copias dentro de `app/`**: ni `app.db`, ni `app.db-wal`, ni `app.db-shm`, ni `backups/`. Así, copiar y pegar `app/` en IIS no sustituye los datos del servidor.
- El `web.config` de IIS debe apuntar `DB_DIR` a la ubicación persistente de la BBDD del servidor, preferiblemente fuera de la carpeta que se actualiza. Documentar la ruta y los permisos necesarios. No crear ni sembrar una BBDD nueva sobre una instalación existente.
- Configurar IIS para iniciar el servidor Node con `HttpPlatformHandler` y el puerto proporcionado por IIS. Documentar el alias, la URL, los permisos de escritura y cualquier requisito del servidor.
- Comprobar que la aplicación, la API, los recursos estáticos y las cookies funcionan bajo el alias IIS elegido; la implementación actual sirve rutas desde `/`, así que no asumir que ya funciona bajo una subruta.
- No copiar secretos ni ajustes específicos de otro proyecto en `web.config`.
- Tomar como referencia la entrega `C:\Users\javier.contreras\Downloads\VulnerabilidadesOT_IIS_1.0.7\vulnerabilidadesot` y el repositorio `https://github.com/jcontrerasalegria/GestionIncidencias`, adaptando su configuración a Obsolescencia.

## Comprobaciones obligatorias antes de entregar

1. Construir el ZIP desde una carpeta de preparación limpia. Listar su contenido y comprobar explícitamente que `app/` no contiene ninguna BBDD, copias ni datos locales.
2. Extraer **el ZIP final** en una carpeta nueva, separada del código fuente y de otras entregas. Probar desde esa carpeta extraída.
3. Ejecutar su `INICIAR-LOCAL.bat` y comprobar que la aplicación abre, sirve HTML, JS y CSS, permite iniciar sesión y realiza las operaciones principales de lectura. Comprobar carga de Excel y exportación CSV cuando formen parte de la entrega.
4. Probar `app/` bajo la subruta prevista para IIS y simular su copia sobre una instalación existente. Comprobar que la BBDD y sus copias permanecen intactas.
5. Si algo falla, corregirlo y repetir la extracción y la prueba con un ZIP nuevo. Entregar únicamente el paquete que haya pasado estas comprobaciones y comunicar qué se comprobó.
