# Prueba local

Extrae el ZIP completo y ejecuta `INICIAR-LOCAL.bat`. Abre `http://localhost:3000/obsolescencia`. El BAT usa `local-data/app.db`, independiente de la BBDD de IIS. Si el ZIP se generó con una BBDD local existente, contiene una copia consistente de ella. Si se generó desde un clon sin datos, contiene una BBDD vacía con `admin/admin`. Los cambios de esta prueba permanecen en `local-data/`.

La carpeta `app/` es exactamente la que se instala en IIS. No contiene BBDD.
