# Sets a Windows default sound device for all roles (console, multimedia, communications).
#   audio-default.ps1 list
#   audio-default.ps1 set "CABLE Output"        (a recording device)
#   audio-default.ps1 set "Speaker" -Playback   (a playback device)
#   audio-default.ps1 get [-Playback]            (name of the current default)
param([string]$Action = 'list', [string]$Name, [switch]$Playback)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig {
  int GetMixFormat(); int GetDeviceFormat(); int ResetDeviceFormat(); int SetDeviceFormat(); int GetProcessingPeriod(); int SetProcessingPeriod();
  int GetShareMode(); int SetShareMode(); int GetPropertyValue(); int SetPropertyValue();
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
  int SetEndpointVisibility();
}
[ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigClient {}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(); int OpenPropertyStore(); [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int EnumAudioEndpoints(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
public static class PeersAudio {
  public static string GetDefault(int flow) {
    var e = (IMMDeviceEnumerator)new MMDeviceEnumerator(); IMMDevice d; string id = "";
    if (e.GetDefaultAudioEndpoint(flow, 2, out d) == 0) d.GetId(out id); return id;
  }
  public static int SetDefault(string id) {
    var p = (IPolicyConfig)new PolicyConfigClient();
    int r = 0; for (int role = 0; role < 3; role++) r |= p.SetDefaultEndpoint(id, role); return r;
  }
}
'@
$flow = if ($Playback) { 'Render' } else { 'Capture' }
$devs = Get-ChildItem "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\$flow" | ForEach-Object {
  $state = (Get-ItemProperty $_.PSPath).DeviceState
  $props = Get-ItemProperty "$($_.PSPath)\Properties" -ErrorAction SilentlyContinue
  $label = $props.'{a45c254e-df1c-4efd-8020-67d146a850e0},2'
  $iface = $props.'{b3f8fa53-0004-438e-9003-51a46e139bfc},6'
  [pscustomobject]@{ Id = "{0.0.$(if ($Playback) {'0'} else {'1'}).00000000}.$($_.PSChildName)"; Name = "$label ($iface)"; Active = ($state -eq 1) }
}
if ($Action -eq 'get') { $id = [PeersAudio]::GetDefault($(if ($Playback) { 0 } else { 1 })); ($devs | Where-Object Id -eq $id | Select-Object -First 1).Name; exit }
if ($Action -eq 'list') { $devs | Where-Object Active | ForEach-Object { "$($_.Name)  $($_.Id)" }; exit }
$d = $devs | Where-Object { $_.Active -and $_.Name -like "*$Name*" } | Select-Object -First 1
if (-not $d) { "not found: $Name"; exit 1 }
$r = [PeersAudio]::SetDefault($d.Id)
if ($r -eq 0) { "default $flow device: $($d.Name)" } else { "failed: $r"; exit 1 }
