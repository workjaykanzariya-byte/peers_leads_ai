# Stops the Peers Leads API, scheduler, app and database started by start.ps1.
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'

Get-CimInstance Win32_Process -Filter "Name='php.exe'" | Where-Object { $_.CommandLine -like '*schedule:work*' -or $_.CommandLine -like '*--port=8810*' -or $_.CommandLine -like '*server.php*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
foreach ($port in 8810, 5180) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*Peers Leads*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
& "$pgBin\pg_ctl.exe" -D (Join-Path $root 'database\pgdata') stop -m fast
Write-Host 'Peers Leads stopped.'
