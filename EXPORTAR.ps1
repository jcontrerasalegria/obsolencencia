$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$stage = Join-Path $env:TEMP ('obsolescencia-export-' + [guid]::NewGuid().ToString('N'))
$bundle = Join-Path $stage 'Obsolescencia'
$appOut = Join-Path $bundle 'app'
$zip = Join-Path $root ('entrega\Obsolescencia-IIS-local-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.zip')
try {
  New-Item -ItemType Directory -Path $appOut, (Join-Path $bundle 'local-data'), (Split-Path $zip) -Force | Out-Null
  Copy-Item -LiteralPath (Join-Path $root 'app\server.js') -Destination $appOut
  Copy-Item -LiteralPath (Join-Path $root 'app\lib') -Destination $appOut -Recurse
  Copy-Item -LiteralPath (Join-Path $root 'app\public') -Destination $appOut -Recurse
  New-Item -ItemType Directory -Path (Join-Path $appOut 'runtime') | Out-Null
  Copy-Item -LiteralPath (Join-Path $root 'runtime\node.exe') -Destination (Join-Path $appOut 'runtime')
  Copy-Item -LiteralPath (Join-Path $root 'packaging\web.config') -Destination $appOut
  Copy-Item -LiteralPath (Join-Path $root 'packaging\INICIAR-LOCAL.bat') -Destination $bundle
  Copy-Item -LiteralPath (Join-Path $root 'packaging\LEEME-LOCAL.md') -Destination $bundle
  Copy-Item -LiteralPath (Join-Path $root 'packaging\LEEME-IIS.md') -Destination $bundle
  & (Join-Path $root 'runtime\node.exe') (Join-Path $root 'packaging\snapshot-db.cjs') (Join-Path $root 'data\app.db') (Join-Path $bundle 'local-data\app.db')
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la copia consistente de SQLite.' }
  if (Get-ChildItem -LiteralPath $appOut -Recurse -File | Where-Object { $_.Name -match '\.(db|db-wal|db-shm)$' }) { throw 'Se encontró una BBDD dentro de app/.' }
  Compress-Archive -Path $bundle -DestinationPath $zip -CompressionLevel Optimal
  Write-Output $zip
} finally {
  $stageFull = [IO.Path]::GetFullPath($stage)
  $tempFull = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if (-not $stageFull.StartsWith($tempFull, [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta temporal fuera del directorio esperado.' }
  if (Test-Path -LiteralPath $stageFull) { Remove-Item -LiteralPath $stageFull -Recurse -Force }
}
