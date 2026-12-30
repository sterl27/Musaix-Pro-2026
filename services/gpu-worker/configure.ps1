# Guided setup for the Musaix GPU worker's settings (.env).
# Asks for your Supabase service_role key and user id, then writes .env next to this script.
# The key is typed hidden, is never printed or logged, and .env is ignored by git.
#
#   .\configure.ps1           ask only for what is missing
#   .\configure.ps1 -Reset    ask for everything again

param([switch]$Reset)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$envPath = Join-Path $PSScriptRoot ".env"
$examplePath = Join-Path $PSScriptRoot ".env.example"

function Read-EnvFile([string]$path) {
  $values = [ordered]@{}
  if (Test-Path $path) {
    foreach ($line in Get-Content -LiteralPath $path) {
      if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
      $name, $value = $line -split '=', 2
      $values[$name.Trim()] = $value.Trim()
    }
  }
  return $values
}

function Read-Secret([string]$prompt) {
  $secure = Read-Host -Prompt $prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Test-ServiceKey([string]$key) {
  # Legacy service_role keys are JWTs (eyJ...). New-style secret keys start with sb_secret_.
  if ($key -match '^sb_secret_[A-Za-z0-9_\-]{10,}$') { return $true }
  if ($key -match '^eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$') {
    try {
      $payload = $key.Split('.')[1].Replace('-', '+').Replace('_', '/')
      switch ($payload.Length % 4) { 2 { $payload += '==' } 3 { $payload += '=' } }
      $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json
      if ($json.role -eq 'anon') {
        Write-Host "  That is the anon (public) key. The worker needs the service_role key." -ForegroundColor Yellow
        return $false
      }
      return $true
    } catch { return $true }
  }
  return $false
}

$current = Read-EnvFile $envPath
$defaults = Read-EnvFile $examplePath

Write-Host ""
Write-Host "== Musaix GPU worker settings ==" -ForegroundColor Cyan
Write-Host "Nothing you type here is shown on screen or sent anywhere except your own Supabase project."
Write-Host ""

# Supabase URL
$url = $current['SUPABASE_URL']
if (-not $url) { $url = $defaults['SUPABASE_URL'] }
if ($Reset -or -not $url) {
  $typed = Read-Host "Supabase project URL [$url]"
  if ($typed) { $url = $typed.Trim().TrimEnd('/') }
}

# Service role key (hidden)
$key = $current['SUPABASE_SERVICE_ROLE_KEY']
if ($Reset -or -not $key) {
  Write-Host "Service role key: Supabase dashboard > Project Settings > API Keys > service_role (Reveal, then Copy)."
  for ($i = 0; $i -lt 3; $i++) {
    $key = Read-Secret "Paste the service_role key (hidden) and press Enter"
    if (Test-ServiceKey $key) { break }
    Write-Host "  That doesn't look like a service_role key. Try again." -ForegroundColor Yellow
    $key = ""
  }
  if (-not $key) { Write-Host "No key saved. Run .\configure.ps1 again when you have it." -ForegroundColor Yellow; exit 1 }
}

# Owner user id
$owner = $current['MUSAIX_OWNER_USER_ID']
if ($Reset -or -not $owner) {
  Write-Host "User id: Supabase dashboard > Authentication > Users > your account > User UID."
  for ($i = 0; $i -lt 3; $i++) {
    $owner = (Read-Host "Paste your user id").Trim()
    if ($owner -match '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') { break }
    Write-Host "  A user id looks like 1a2b3c4d-1234-5678-9abc-0123456789ab. Try again." -ForegroundColor Yellow
    $owner = ""
  }
  if (-not $owner) { Write-Host "No user id saved. Run .\configure.ps1 again." -ForegroundColor Yellow; exit 1 }
}

# Drop folder
$drop = $current['MUSAIX_DROP_FOLDER']
if ($null -eq $drop -or $Reset) {
  $suggest = if ($drop) { $drop } else { 'C:\Musaix\Drop' }
  $typed = Read-Host "Drop folder for new tracks [$suggest] (type none to turn it off)"
  if ($typed -eq 'none') { $drop = '' } elseif ($typed) { $drop = $typed.Trim() } else { $drop = $suggest }
}
if ($drop) { New-Item -ItemType Directory -Force -Path $drop | Out-Null }

# Write .env: the three required lines and the drop folder, plus any other settings already there.
$lines = @(
  "# Written by configure.ps1. Keep this file on this PC only; it is ignored by git.",
  "SUPABASE_URL=$url",
  "SUPABASE_SERVICE_ROLE_KEY=$key",
  "MUSAIX_OWNER_USER_ID=$owner",
  "MUSAIX_DROP_FOLDER=$drop"
)
$handled = @('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'MUSAIX_OWNER_USER_ID', 'MUSAIX_DROP_FOLDER')
foreach ($name in $current.Keys) {
  if ($handled -notcontains $name) { $lines += "$name=$($current[$name])" }
}
[IO.File]::WriteAllText($envPath, ($lines -join "`r`n") + "`r`n", (New-Object Text.UTF8Encoding $false))
$key = $null

# Only this Windows account may read .env.
try {
  $who = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls $envPath /inheritance:r /grant:r "${who}:(R,W)" | Out-Null
} catch {}

Write-Host ""
Write-Host "Saved .env (service_role key stored, not shown)." -ForegroundColor Green
if ($drop) { Write-Host "Drop folder: $drop" }
exit 0
