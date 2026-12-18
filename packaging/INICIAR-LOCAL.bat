@echo off
title Obsolescencia - prueba local del paquete IIS
pushd "%~dp0"
if not exist "app\runtime\node.exe" (
  echo Falta app\runtime\node.exe. Extrae el ZIP completo.
  exit /b 1
)
set "DB_DIR=%~dp0local-data"
set "BASE_PATH=/obsolescencia"
set "PORT=3000"
set "HOSTNAME=127.0.0.1"
set "COOKIE_SECURE=false"
echo Abre http://localhost:3000/obsolescencia
if not "%OBSO_NO_BROWSER%"=="1" start "abrir" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000/obsolescencia"
app\runtime\node.exe app\server.js
popd
