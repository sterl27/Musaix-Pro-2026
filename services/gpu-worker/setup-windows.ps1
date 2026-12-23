# Sets up the Musaix GPU worker on Windows (NVIDIA GPU, e.g. RTX 4070 Super).
# Run from this folder in PowerShell:
#   powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1
# Safe to run again: it reuses the existing .venv and .env, and only asks for missing settings.

# -InstallOnly installs everything but asks for no settings and starts nothing, so it can run
# unattended; afterwards run start-worker.ps1, which asks for the Supabase key once.
param([switch]$NoStart, [switch]$NoAutoStart, [switch]$InstallOnly)

# Native tools (pip, python) write notices to stderr; Windows PowerShell 5.1 would treat those as
# errors under "Stop", so each step checks its exit code instead.
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

Write-Host "== Musaix GPU worker setup ==" -ForegroundColor Cyan

# Re-reads PATH after winget installs something, so this window can use it without a restart.
function Update-SessionPath {
  $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $user = [Environment]::GetEnvironmentVariable("Path", "User")
  $links = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links"
  $env:Path = "$machine;$user;$links"
}

# Installs a package with winget. winget shows its own agreement prompts; you answer them.
function Install-WithWinget([string]$id, [string]$label) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Write-Host "winget is not available, so I can't install $label for you." -ForegroundColor Yellow
    Write-Host "Install 'App Installer' from the Microsoft Store, or install $label yourself, then run this again."
    return $false
  }
  Write-Host "Installing $label with winget (one time)..."
  & winget install --id $id --exact --scope user --silent
  $ok = ($LASTEXITCODE -eq 0)
  if (-not $ok) {
    # Some packages only offer a machine-wide installer.
    & winget install --id $id --exact --silent
    $ok = ($LASTEXITCODE -eq 0)
  }
  Update-SessionPath
  return $ok
}

function Find-Python {
  foreach ($v in @("3.12", "3.11")) {
    try { & py "-$v" --version *> $null; if ($LASTEXITCODE -eq 0) { return @("py", "-$v") } } catch {}
  }
  foreach ($dir in @("Python312", "Python311")) {
    $exe = Join-Path $env:LOCALAPPDATA "Programs\Python\$dir\python.exe"
    if (Test-Path $exe) { return @($exe) }
  }
  # Pythons installed by uv (Astral) are fine too.
  foreach ($v in @("3.12", "3.11")) {
    $uv = Get-ChildItem (Join-Path $env:LOCALAPPDATA "uv\python") -Directory -Filter "cpython-$v.*-windows-x86_64*" -ErrorAction SilentlyContinue |
      Sort-Object Name -Descending | Select-Object -First 1
    if ($uv -and (Test-Path (Join-Path $uv.FullName "python.exe"))) { return @((Join-Path $uv.FullName "python.exe")) }
  }
  return $null
}

# 1. Python 3.12 (installed for you with winget if missing)
# @() keeps a one-item result an array (PowerShell unrolls arrays returned from functions).
$py = @(Find-Python)
if ($py.Count -eq 0) {
  [void](Install-WithWinget "Python.Python.3.12" "Python 3.12")
  $py = @(Find-Python)
}
if ($py.Count -eq 0) {
  Write-Host "Python 3.12 still isn't available. Open a new PowerShell window and run this again." -ForegroundColor Yellow
  exit 1
}
function Invoke-Py { if ($py.Count -gt 1) { & $py[0] $py[1] @args } else { & $py[0] @args } }
Write-Host "Using $(Invoke-Py --version)"

# 2. Virtual environment
if (-not (Test-Path ".venv")) { Invoke-Py -m venv .venv }
$venvPy = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
& $venvPy -m pip install --quiet --upgrade pip wheel

# 3. PyTorch with CUDA (cu128 wheels run on RTX 40-series with a current NVIDIA driver)
# torchvision comes from the same index: a dependency of audio-separator needs it, and the PyPI build
# would replace the CUDA torch with a CPU-only one.
$hasCuda = $false
try { $hasCuda = (& $venvPy -c "import torch; print(torch.cuda.is_available())" 2>$null) -eq "True" } catch {}
if (-not $hasCuda) {
  Write-Host "Installing PyTorch with CUDA (about 3 GB, one time)..."
  & $venvPy -m pip install torch torchaudio torchvision --index-url https://download.pytorch.org/whl/cu128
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

# 6. ffmpeg (needed for MP3/M4A input; installed for you with winget if missing)
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  [void](Install-WithWinget "Gyan.FFmpeg" "ffmpeg")
  if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Host "ffmpeg isn't on PATH yet, so MP3/M4A files won't load (WAV and FLAC are fine). A new window usually fixes it." -ForegroundColor Yellow
  }
}

if ($InstallOnly) {
  Write-Host ""
  Write-Host "Installed. To finish, run start-worker.ps1 in this folder; it asks for your Supabase key once." -ForegroundColor Green
  exit 0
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
# 9. Start with Windows: a shortcut in your Startup folder runs the worker minimized when you sign in.
$startup = [Environment]::GetFolderPath("Startup")
$shortcut = Join-Path $startup "Musaix GPU worker.lnk"
if (-not $NoAutoStart) {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($shortcut)
  $link.TargetPath = "powershell.exe"
  $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File `"$PSScriptRoot\start-worker.ps1`""
  $link.WorkingDirectory = $PSScriptRoot
  $link.WindowStyle = 7
  $link.Save()
  Write-Host "The worker now starts by itself when you sign in to Windows. To stop that, delete: $shortcut"
} elseif (Test-Path $shortcut) {
  Remove-Item $shortcut
  Write-Host "Removed the start-with-Windows shortcut."
}

Write-Host ""
Write-Host "Starting the worker. Leave this window open; Ctrl+C stops it." -ForegroundColor Green
Write-Host "To start it by hand later:  powershell -ExecutionPolicy Bypass -File `"$PSScriptRoot\start-worker.ps1`""
& $venvPy -m musaix_worker run
