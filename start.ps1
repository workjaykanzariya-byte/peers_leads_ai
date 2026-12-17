# Starts everything Peers Leads needs on this PC, each in its own minimized window.
# Database: PostgreSQL on port 5434 (data in .\database\pgdata)
# API:      http://127.0.0.1:8810   Scheduler: runs the campaign engine every minute
# App:      http://127.0.0.1:5180
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
$pgData = Join-Path $root 'database\pgdata'
$pgLog = Join-Path $root 'database\postgres.log'

function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }

if (-not (Test-Port 5434)) {
  Write-Host 'Starting database (port 5434)...'
  Start-Process -FilePath "$pgBin\pg_ctl.exe" -ArgumentList @('-D', "`"$pgData`"", '-l', "`"$pgLog`"", 'start') -WindowStyle Hidden
  Start-Sleep -Seconds 4
} else { Write-Host 'Database already running.' }

if (-not (Test-Port 8810)) {
  Write-Host 'Starting API (port 8810)...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\backend'; `$host.UI.RawUI.WindowTitle='Peers Leads API'; php artisan serve --host=127.0.0.1 --port=8810") -WindowStyle Minimized
} else { Write-Host 'API already running.' }

$sched = Get-CimInstance Win32_Process -Filter "Name='php.exe'" | Where-Object { $_.CommandLine -like '*schedule:work*' }
if (-not $sched) {
  Write-Host 'Starting scheduler (campaign engine every minute)...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\backend'; `$host.UI.RawUI.WindowTitle='Peers Leads scheduler'; php artisan schedule:work") -WindowStyle Minimized
} else { Write-Host 'Scheduler already running.' }

if (-not (Test-Port 5180)) {
  Write-Host 'Starting app (port 5180)...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\frontend'; `$host.UI.RawUI.WindowTitle='Peers Leads app'; npx vite --host 127.0.0.1 --port 5180 --strictPort") -WindowStyle Minimized
  Start-Sleep -Seconds 4
} else { Write-Host 'App already running.' }

# Link to the live site (leads.peersglobal.com). server-link.ps1 exits by itself if it is already running.
Write-Host 'Starting link to the live site...'
Start-Process powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$root\server-link.ps1`"") -WindowStyle Hidden

Start-Process 'http://127.0.0.1:5180'
Write-Host 'Peers Leads is running at http://127.0.0.1:5180'
