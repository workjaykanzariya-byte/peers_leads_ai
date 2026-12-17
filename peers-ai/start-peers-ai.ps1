# Starts Peers AI next to Peers Leads (Peers Leads keeps running as it is).
# API:       http://127.0.0.1:8811   Scheduler: dialer and clean-up every minute
# App:       http://127.0.0.1:5181   Needs Peers Leads' database (port 5434) and Ollama (port 11434).
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }

if (-not (Test-Port 5434)) { Write-Host 'Start Peers Leads first (start.bat): the database is not running.'; exit 1 }
if (-not (Test-Port 11434)) { Write-Host 'Starting Ollama...'; Start-Process 'ollama' -ArgumentList 'serve' -WindowStyle Hidden; Start-Sleep -Seconds 3 }

if (-not (Test-Port 8811)) {
  Write-Host 'Starting Peers AI API (port 8811)...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\backend'; `$host.UI.RawUI.WindowTitle='Peers AI API'; `$env:PHP_CLI_SERVER_WORKERS='4'; php artisan serve --host=127.0.0.1 --port=8811") -WindowStyle Minimized
} else { Write-Host 'Peers AI API already running.' }

$aiSched = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*Peers AI scheduler*' }
if (-not $aiSched) {
  Write-Host 'Starting Peers AI scheduler...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\backend'; `$host.UI.RawUI.WindowTitle='Peers AI scheduler'; php artisan schedule:work") -WindowStyle Minimized
} else { Write-Host 'Peers AI scheduler already running.' }

if (-not (Test-Port 8812)) {
  Write-Host 'Starting Peers AI voice service (port 8812, for phone and Phone Link calls)...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\voice'; `$host.UI.RawUI.WindowTitle='Peers AI voice'; node server.js") -WindowStyle Minimized
} else { Write-Host 'Peers AI voice service already running.' }

if (-not (Test-Port 5181)) {
  Write-Host 'Starting Peers AI app (port 5181)...'
  Start-Process powershell -ArgumentList @('-NoExit', '-Command', "Set-Location '$root\frontend'; `$host.UI.RawUI.WindowTitle='Peers AI app'; npx vite --host 127.0.0.1 --port 5181 --strictPort") -WindowStyle Minimized
  Start-Sleep -Seconds 4
} else { Write-Host 'Peers AI app already running.' }

Write-Host 'Peers AI is running at http://127.0.0.1:5181 (sign in with your Peers Leads account, or use the grid button in Peers Leads)'
