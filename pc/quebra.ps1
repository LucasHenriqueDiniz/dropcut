# quebra.ps1 [-volta | -dll <arquivo>]    SO EM MAQUINA DO GITHUB: faz as janelas de arquivo do Windows falharem, como fica quando um programa que as trocava some. -volta conserta.
param([switch]$volta, [string]$dll = "C:\nao-existe\dialog.dll")
if (-not $env:GITHUB_ACTIONS) { throw "So no GitHub." }
$ErrorActionPreference = "Stop"
Add-Type -Namespace N -Name T -MemberDefinition '[DllImport("ntdll.dll")] public static extern int RtlAdjustPrivilege(int p, bool on, bool thread, out bool was);'
$was = $false; foreach ($p in 9, 18) { [void][N.T]::RtlAdjustPrivilege($p, $true, $false, [ref]$was) }
$admins = New-Object Security.Principal.SecurityIdentifier "S-1-5-32-544"
foreach ($id in "{C0B4E2F3-BA21-4773-8DBA-335EC946EB8B}", "{DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7}") {
  $path = "SOFTWARE\Classes\CLSID\$id\InProcServer32"; $root = [Microsoft.Win32.Registry]::LocalMachine
  $k = $root.OpenSubKey($path, "ReadWriteSubTree", "TakeOwnership"); $acl = $k.GetAccessControl("None"); $acl.SetOwner($admins); $k.SetAccessControl($acl); $k.Close()
  $k = $root.OpenSubKey($path, "ReadWriteSubTree", "ChangePermissions"); $acl = $k.GetAccessControl(); $acl.SetAccessRule((New-Object Security.AccessControl.RegistryAccessRule $admins, "FullControl", "Allow")); $k.SetAccessControl($acl); $k.Close()
  $k = $root.OpenSubKey($path, $true); $k.SetValue("", $(if ($volta) { "%SystemRoot%\System32\comdlg32.dll" } else { $dll }), "ExpandString"); "$id = $($k.GetValue(''))"; $k.Close()
}
