$ErrorActionPreference = 'Stop'
$source = Split-Path $PSScriptRoot -Parent
$fresh = Join-Path $env:TEMP ('obsolescencia-clone-' + [guid]::NewGuid().ToString('N'))
try {
  New-Item -ItemType Directory -Path $fresh | Out-Null
  Copy-Item -LiteralPath (Join-Path $source 'app') -Destination $fresh -Recurse
  Copy-Item -LiteralPath (Join-Path $source 'packaging') -Destination $fresh -Recurse
  Copy-Item -LiteralPath (Join-Path $source 'EXPORTAR.ps1') -Destination $fresh
  $zip = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $fresh 'EXPORTAR.ps1')
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $zip)) { throw 'La exportación desde el clon limpio falló.' }
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $fresh 'packaging\verify-package.ps1') -Zip $zip
  if ($LASTEXITCODE -ne 0) { throw 'La verificación del ZIP del clon limpio falló.' }
} finally {
  $freshFull = [IO.Path]::GetFullPath($fresh)
  $tempFull = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
  if (-not $freshFull.StartsWith($tempFull, [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta temporal fuera del directorio esperado.' }
  if (Test-Path -LiteralPath $freshFull) { Remove-Item -LiteralPath $freshFull -Recurse -Force }
}
