# guardar.ps1 <pasta>     Anota como o DropCut está neste PC, antes de qualquer teste.
param([Parameter(Mandatory)][string]$pasta)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $pasta | Out-Null
$bin = "$env:LOCALAPPDATA\DropCut"
$aberto = @(Get-Process dropcut -ErrorAction SilentlyContinue)
if ($aberto.Count) { throw "O DropCut esta aberto (processo $($aberto.Id -join ', ')). Pare aqui: pode ser do Lucas." }
$uninstall = @(Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*", "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue | Where-Object DisplayName -eq "DropCut")
$estado = [ordered]@{
  instalado = Test-Path "$bin\dropcut.exe"
  versao    = "$($uninstall.DisplayVersion)"
  registro  = "$($uninstall.PSPath)"
  msi       = [bool]($uninstall | Where-Object { $_.PSChildName -like "{*}" })
  roaming   = Test-Path "$env:APPDATA\com.dropcut.desktop"
  local     = Test-Path "$env:LOCALAPPDATA\com.dropcut.desktop"
  menu      = Test-Path "HKCU:\Software\Classes\SystemFileAssociations"
  marca     = Test-Path "HKCU:\Software\dropcut"
  fixado    = @(Get-ChildItem "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned" -Recurse -Filter "DropCut*.lnk" -ErrorAction SilentlyContinue | ForEach-Object FullName)
  atalhos   = @(Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs", ([Environment]::GetFolderPath("Desktop")) -Recurse -Filter "DropCut*.lnk" -ErrorAction SilentlyContinue | ForEach-Object FullName)
}
if ($estado.roaming) { Copy-Item "$env:APPDATA\com.dropcut.desktop" "$pasta\roaming" -Recurse -Force }
if ($estado.local) { Copy-Item "$env:LOCALAPPDATA\com.dropcut.desktop" "$pasta\local" -Recurse -Force }
if ($estado.menu) { reg export "HKCU\Software\Classes\SystemFileAssociations" "$pasta\menu.reg" /y | Out-Null }
if ($estado.marca) { reg export "HKCU\Software\dropcut" "$pasta\marca.reg" /y | Out-Null }
New-Item -ItemType Directory -Force "$pasta\atalhos" | Out-Null
$n = 0; foreach ($a in $estado.atalhos) { Copy-Item $a "$pasta\atalhos\$n.lnk"; $n++ }
$estado.temporarios = @(Get-ChildItem $env:TEMP -Filter "dropcut-*" -ErrorAction SilentlyContinue | ForEach-Object Name)
$estado | ConvertTo-Json | Set-Content "$pasta\estado.json" -Encoding UTF8
Get-Content "$pasta\estado.json"
