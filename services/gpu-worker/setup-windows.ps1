# Sets up the Musaix GPU worker on Windows (NVIDIA GPU, e.g. RTX 4070 Super).
# Run from this folder in PowerShell:
#   powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1
# Safe to run again: it reuses the existing .venv and .env, and only asks for missing settings.

param([switch]$NoStart)

# Native tools (pip, python) write notices to stderr; Windows PowerShell 5.1 would treat those as
# errors under "Stop", so each step checks its exit code instead.
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

Write-Host "== Musaix GPU worker setup ==" -ForegroundColor Cyan

# 1. Python 3.12 (the py launcher comes with python.org installers)
$py = $null
foreach ($v in @("3.12", "3.11")) {
  try { & py "-$v" --version *> $null; if ($LASTEXITCODE -eq 0) { $py = @("py", "-$v"); break } } catch {}
}
if (-not $py) {
  Write-Host "Python 3.12 not found. Install it with:  winget install Python.Python.3.12" -ForegroundColor Yellow
  Write-Host "Then open a new PowerShell window and run this again."
  exit 1
}
Write-Host "Using $(& $py[0] $py[1] --version)"

# 2. Virtual environment
if (-not (Test-Path ".venv")) { & $py[0] $py[1] -m venv .venv }
$venvPy = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
& $venvPy -m pip install --quiet --upgrade pip wheel

# 3. PyTorch with CUDA (cu128 wheels run on RTX 40-series with a current NVIDIA driver)
$hasCuda = $false
try { $hasCuda = (& $venvPy -c "import torch; print(torch.cuda.is_available())" 2>$null) -eq "True" } catch {}
if (-not $hasCuda) {
  Write-Host "Installing PyTorch with CUDA (about 3 GB, one time)..."
  & $venvPy -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
  if ($LASTEXITCODE -ne 0) { Write-Host "PyTorch install failed." -ForegroundColor Red; exit 1 }
}

# 4. The worker's packages
Write-Host "Installing the worker's packages..."
& $venvPy -m pip install --quiet -r requirements.txt
if ($LASTEXITCODE -ne 0) { Write-Host "Package install failed." -ForegroundColor Red; exit 1 }

# 5. Optional neural beat tracker (more accurate tempo on hip-hop/trap).
& $venvPy -c "import beat_this" 2>$null
if ($LASTEXITCODE -ne 0) {
  & $venvPy -m pip install --quiet "https://github.com/CPJKU/beat_this/archive/main.zip"
  if ($LASTEXITCODE -ne 0) { Write-Host "beat_this did not install; the worker will use librosa tempo." -ForegroundColor Yellow }
}

# 6. ffmpeg (needed for MP3/M4A input)
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  Write-Host "ffmpeg is not on PATH, so MP3/M4A files won't load (WAV and FLAC are fine)." -ForegroundColor Yellow
  Write-Host "Install it later with:  winget install Gyan.FFmpeg"
}

# 7. Settings (.env): the guided setup asks only for what is missing.
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "configure.ps1")
if ($LASTEXITCODE -ne 0) { exit 1 }

# 8. Check GPU, packages and the Supabase connection.
& $venvPy -m musaix_worker check
$checkOk = ($LASTEXITCODE -eq 0)

if ($NoStart) { exit 0 }
if (-not $checkOk) {
  Write-Host "Fix the lines marked ! above, then run this again." -ForegroundColor Yellow
  exit 1
}
Write-Host ""
Write-Host "Starting the worker. Leave this window open; Ctrl+C stops it." -ForegroundColor Green
Write-Host "Next time, start it with:  powershell -ExecutionPolicy Bypass -File `"$PSScriptRoot\start-worker.ps1`""
& $venvPy -m musaix_worker run
