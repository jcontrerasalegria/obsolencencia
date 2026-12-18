# Instalación en IIS

El ZIP contiene **una sola entrega**. Copia únicamente la carpeta `app/` al servidor, por ejemplo a `C:\inetpub\wwwroot\obsolescencia\app`. El BAT y `local-data/` sirven para pruebas locales y no se copian a IIS.

1. Instala `HttpPlatformHandler` en el servidor si aún no está instalado.
2. En IIS, crea una aplicación con alias `obsolescencia` y ruta física apuntando a la carpeta `app/`. Usa un Application Pool dedicado, sin código administrado y con un único proceso.
3. La BBDD del servidor se conserva fuera de `app/`, en `..\data\app.db` respecto a la carpeta instalada. Antes de actualizar una instalación existente, comprueba dónde está su BBDD y ajusta `DB_DIR` en `web.config` a esa ubicación persistente. La identidad del Application Pool necesita permiso de modificación sobre esa carpeta.
4. Copia la nueva `app/` sobre la anterior **sin sustituir la carpeta de datos**. Reinicia el Application Pool y abre `/obsolescencia` en el sitio IIS.

`web.config` arranca el Node portátil de `app/runtime/node.exe`, usa el puerto asignado por IIS y activa cookies `Secure`. Si el alias cambia, modifica `BASE_PATH` en `web.config` y el alias de IIS de forma concordante.
