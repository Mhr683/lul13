# Anokha: packs everything the Oracle (Linux) server needs into %USERPROFILE%\anokha-transfer
#   code.bundle            the git repository (all commits), plus package-lock.json
#   data.tar.gz            store files kept on disk: .media (seller uploads), .cache, .private (ID cards)
#   marketing-data.tar.gz  AI Marketing app: marketing.db (consistent copy) + uploads
#   secrets\               store.env, marketing.env (paths changed for Linux), firebase.json, tunnel files
#   setup.sh, backup.sh, update.sh, watchdog.sh
# The folder is outside OneDrive on purpose (it holds keys). Nothing secret is printed.
#
#   powershell -ExecutionPolicy Bypass -File deploy\oracle\pack-laptop.ps1           test copy, laptop keeps running
#   powershell -ExecutionPolicy Bypass -File deploy\oracle\pack-laptop.ps1 -Final    stops the laptop server first
#                                                                                    (move day: no data is lost)
param([switch]$Final)
$ErrorActionPreference = 'Stop'
$rt = Join-Path $env:USERPROFILE 'anokha-runtime'
# The running store works from anokha-runtime\live: its code, data and settings are what moves, never those of
# the folder this script lies in (the development folder can hold an old copy)
$repo = Join-Path $rt 'live'
if (-not (Test-Path (Join-Path $repo 'server.ts'))) { throw "no live folder at $repo" }
$node = Join-Path $rt 'node\node.exe'
$git = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'GitHubDesktop\app-*\resources\app\git\cmd\git.exe') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1 -ExpandProperty FullName
if (-not $git) { $git = 'git' }
$out = Join-Path $env:USERPROFILE 'anokha-transfer'
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Read-EnvValue([string]$file, [string]$key) {
  $line = Get-Content -LiteralPath $file -Encoding UTF8 | Where-Object { $_ -match "^$key=" } | Select-Object -First 1
  if (-not $line) { return '' }
  return ($line -replace "^$key=", '').Trim().Trim('"')
}
function Write-LinuxEnv([string]$from, [string]$to, [hashtable]$set) {
  $lines = @(Get-Content -LiteralPath $from -Encoding UTF8)
  foreach ($k in $set.Keys) {
    $found = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
      if ($lines[$i] -match "^$k=") { $lines[$i] = "$k=$($set[$k])"; $found = $true }
    }
    if (-not $found) { $lines += "$k=$($set[$k])" }
  }
  [IO.File]::WriteAllText($to, (($lines -join "`n") + "`n"), $utf8)
}

if ($Final) {
  Write-Host 'Stopping the laptop server (store, marketing, tunnel, watchdog)...'
  try { Disable-ScheduledTask -TaskName 'Anokha Store' -ErrorAction Stop | Out-Null } catch { Write-Host '  (scheduled task not found)' }
  $startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'start-anokha.vbs'
  if (Test-Path $startup) { Rename-Item $startup 'start-anokha.vbs.disabled' -Force }
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'run-(server|marketing|tunnel|watchdog)\.ps1' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'node.exe' -and $_.CommandLine -match 'server\.ts|ai-marketing') -or $_.Name -eq 'cloudflared.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 3
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force $out, (Join-Path $out 'secrets') | Out-Null

Write-Host 'Code...'
& $git -C $repo bundle create (Join-Path $out 'code.bundle') --all
if ($LASTEXITCODE) { throw 'git bundle failed' }
if (Test-Path (Join-Path $repo 'package-lock.json')) { Copy-Item (Join-Path $repo 'package-lock.json') $out }
foreach ($f in 'setup.sh', 'backup.sh', 'update.sh', 'watchdog.sh') {
  # LF line endings, or bash on Linux refuses the scripts
  $t = [IO.File]::ReadAllText((Join-Path $PSScriptRoot $f)) -replace "`r`n", "`n"
  [IO.File]::WriteAllText((Join-Path $out $f), $t, $utf8)
}

Write-Host 'Store files (.media, .cache, .private)...'
Push-Location $repo
try {
  $have = @('.media', '.cache', '.private') | Where-Object { Test-Path $_ }
  & tar.exe -czf (Join-Path $out 'data.tar.gz') --exclude '.cache/video-browser' @have
  if ($LASTEXITCODE) { throw 'tar (store files) failed' }
} finally { Pop-Location }

Write-Host 'AI Marketing data...'
$mkt = Read-EnvValue (Join-Path $repo 'ai-marketing\.env') 'MARKETING_DATA_DIR'
if (-not $mkt) { $mkt = Join-Path $rt 'ai-marketing-data' }
$stage = Join-Path $env:TEMP 'anokha-mkt-stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force $stage | Out-Null
# A consistent copy of the database even while the app is running (SQLite online backup)
$js = "const {DatabaseSync,backup}=require('node:sqlite');const d=new DatabaseSync(process.argv[1]);backup(d,process.argv[2]).then(()=>{d.close()}).catch(e=>{console.error(e.message);process.exit(1)})"
& $node -e $js (Join-Path $mkt 'marketing.db') (Join-Path $stage 'marketing.db')
if ($LASTEXITCODE) { throw 'database copy failed' }
if (Test-Path (Join-Path $mkt 'uploads')) { Copy-Item (Join-Path $mkt 'uploads') $stage -Recurse }
& tar.exe -czf (Join-Path $out 'marketing-data.tar.gz') -C $stage .
if ($LASTEXITCODE) { throw 'tar (marketing) failed' }
Remove-Item $stage -Recurse -Force

Write-Host 'Keys (not shown)...'
$sec = Join-Path $out 'secrets'
$fb = Read-EnvValue (Join-Path $repo '.env') 'FIREBASE_SERVICE_ACCOUNT_FILE'
if (-not $fb -or -not (Test-Path -LiteralPath $fb)) { throw 'Firebase service-account file not found (FIREBASE_SERVICE_ACCOUNT_FILE in .env)' }
Copy-Item -LiteralPath $fb (Join-Path $sec 'firebase.json')
Write-LinuxEnv (Join-Path $repo '.env') (Join-Path $sec 'store.env') @{ FIREBASE_SERVICE_ACCOUNT_FILE = '/opt/anokha/secrets/firebase.json' }
Write-LinuxEnv (Join-Path $repo 'ai-marketing\.env') (Join-Path $sec 'marketing.env') @{
  FIREBASE_SERVICE_ACCOUNT_FILE = '/opt/anokha/secrets/firebase.json'
  MARKETING_DATA_DIR            = '/opt/anokha/marketing-data'
  STORE_INTERNAL_URL            = 'http://127.0.0.1:3000'
}
$cfg = Get-Content (Join-Path $env:USERPROFILE '.cloudflared\config.yml')
$tid = (($cfg | Where-Object { $_ -match '^tunnel:' }) -replace '^tunnel:\s*', '').Trim()
Copy-Item (Join-Path $env:USERPROFILE ".cloudflared\$tid.json") (Join-Path $sec 'tunnel-credentials.json')
[IO.File]::WriteAllText((Join-Path $sec 'tunnel-id.txt'), "$tid`n", $utf8)

$size = (Get-ChildItem $out -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Done: {0} ({1:N0} MB). Keep this folder private: it holds the store's keys." -f $out, $size)
if ($Final) { Write-Host 'The laptop server is stopped. To undo: Enable-ScheduledTask "Anokha Store", rename start-anokha.vbs.disabled back, sign in again.' }
