# Controls Windows Phone Link on this PC for Peers AI's Phone Link calls.
#   phonelink.ps1 dial 9876543210   -> types the number on Phone Link's dial pad and presses Call
#   phonelink.ps1 hangup            -> presses Phone Link's end-call button
#   phonelink.ps1 state             -> prints "in_call" or "idle"
#   phonelink.ps1 watch           -> keeps running; moves every new call to this PC (you can move it back by hand)
#   phonelink.ps1 dump              -> lists Phone Link's buttons (for troubleshooting)
param([string]$Action, [string]$Number)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$True_ = [System.Windows.Automation.Condition]::TrueCondition
$BtnType = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)

function Get-Windows { $AE::RootElement.FindAll($TS::Children, $True_) | Where-Object { $_.Current.Name -match 'Phone Link|Call' } }
function Get-Buttons { foreach ($w in Get-Windows) { $w.FindAll($TS::Descendants, $BtnType) } }
function Invoke-El($el) { $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
# A real mouse click on an element (some Phone Link buttons ignore programmatic presses).
Add-Type -Namespace PL -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, System.UIntPtr e);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, System.UIntPtr e);
'@ -ReferencedAssemblies System.Drawing
function Click-El($el) {
  $r = $el.Current.BoundingRectangle
  $old = New-Object System.Drawing.Point; [PL.Mouse]::GetCursorPos([ref]$old) | Out-Null
  [PL.Mouse]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) | Out-Null
  Start-Sleep -Milliseconds 120
  [PL.Mouse]::mouse_event(0x0002, 0, 0, 0, [System.UIntPtr]::Zero); Start-Sleep -Milliseconds 60
  [PL.Mouse]::mouse_event(0x0004, 0, 0, 0, [System.UIntPtr]::Zero)
  Start-Sleep -Milliseconds 120
  [PL.Mouse]::SetCursorPos($old.X, $old.Y) | Out-Null
}
# Keys typed by Peers AI go to the window in front, so bring Phone Link to the front first
# (while you are in the browser, Windows would otherwise send them to the browser).
function Show-PhoneLink {
  $w = Get-Windows | Where-Object { $_.Current.Name -eq 'Phone Link' } | Select-Object -First 1
  if (-not $w) { return }
  try { $w.SetFocus() } catch {}
  [PL.Mouse]::SetForegroundWindow([System.IntPtr]$w.Current.NativeWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 300
}
function Get-EndButtons {
  Get-Buttons | Where-Object { $_.Current.Name -match '^(End call|End|Hang up|Hangup|Decline)$' -or $_.Current.AutomationId -match 'EndCall|HangUp|Hangup|Decline' }
}

function Move-ToPC([int]$seconds) {
  $start = Get-Date; $until = $start.AddSeconds($seconds)
  while ((Get-Date) -lt $until) {
    $t = @(Get-Buttons) | Where-Object { $_.Current.AutomationId -eq 'TransferButton' } | Select-Object -First 1
    if (-not $t) { if (-not @(Get-EndButtons).Count -and (Get-Date) -gt $start.AddSeconds(8)) { return 'no call' }; Start-Sleep -Milliseconds 700; continue }
    if ($t.Current.Name -notmatch 'to PC') { return 'on PC' }
    # Press it directly (works even if the window is on another screen or covered), and also click it with the mouse.
    try { $t.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { Click-El $t }
    Start-Sleep -Milliseconds 1200
    $ok = @(Get-Buttons) | Where-Object { $_.Current.Name -match '^Transfer call to PC$' } | Select-Object -First 1
    if ($ok) { try { $ok.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { Click-El $ok } }
    Start-Sleep -Milliseconds 1800
  }
  return 'still on phone'
}

switch ($Action) {
  'dial' {
    $n = ($Number -replace '[^0-9]', '')
    if ($n.Length -eq 12 -and $n.StartsWith('91')) { $n = $n.Substring(2) }   # Indian SIM: dial the 10 digits
    if (-not $n) { Write-Output 'error: no number'; exit 1 }
    if (-not (Get-Windows)) { Start-Process 'explorer.exe' 'shell:AppsFolder\Microsoft.YourPhone_8wekyb3d8bbwe!App'; Start-Sleep -Seconds 5 }
    # Phone Link only places the call when its window is not minimized.
    foreach ($w in Get-Windows) {
      try { $wp = $w.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern); if ($wp.Current.WindowVisualState -ne 'Normal') { $wp.SetWindowVisualState('Normal'); Start-Sleep -Milliseconds 800 } } catch {}
    }
    # Make sure the Calls tab (with the dial pad) is open.
    if (-not (@(Get-Buttons) | Where-Object { $_.Current.AutomationId -eq 'ButtonCall' })) {
      foreach ($w in Get-Windows) {
        $tab = $w.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'CallingNodeAutomationId')))
        if ($tab) { try { $tab.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select() } catch {}; Start-Sleep -Seconds 2 }
      }
    }
    $buttons = @(Get-Buttons)
    $call = $buttons | Where-Object { $_.Current.AutomationId -eq 'ButtonCall' } | Select-Object -First 1
    if (-not $call) { Write-Output 'error: open the Calls tab in Phone Link (dial pad not found)'; exit 1 }
    # Phone Link's keys only react to the keyboard: focus the dial pad, clear it, type the number.
    Add-Type -AssemblyName System.Windows.Forms
    $key = $buttons | Where-Object { $_.Current.AutomationId -eq 'Button1' } | Select-Object -First 1
    # Type one digit at a time (fast typing drops digits), and retry the whole number up to 3 times.
    $read = { ($AE::RootElement.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'ButtonCall')))).Current.Name -replace '[^0-9]', '' }
    $shown = ''
    for ($try = 0; $try -lt 3; $try++) {
      Show-PhoneLink
      try { $key.SetFocus() } catch {}
      Start-Sleep -Milliseconds 400
      [System.Windows.Forms.SendKeys]::SendWait('{BACKSPACE 20}')
      Start-Sleep -Milliseconds 300
      foreach ($c in $n.ToCharArray()) { [System.Windows.Forms.SendKeys]::SendWait([string]$c); Start-Sleep -Milliseconds 120 }
      for ($i = 0; $i -lt 5; $i++) {
        Start-Sleep -Milliseconds 400
        $shown = & $read
        if ($shown.EndsWith($n)) { break }
      }
      if ($shown.EndsWith($n)) { break }
    }
    if (-not $shown.EndsWith($n)) { Write-Output "error: Phone Link is ready to dial [$shown], not $n"; exit 1 }
    Start-Sleep -Milliseconds 400
    # Press Call from the keyboard (focus the Call button, press Space); a click is the fallback.
    Show-PhoneLink
    try { $call.SetFocus() } catch {}
    Start-Sleep -Milliseconds 300
    [System.Windows.Forms.SendKeys]::SendWait(' ')
    # Wait for the call screen; if it does not come, press Call directly, then with the mouse.
    $started = { for ($i = 0; $i -lt 8; $i++) { if (@(Get-EndButtons).Count) { return $true }; Start-Sleep -Milliseconds 500 }; return $false }
    if (-not (& $started)) { try { Invoke-El $call } catch {} }
    if (-not (& $started)) { Show-PhoneLink; Click-El $call; & $started | Out-Null }
    # The agent needs the call's sound on this PC: if Phone Link put it on the phone, move it to the PC.
    # The "watch" helper does this for every call; only without it, try here (Phone Link ignores the press while still connecting).
    $helper = $null
    if (-not [System.Threading.Mutex]::TryOpenExisting('PeersAI-PhoneLink-Watch', [ref]$helper)) { Move-ToPC 15 }
    if (-not @(Get-EndButtons).Count) { Start-Sleep -Seconds 2 }
    if (-not @(Get-EndButtons).Count) { Write-Output "error: pressed Call but Phone Link did not start the call"; exit 1 }
    Write-Output "dialing $n"
  }
  'transfer' { Write-Output (Move-ToPC 25) }
  'watch' {
    # Runs in the background: every call (made or received) is moved to this PC once, when it starts.
    # If you then move it back to the mobile by hand, it stays there.
    $m = New-Object System.Threading.Mutex($false, 'PeersAI-PhoneLink-Watch'); if (-not $m.WaitOne(0)) { exit 0 }
    # What happened in each call is written to watch.log, to see why a call did not move.
    $log = Join-Path $PSScriptRoot 'watch.log'
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 500kb) { Remove-Item $log }
    $say = { param($x) try { Add-Content -Path $log -Encoding utf8 -Value ('{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $x) } catch {} }
    & $say 'helper started'
    $start = $null; $gone = 0; $was = ''; $onPC = $false; $back = 0; $next = Get-Date
    while ($true) {
      try {
        $all = @(Get-Buttons)
        $t = $all | Where-Object { $_.Current.AutomationId -eq 'TransferButton' } | Select-Object -First 1
        if (-not $t -and -not @(Get-EndButtons).Count) {
          if ($start -and ++$gone -ge 4) { & $say 'call ended'; $start = $null }
          Start-Sleep -Milliseconds $(if ($start) { 500 } else { 1200 }); continue
        }
        $gone = 0
        if (-not $start) { $start = Get-Date; $was = ''; $onPC = $false; $back = 0; $next = Get-Date; & $say 'call started' }
        $name = if ($t) { $t.Current.Name } else { 'no transfer button yet' }
        $secs = [int]((Get-Date) - $start).TotalSeconds
        if ($name -ne $was) { & $say "$secs s: button says [$name]"; $was = $name }
        if ($t -and $name -match 'to PC') {
          if ($onPC) { $onPC = $false; $back++; & $say "$secs s: the call went back to the mobile ($back)" }
          # Phone Link ignores the press until the call is connected, and the phone can take the sound back when the person answers.
          # So press again, with time between presses (a second press too soon would send it back). After 90 s, a move back by hand stays.
          if ((Get-Date) -ge $next -and ($back -eq 0 -or ($secs -lt 90 -and $back -le 4))) {
            try { $t.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); & $say "$secs s: pressed Transfer to PC" } catch { Click-El $t; & $say "$secs s: clicked Transfer to PC" }
            $next = (Get-Date).AddSeconds(5)
          }
          $ok = @(Get-Buttons) | Where-Object { $_.Current.Name -match '^Transfer call to PC$' -and $_.Current.AutomationId -ne 'TransferButton' } | Select-Object -First 1
          if ($ok) { try { Invoke-El $ok } catch { Click-El $ok }; & $say "$secs s: confirmed the transfer" }
        } elseif ($t -and $name -match 'to phone|to mobile|to device') { $onPC = $true }
      } catch { & $say "problem: $($_.Exception.Message)" }
      Start-Sleep -Milliseconds 600
    }
  }
  'hangup' {
    $b = @(Get-EndButtons) | Select-Object -First 1
    if (-not $b) { Write-Output 'no call'; exit 0 }
    Invoke-El $b
    Write-Output 'hung up'
  }
  'state' {
    if (@(Get-EndButtons).Count) { Write-Output 'in_call' } else { Write-Output 'idle' }
  }
  'dump' {
    foreach ($w in Get-Windows) { "WINDOW [$($w.Current.Name)]"; foreach ($b in $w.FindAll($TS::Descendants, $BtnType)) { "  [$($b.Current.Name)] id=$($b.Current.AutomationId)" } }
  }
  default { Write-Output 'usage: phonelink.ps1 dial <number> | hangup | state | dump'; exit 1 }
}
