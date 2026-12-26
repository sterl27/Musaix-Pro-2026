# One-command installer for the Musaix GPU worker on Windows.
# In PowerShell:
#   irm https://raw.githubusercontent.com/sterl27/Musaix-Pro-2026/release-agent/services/gpu-worker/install.ps1 | iex
#
# Downloads the worker into %USERPROFILE%\Musaix\gpu-worker (keeping any existing .env and .venv),
# then runs setup-windows.ps1: installs Python packages, asks for your Supabase key and user id,
# checks the connection, and starts the worker.

& {
  $ErrorActionPreference = "Stop"
  $branch = if ($env:MUSAIX_WORKER_BRANCH) { $env:MUSAIX_WORKER_BRANCH } else { "release-agent" }
  $dest = Join-Path $env:USERPROFILE "Musaix\gpu-worker"
  $zipUrl = "https://codeload.github.com/sterl27/Musaix-Pro-2026/zip/refs/heads/$branch"

  Write-Host "== Installing the Musaix GPU worker into $dest ==" -ForegroundColor Cyan
  $tmp = Join-Path $env:TEMP ("musaix-worker-" + [guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  try {
    $zip = Join-Path $tmp "src.zip"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $zipUrl -OutFile $zip -UseBasicParsing
    Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force
    $src = Get-ChildItem -LiteralPath $tmp -Directory | Where-Object { Test-Path (Join-Path $_.FullName "services\gpu-worker") } | Select-Object -First 1
    if (-not $src) { throw "Couldn't find services\gpu-worker in the download." }
    $srcWorker = Join-Path $src.FullName "services\gpu-worker"

    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    # Copy the code, but never overwrite your settings or the installed packages.
    Get-ChildItem -LiteralPath $srcWorker -Force | Where-Object { $_.Name -notin @(".env", ".venv") } | ForEach-Object {
      Copy-Item -LiteralPath $_.FullName -Destination $dest -Recurse -Force
    }
  } finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dest "setup-windows.ps1")
}
