# Keeps a secure link from this PC to the live server (leads.peersglobal.com).
# The live site forwards its API requests through this link to Peers Leads (8810) and Peers AI (8811)
# running on this PC, so LinkedIn work still happens here in Chrome. Reconnects by itself if dropped.
$ErrorActionPreference = 'Continue'
$ssh = "$env:WINDIR\System32\OpenSSH\ssh.exe"
$key = "$env:USERPROFILE\.ssh\peers_oracle"
$server = 'ubuntu@129.203.64.231'
$log = Join-Path $PSScriptRoot 'database\server-link.log'

$mutex = New-Object System.Threading.Mutex($false, 'PeersLeads-ServerLink')
if (-not $mutex.WaitOne(0)) { exit 0 }   # already running

while ($true) {
    Add-Content $log "$(Get-Date -Format s) connecting"
    & $ssh -N -i $key `
        -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes `
        -o StrictHostKeyChecking=accept-new -o BatchMode=yes `
        -R 127.0.0.1:18810:127.0.0.1:8810 `
        -R 127.0.0.1:18811:127.0.0.1:8811 `
        $server 2>> $log
    Add-Content $log "$(Get-Date -Format s) link dropped, retrying in 10 s"
    Start-Sleep -Seconds 10
}
