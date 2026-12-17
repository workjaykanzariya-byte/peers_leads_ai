# Controls Windows Phone Link on this PC for Peers AI's Phone Link calls.
#   phonelink.ps1 dial 9876543210   -> types the number on Phone Link's dial pad and presses Call
#   phonelink.ps1 hangup            -> presses Phone Link's end-call button
#   phonelink.ps1 state             -> prints "in_call" or "idle"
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
function Get-EndButtons {
  Get-Buttons | Where-Object { $_.Current.Name -match '^(End call|End|Hang up|Hangup|Decline)$' -or $_.Current.AutomationId -match 'EndCall|HangUp|Hangup|Decline' }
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
    try { $call.SetFocus() } catch {}
    Start-Sleep -Milliseconds 300
    [System.Windows.Forms.SendKeys]::SendWait(' ')
    Start-Sleep -Milliseconds 1500
    if (-not @(Get-EndButtons).Count) { try { Invoke-El $call } catch {} }
    # The agent needs the call's sound on this PC: if Phone Link put it on the phone, move it to the PC.
    for ($i = 0; $i -lt 10; $i++) {
      Start-Sleep -Milliseconds 700
      $t = @(Get-Buttons) | Where-Object { $_.Current.AutomationId -eq 'TransferButton' } | Select-Object -First 1
      if ($t) {
        if ($t.Current.Name -match 'to PC') {
          Click-El $t; Start-Sleep -Milliseconds 1500
          # Phone Link may ask to confirm with a second "Transfer call to PC" button.
          $ok = @(Get-Buttons) | Where-Object { $_.Current.Name -match '^Transfer call to PC$' } | Select-Object -First 1
          if ($ok) { Click-El $ok; Start-Sleep -Milliseconds 1500 }
        }
        break
      }
    }
    if (-not @(Get-EndButtons).Count) { Start-Sleep -Seconds 2 }
    if (-not @(Get-EndButtons).Count) { Write-Output "error: pressed Call but Phone Link did not start the call"; exit 1 }
    Write-Output "dialing $n"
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
