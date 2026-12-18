# Instrucciones de exportación de Obsolescencia

Cuando se pida «exportar», preparar **un único ZIP** que sirva para la prueba local y para la instalación en IIS. La carpeta `app/` del ZIP es la que el personal de destino copia y pega en IIS. El `.bat` y los datos de prueba local quedan fuera de esa carpeta.

## Estructura del ZIP

```text
Obsolescencia/
  app/                  carpeta que se copia a IIS
    server.js
    lib/
    public/
    runtime/node.exe
    web.config
  INICIAR-LOCAL.bat      arranca app/ desde la carpeta extraída
  LEEME-LOCAL.md
  LEEME-IIS.md
  local-data/            opcional: BBDD solo para prueba local
```

- `app/` debe contener todo lo necesario para que IIS arranque la aplicación sin instalar Node ni ejecutar `npm install`. Adaptar las rutas del servidor y del `web.config` a la estructura real del paquete.
- `INICIAR-LOCAL.bat` debe arrancar **esa misma** `app/`, usando `local-data/` para SQLite y abrir la URL local correspondiente. Si no se entrega BBDD local, la aplicación puede crear una nueva en esa carpeta.
- Si se pide incluir datos para uso local, guardar una copia consistente de SQLite en `local-data/`, nunca dentro de `app/`. No copiar a ciegas `app.db` mientras tenga cambios pendientes en `app.db-wal`. Explicar en `LEEME-LOCAL.md` qué datos se incluyen y de qué fecha son.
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
