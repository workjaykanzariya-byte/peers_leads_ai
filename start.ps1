# Starts everything Peers Leads needs on this PC, each in its own minimized window.
# Database: PostgreSQL on port 5434 (data in .\database\pgdata)
# API:      http://127.0.0.1:8810   (local copy for development; the live site runs on the server)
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

# The campaign engine now runs on the live server (leads.peersglobal.com) 24/7.
# It is NOT started here, so the same LinkedIn accounts are never worked from two places at once.
# To run the engine on this PC for testing only: php artisan schedule:work (in .\backend)

if (-not (Test-Port 5180)) {
  Write-Host 'Starting app (port 5180)...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\frontend'; `$host.UI.RawUI.WindowTitle='Peers Leads app'; npx vite --host 127.0.0.1 --port 5180 --strictPort") -WindowStyle Minimized
  Start-Sleep -Seconds 4
} else { Write-Host 'App already running.' }

Start-Process 'http://127.0.0.1:5180'
Write-Host 'Peers Leads is running at http://127.0.0.1:5180'
