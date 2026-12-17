# Gives Peers AI and Peers Leads a free public https address (Cloudflare quick tunnel), so they open from any laptop.
# Run after start.bat and start-peers-ai.bat. The addresses change every time this runs; they are saved in public-urls.txt.
$cf = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
if (-not (Test-Path $cf)) { Write-Host 'Install it first: winget install Cloudflare.cloudflared'; exit 1 }
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
$log = Join-Path $env:TEMP 'peers-tunnel'; New-Item -ItemType Directory -Force $log | Out-Null
$apps = [ordered]@{ 'Peers AI' = 5181; 'Peers Leads' = 5180 }
foreach ($p in $apps.Values) { Start-Process $cf -ArgumentList @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$p", '--http-host-header', "127.0.0.1:$p") -WindowStyle Hidden -RedirectStandardError "$log\cf_$p.log" -RedirectStandardOutput "$log\cf_$p.out" }
Start-Sleep -Seconds 15
$out = foreach ($a in $apps.GetEnumerator()) { "$($a.Key): " + (Select-String -Path "$log\cf_$($a.Value).log" -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1).Matches.Value }
$out | Set-Content (Join-Path $PSScriptRoot 'public-urls.txt'); $out
