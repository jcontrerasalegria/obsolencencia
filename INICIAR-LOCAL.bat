@echo off
title Obsolescencia V0 - Cuadro de mando (local)
pushd "%~dp0"
if not exist "runtime\node.exe" (
  echo Falta runtime\node.exe. Descomprime el ZIP completo antes de iniciar.
  pause
  exit /b 1
)
set DB_DIR=%~dp0data
set PORT=3000
set HOSTNAME=127.0.0.1
set COOKIE_SECURE=false
set NODE_NO_WARNINGS=1
echo ============================================================
echo   Obsolescencia V0 - Cuadro de mando
echo   Abre:  http://localhost:3000
echo   Usuario lectura: lectura / 1234567
echo   Usuario escritura: escritura / 1234567
echo   Cierra esta ventana para detener la aplicacion.
echo ============================================================
start "abrir" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000 & exit"
runtime\node.exe app\server.js
echo.
echo Detenida. Pulsa una tecla para salir.
pause >nul
popd
