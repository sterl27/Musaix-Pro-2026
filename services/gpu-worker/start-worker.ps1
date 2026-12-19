# Starts the Musaix GPU worker. Leave the window open; Ctrl+C stops it.
#   powershell -ExecutionPolicy Bypass -File .\start-worker.ps1          run the worker
#   powershell -ExecutionPolicy Bypass -File .\start-worker.ps1 -Check   check GPU, ffmpeg and Supabase, then exit
param([switch]$Check)
Set-Location $PSScriptRoot
$venvPy = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) { Write-Host "Run setup-windows.ps1 first." -ForegroundColor Yellow; exit 1 }
$envFile = Join-Path $PSScriptRoot ".env"
$needsSettings = -not (Test-Path $envFile)
if (-not $needsSettings) {
  $text = Get-Content -LiteralPath $envFile -Raw
  $needsSettings = ($text -notmatch '(?m)^SUPABASE_SERVICE_ROLE_KEY=\S') -or ($text -notmatch '(?m)^MUSAIX_OWNER_USER_ID=\S')
}
if ($needsSettings) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "configure.ps1")
  if ($LASTEXITCODE -ne 0) { exit 1 }
}
if ($Check) { & $venvPy -m musaix_worker check; exit $LASTEXITCODE }
& $venvPy -m musaix_worker run
