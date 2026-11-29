# Runs the AI Marketing web server and worker on this Windows computer and restarts them if they stop
# (until the app moves to a cloud server). Logs: %USERPROFILE%\anokha-runtime\ai-marketing-data\logs
$rt = Join-Path $env:USERPROFILE 'anokha-runtime'
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Global\AnokhaMarketingLoop', [ref]$created)
if (-not $created) { exit }
$repo = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
$node = Join-Path $rt 'node\node.exe'
$logs = Join-Path $rt 'ai-marketing-data\logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$env:NODE_ENV = 'production'
Set-Location -LiteralPath $repo
$procs = @{}
while ($true) {
  foreach ($name in 'index', 'worker') {
    $p = $procs[$name]
    if (-not $p -or $p.HasExited) {
      Add-Content -Path (Join-Path $logs 'runner.log') -Value "$(Get-Date -Format s) starting $name"
      $procs[$name] = Start-Process -FilePath $node -ArgumentList '--import', 'tsx', "ai-marketing/server/$name.ts" -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $logs "$name.out.log") -RedirectStandardError (Join-Path $logs "$name.err.log")
    }
  }
  Start-Sleep -Seconds 10
}
