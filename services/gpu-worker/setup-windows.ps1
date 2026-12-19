# Sets up the Musaix GPU worker on Windows (NVIDIA GPU, e.g. RTX 4070 Super).
# Run from this folder in PowerShell:   .\setup-windows.ps1
# Safe to run again; it reuses the existing .venv.

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "== Musaix GPU worker setup ==" -ForegroundColor Cyan

# 1. Python 3.12 (the py launcher comes with python.org installers)
$py = $null
foreach ($v in @("3.12", "3.11")) {
  try { & py "-$v" --version *> $null; if ($LASTEXITCODE -eq 0) { $py = @("py", "-$v"); break } } catch {}
}
if (-not $py) {
  Write-Host "Python 3.12 not found. Install it from https://www.python.org/downloads/ (tick 'Add to PATH'), then run this again." -ForegroundColor Yellow
  exit 1
}
Write-Host "Using Python $(& $py[0] $py[1] --version)"

# 2. Virtual environment
if (-not (Test-Path ".venv")) { & $py[0] $py[1] -m venv .venv }
$venvPy = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
& $venvPy -m pip install --upgrade pip wheel

# 3. PyTorch with CUDA (cu128 wheels run on RTX 40-series with a current NVIDIA driver)
& $venvPy -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128

# 4. The worker's packages
& $venvPy -m pip install -r requirements.txt

# 5. Optional neural beat tracker (more accurate tempo on hip-hop/trap). Comment out to skip.
& $venvPy -m pip install "https://github.com/CPJKU/beat_this/archive/main.zip"
if ($LASTEXITCODE -ne 0) { Write-Host "beat_this did not install; the worker will use librosa tempo." -ForegroundColor Yellow }

# 6. ffmpeg (needed for MP3/M4A input)
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  Write-Host "ffmpeg is not on PATH. Install it with:  winget install Gyan.FFmpeg   (then open a new PowerShell)" -ForegroundColor Yellow
}

# 7. Settings file
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created .env. Open it and paste your service_role key and user id, then run .\start-worker.ps1 -Check" -ForegroundColor Yellow
} else {
  & $venvPy -m musaix_worker check
}
