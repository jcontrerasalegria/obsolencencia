@echo off
title Obsolescencia - Cuadro de mando (local)
pushd "%~dp0"
set "NODE_EXE=runtime\node.exe"
if not exist "%NODE_EXE%" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo No se encontro Node. Ejecuta EXPORTAR.ps1 y usa el BAT del ZIP extraido.
    pause
    exit /b 1
  )
  set "NODE_EXE=node"
)
set DB_DIR=%~dp0data
set PORT=3000
set HOSTNAME=127.0.0.1
set COOKIE_SECURE=false
set NODE_NO_WARNINGS=1
echo ============================================================
echo   Obsolescencia - Cuadro de mando
echo   Abre:  http://localhost:3000
echo   Usuario lectura: lectura / 1234567
echo   Usuario escritura: escritura / 1234567
echo   Cierra esta ventana para detener la aplicacion.
echo ============================================================
start "abrir" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000 & exit"
%NODE_EXE% app\server.js
echo.
echo Detenida. Pulsa una tecla para salir.
pause >nul
popd
