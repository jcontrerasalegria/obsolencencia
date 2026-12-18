# Instrucciones de exportación de Obsolescencia

Estas reglas se aplican cuando se pida «exportar», preparar una entrega o generar un ZIP. Hay **dos paquetes distintos**: uno para uso local y otro para instalar en IIS. Si se pide simplemente «exportar», preparar ambos; si se especifica uno, preparar ese.

## Estructura común

- `app/` contiene la aplicación que se ejecuta tanto en local como en IIS.
- `runtime/node.exe` es el Node portátil de Windows incluido en las entregas; no se presupone que Node esté instalado en el equipo de destino.
- `INICIAR-LOCAL.bat` arranca el paquete descomprimido para probarlo en el navegador. Debe acompañar también al paquete IIS como herramienta de comprobación local.
- Incluir las instrucciones de instalación y arranque correspondientes a cada paquete. No incluir archivos de desarrollo, capturas, entregas antiguas ni datos privados por accidente.
- Tomar como referencia de despliegue IIS la entrega `C:\Users\javier.contreras\Downloads\VulnerabilidadesOT_IIS_1.0.7\vulnerabilidadesot` y el repositorio `https://github.com/jcontrerasalegria/GestionIncidencias`. Adaptar su configuración a esta aplicación; no copiar sus rutas, alias, secretos ni base de datos.

## Paquete local

- Preparar un ZIP que se pueda extraer y ejecutar con `INICIAR-LOCAL.bat` sin instalar Node.
- **Puede incluir una base de datos** cuando se solicite una entrega local con datos. Si se incluye, crear una copia consistente de SQLite; no copiar a ciegas `app.db` mientras tenga cambios pendientes en `app.db-wal`. Indicar claramente en el LEEME si la entrega incluye datos y de qué fecha son.
- Mantener `data/` junto a la aplicación local para que sus cambios queden en esa copia. No reutilizar esta variante como paquete de actualización de IIS.

## Paquete IIS

- Preparar un ZIP de actualización **sin base de datos ni copias**: no incluir `data/app.db`, `app.db-wal`, `app.db-shm`, `data/backups/` ni otros ficheros de `data/`. El personal de destino actualiza copiando y pegando el contenido de la carpeta; el paquete nunca debe poder sustituir su base de datos.
- Incluir `app/`, `runtime/`, `web.config`, `INICIAR-LOCAL.bat` y un LEEME de IIS. `app/` es la carpeta que contiene el servidor y la interfaz que se instala en IIS.
- Configurar IIS para iniciar el servidor Node con `HttpPlatformHandler` y el puerto proporcionado por IIS. Documentar el alias de la aplicación, la ruta de acceso, los permisos de escritura y cualquier requisito del servidor.
- Configurar `DB_DIR` para conservar la base de datos del servidor, preferiblemente en una ruta persistente fuera de la carpeta que se sustituye. Si la instalación existente usa `data/` dentro de la carpeta desplegada, describir expresamente cómo conservarla al actualizar. No crear ni sembrar una base de datos nueva sobre una instalación existente.
- Comprobar que la aplicación, sus rutas de API, recursos estáticos y cookies funcionan bajo el alias IIS elegido; la implementación actual sirve rutas desde `/`, así que no asumir que ya funciona bajo una subruta.
- No copiar secretos ni ajustes específicos de otro proyecto en `web.config`. Indicar qué valores debe configurar quien instala el paquete.

## Comprobaciones obligatorias antes de entregar

1. Construir cada ZIP desde una carpeta de preparación limpia y listar su contenido para comprobar inclusiones y exclusiones. En el ZIP de IIS, verificar de forma explícita que no existe ningún fichero de base de datos.
2. Extraer **el ZIP final** en una carpeta nueva, separada del código fuente y de otras entregas. Probar desde esa carpeta extraída, no desde el árbol de trabajo.
3. Ejecutar `INICIAR-LOCAL.bat` del paquete extraído y comprobar que la aplicación abre, sirve HTML, JS y CSS, permite iniciar sesión y realiza las operaciones principales de lectura. Comprobar la carga de Excel y la exportación CSV cuando formen parte de la entrega. Para IIS, probar también la subruta prevista.
4. Verificar que una actualización IIS simulada conserva intacta una base de datos previa y sus copias. Comprobar que el ZIP no introduce `data/` al copiarlo sobre una carpeta existente.
5. Si algo falla, corregirlo y repetir la extracción y la prueba con un ZIP nuevo. Entregar únicamente el paquete que haya pasado estas comprobaciones y comunicar qué se comprobó.
