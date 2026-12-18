param([Parameter(Mandatory = $true)][string]$Zip)
$ErrorActionPreference = 'Stop'
$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\app\version.json') -Raw | ConvertFrom-Json).version
$folderName = "Obsolescencia-V$version"
$extract = Join-Path $env:TEMP ('obsolescencia-verify-' + [guid]::NewGuid().ToString('N'))
$proc = $null
try {
  Expand-Archive -LiteralPath $Zip -DestinationPath $extract
  $bundle = Join-Path $extract $folderName
  $app = Join-Path $bundle 'app'
  if (-not (Test-Path -LiteralPath (Join-Path $app 'runtime\node.exe'))) { throw 'Falta Node en app/.' }
  if (-not (Test-Path -LiteralPath (Join-Path $bundle 'local-data\app.db'))) { throw 'Falta la BBDD de prueba local.' }
  if (Get-ChildItem -LiteralPath $app -Recurse -File | Where-Object { $_.Name -match '\.(db|db-wal|db-shm)$' -or $_.FullName -match '[\\/]backups[\\/]' }) { throw 'La carpeta IIS app/ contiene datos.' }
  [xml]$config = Get-Content -LiteralPath (Join-Path $app 'web.config')
  $baseSetting = $config.SelectSingleNode("//environmentVariable[@name='BASE_PATH']")
  if (-not $baseSetting -or $baseSetting.GetAttribute('value') -ne '/obsolescencia') { throw 'BASE_PATH de IIS incorrecto.' }
  $serverData = Join-Path $extract 'server\data'
  New-Item -ItemType Directory -Path $serverData | Out-Null
  $existingDb = Join-Path $serverData 'app.db'
  Copy-Item -LiteralPath (Join-Path $bundle 'local-data\app.db') -Destination $existingDb
  $before = (Get-FileHash -LiteralPath $existingDb -Algorithm SHA256).Hash
  Copy-Item -LiteralPath $app -Destination (Join-Path $extract 'server\app') -Recurse
  if ((Get-FileHash -LiteralPath $existingDb -Algorithm SHA256).Hash -ne $before) { throw 'La copia de app/ modificó la BBDD existente.' }
  $env:OBSO_NO_BROWSER = '1'
  $proc = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'INICIAR-LOCAL.bat' -WorkingDirectory $bundle -WindowStyle Hidden -PassThru
  $base = 'http://127.0.0.1:3000/obsolescencia'
  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    try { $page = Invoke-WebRequest -Uri $base -UseBasicParsing -TimeoutSec 2; $ready = $true; break } catch { Start-Sleep -Milliseconds 250 }
  }
  if (-not $ready) { throw 'El BAT no arrancó la aplicación extraída.' }
  if ($page.Content -notmatch '/obsolescencia/js/core.js') { throw 'El HTML no usa la subruta IIS.' }
  if ($page.Content -notmatch "Obsolescencia V$([regex]::Escape($version))") { throw 'La versión visible no coincide con la carpeta.' }
  foreach ($resource in @('styles.css','js/core.js','fonts/inter-latin.woff2')) {
    $r = Invoke-WebRequest -Uri "$base/$resource" -UseBasicParsing
    if ($r.StatusCode -ne 200) { throw "Falló el recurso $resource" }
  }
  $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  if (Test-Path -LiteralPath $chrome) {
    $chromeProfile = Join-Path $extract 'chrome'
    $dom = & $chrome --headless=new --disable-gpu --no-first-run --no-default-browser-check "--user-data-dir=$chromeProfile" --virtual-time-budget=3000 --dump-dom $base 2>$null
    if ($dom -notmatch 'id="l-form"' -or $dom -notmatch "Obsolescencia V$([regex]::Escape($version))") { throw 'La interfaz o la versión no se renderizó en Chrome bajo la subruta IIS.' }
  }
  try {
    $login = Invoke-WebRequest -Uri "$base/api/login" -Method Post -ContentType 'application/json' -Headers @{'X-Requested-With'='obs'} -Body '{"username":"lectura","password":"1234567"}' -SessionVariable session -UseBasicParsing
  } catch {
    $login = Invoke-WebRequest -Uri "$base/api/login" -Method Post -ContentType 'application/json' -Headers @{'X-Requested-With'='obs'} -Body '{"username":"admin","password":"admin"}' -SessionVariable session -UseBasicParsing
  }
  if ($login.StatusCode -ne 200) { throw 'Falló el acceso con el usuario de lectura.' }
  $meta = Invoke-RestMethod -Uri "$base/api/meta" -WebSession $session
  $rows = Invoke-RestMethod -Uri "$base/api/servidores" -WebSession $session
  if (-not $meta.fields -or $null -eq $rows.servidores) { throw 'La API no devolvió los datos esperados.' }
  Write-Output "PASS ${folderName}: ZIP extraído, app/ sin BBDD, BAT, subruta, recursos, acceso y $($rows.servidores.Count) servidores"
} finally {
  if ($proc -and -not $proc.HasExited) { & taskkill.exe /PID $proc.Id /T /F | Out-Null }
  if ($chromeProfile) {
    Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$chromeProfile*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  Remove-Item Env:OBSO_NO_BROWSER -ErrorAction SilentlyContinue
  $extractFull = [IO.Path]::GetFullPath($extract)
  $tempFull = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if (-not $extractFull.StartsWith($tempFull, [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta temporal fuera del directorio esperado.' }
  if (Test-Path -LiteralPath $extractFull) {
    Start-Sleep -Milliseconds 500
    Remove-Item -LiteralPath $extractFull -Recurse -Force
  }
}
