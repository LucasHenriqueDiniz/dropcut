# som.ps1 ver | mudo | devolver <true|false>     Muda só o "mudo" da saída padrão. Nunca o volume.
param([string]$o = "ver", [string]$como = "")
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int a(); int b(); int c(); int d(); int e(float x, ref Guid g); int f();
  int GetMasterVolumeLevelScalar(out float level);
  int h(); int i(); int j(); int k();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
  int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int context, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int a(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator { }
public static class Som {
  static IAudioEndpointVolume Get(int role) {
    IMMDevice device; object o; var id = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(((IMMDeviceEnumerator)new Enumerator()).GetDefaultAudioEndpoint(0, role, out device));
    Marshal.ThrowExceptionForHR(device.Activate(ref id, 23, IntPtr.Zero, out o));
    return (IAudioEndpointVolume)o;
  }
  public static bool Mudo(int role) { bool m; Marshal.ThrowExceptionForHR(Get(role).GetMute(out m)); return m; }
  public static void Por(int role, bool m) { var g = Guid.Empty; Marshal.ThrowExceptionForHR(Get(role).SetMute(m, ref g)); }
}
'@
if ($o -eq "mudo") { 0..2 | ForEach-Object { [Som]::Por($_, $true) } }
if ($o -eq "devolver") { 0..2 | ForEach-Object { [Som]::Por($_, $como -eq "true") } }
"mudo: " + ((0..2 | ForEach-Object { [Som]::Mudo($_) }) -join " ")
