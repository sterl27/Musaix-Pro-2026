# Starts the Musaix GPU worker. Leave the window open; Ctrl+C stops it.
#   .\start-worker.ps1          run the worker
#   .\start-worker.ps1 -Check   check GPU, ffmpeg and Supabase, then exit
param([switch]$Check)
Set-Location $PSScriptRoot
$venvPy = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) { Write-Host "Run .\setup-windows.ps1 first." -ForegroundColor Yellow; exit 1 }
if ($Check) { & $venvPy -m musaix_worker check; exit $LASTEXITCODE }
& $venvPy -m musaix_worker run
