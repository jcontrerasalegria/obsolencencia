$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$version = (Get-Content -LiteralPath (Join-Path $root 'app\version.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Versión inválida en app/version.json.' }
$folderName = "Obsolescencia-V$version"
$stage = Join-Path $env:TEMP ('obsolescencia-export-' + [guid]::NewGuid().ToString('N'))
$bundle = Join-Path $stage $folderName
$appOut = Join-Path $bundle 'app'
$zip = Join-Path $root ("entrega\$folderName-IIS-local-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.zip')
try {
  New-Item -ItemType Directory -Path $appOut, (Join-Path $bundle 'local-data'), (Split-Path $zip) -Force | Out-Null
  $node = Join-Path $root 'runtime\node.exe'
  if (-not (Test-Path -LiteralPath $node)) {
    $node = Join-Path $stage 'node.exe'
    $baseUrl = 'https://nodejs.org/dist/v24.15.0/'
    Invoke-WebRequest -Uri ($baseUrl + 'win-x64/node.exe') -OutFile $node -UseBasicParsing
    $sums = (Invoke-WebRequest -Uri ($baseUrl + 'SHASUMS256.txt') -UseBasicParsing).Content
    $match = [regex]::Match($sums, '(?m)^([a-fA-F0-9]{64})\s+win-x64/node\.exe\s*$')
    if (-not $match.Success -or (Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ne $match.Groups[1].Value) { throw 'Falló la verificación SHA256 de Node.' }
  }
  if ((& $node --version) -ne 'v24.15.0') { throw 'Se requiere Node 24.15.0 para este paquete.' }
  Copy-Item -LiteralPath (Join-Path $root 'app\server.js') -Destination $appOut
  Copy-Item -LiteralPath (Join-Path $root 'app\version.json') -Destination $appOut
  Copy-Item -LiteralPath (Join-Path $root 'app\lib') -Destination $appOut -Recurse
  Copy-Item -LiteralPath (Join-Path $root 'app\public') -Destination $appOut -Recurse
  New-Item -ItemType Directory -Path (Join-Path $appOut 'runtime') | Out-Null
  Copy-Item -LiteralPath $node -Destination (Join-Path $appOut 'runtime')
  Copy-Item -LiteralPath (Join-Path $root 'packaging\web.config') -Destination $appOut
  Copy-Item -LiteralPath (Join-Path $root 'packaging\INICIAR-LOCAL.bat') -Destination $bundle
  Copy-Item -LiteralPath (Join-Path $root 'packaging\LEEME-LOCAL.md') -Destination $bundle
  Copy-Item -LiteralPath (Join-Path $root 'packaging\LEEME-IIS.md') -Destination $bundle
  $sourceDb = Join-Path $root 'data\app.db'
  if (Test-Path -LiteralPath $sourceDb) {
    & $node (Join-Path $root 'packaging\snapshot-db.cjs') $sourceDb (Join-Path $bundle 'local-data\app.db')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la copia consistente de SQLite.' }
  } else {
    $env:DB_DIR = Join-Path $bundle 'local-data'
    try { & $node -e 'require(process.argv[1])' (Join-Path $root 'app\lib\db.js') }
    finally { Remove-Item Env:DB_DIR -ErrorAction SilentlyContinue }
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la BBDD local vacía.' }
  }
  if (Get-ChildItem -LiteralPath $appOut -Recurse -File | Where-Object { $_.Name -match '\.(db|db-wal|db-shm)$' }) { throw 'Se encontró una BBDD dentro de app/.' }
  Compress-Archive -Path $bundle -DestinationPath $zip -CompressionLevel Optimal
  Write-Output $zip
} finally {
  $stageFull = [IO.Path]::GetFullPath($stage)
  $tempFull = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if (-not $stageFull.StartsWith($tempFull, [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta temporal fuera del directorio esperado.' }
  if (Test-Path -LiteralPath $stageFull) { Remove-Item -LiteralPath $stageFull -Recurse -Force }
}
