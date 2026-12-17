# Checks (and with -Fix, repairs) this PC's setup for calling through Phone Link. Prints JSON.
param([switch]$Fix)
$audio = Join-Path $PSScriptRoot 'audio-default.ps1'
$ps = { param($a) powershell -NoProfile -ExecutionPolicy Bypass -File $audio @a 2>$null }

if ($Fix) {
  & $ps @('set', 'CABLE Output') | Out-Null
  $out = (& $ps @('get', '-Playback')) -join ''
  if ($out -match 'CABLE') {
    $real = (& $ps @('list', '-Playback')) | Where-Object { $_ -notmatch 'CABLE' } | Select-Object -First 1
    if ($real) { & $ps @('set', ($real -replace '\s+\{.*$', '' -replace '\s*\(.*$', ''), '-Playback') | Out-Null }
  }
}

$cable = [bool](Get-PnpDevice -FriendlyName '*VB-Audio Virtual Cable*' -ErrorAction SilentlyContinue | Where-Object Status -eq 'OK')
$mic = (& $ps @('get')) -join ''
$speaker = (& $ps @('get', '-Playback')) -join ''
$phoneLink = [bool](Get-Process -Name 'PhoneExperienceHost' -ErrorAction SilentlyContinue)
$dialPad = $false
if ($phoneLink) {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $AE = [System.Windows.Automation.AutomationElement]
  $c = New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'ButtonCall')
  $dialPad = [bool]$AE::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $c)
}
$py = $false
try { python -c "import sounddevice" 2>$null; $py = ($LASTEXITCODE -eq 0) } catch {}

[pscustomobject]@{
  phone_link = $phoneLink; calls_ready = $dialPad; cable = $cable
  mic = $mic; mic_ok = ($mic -match 'CABLE Output')
  speaker = $speaker; speaker_ok = ($speaker -and $speaker -notmatch 'CABLE')
  player = $py
} | ConvertTo-Json -Compress
