# devolver.ps1 <pasta>     Deixa o DropCut como guardar.ps1 encontrou, e prova.
param([Parameter(Mandatory)][string]$pasta)
$ErrorActionPreference = "Stop"
$estado = Get-Content "$pasta\estado.json" -Raw | ConvertFrom-Json
$bin = "$env:LOCALAPPDATA\DropCut"
function Desinstala {
  if (Test-Path "$bin\uninstall.exe") {
    Start-Process "$bin\uninstall.exe" -ArgumentList "/S" -Wait
    for ($i = 0; $i -lt 60 -and (Test-Path "$bin\dropcut.exe"); $i++) { Start-Sleep 1 }
    Start-Sleep 2
  }
}
if (@(Get-Process dropcut -ErrorAction SilentlyContinue).Count) { throw "Ha um DropCut aberto. Feche os que voce abriu, pelo numero, e rode de novo." }
Desinstala
if ($estado.instalado -and -not $estado.msi) {
  $setup = "$pasta\DropCut_$($estado.versao)_x64-setup.exe"
  if (-not (Test-Path $setup)) { Invoke-WebRequest "https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v$($estado.versao)/DropCut_$($estado.versao)_x64-setup.exe" -OutFile $setup -UseBasicParsing }
  Start-Process $setup -ArgumentList "/S" -Wait; Start-Sleep 3
}
# O instalador silencioso cria atalho na area de trabalho mesmo para quem nao tinha.
$lugares = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs", [Environment]::GetFolderPath("Desktop")
Get-ChildItem $lugares -Recurse -Filter "DropCut*.lnk" -ErrorAction SilentlyContinue | Where-Object { @($estado.atalhos) -notcontains $_.FullName } | ForEach-Object { Remove-Item $_.FullName -Force }
$n = 0; foreach ($a in @($estado.atalhos)) { if ($a) { Copy-Item "$pasta\atalhos\$n.lnk" $a -Force; $n++ } }
if (Test-Path "HKCU:\Software\dropcut") { Remove-Item "HKCU:\Software\dropcut" -Recurse -Force }
if ($estado.marca) { cmd /c "reg import `"$pasta\marca.reg`" 2>nul" | Out-Null }
Get-ChildItem $env:TEMP -Filter "dropcut-*" -ErrorAction SilentlyContinue | Where-Object { @($estado.temporarios) -notcontains $_.Name } | ForEach-Object { Remove-Item $_.FullName -Recurse -Force }
foreach ($par in @("$env:APPDATA\com.dropcut.desktop", "roaming", $estado.roaming), @("$env:LOCALAPPDATA\com.dropcut.desktop", "local", $estado.local)) {
  if (Test-Path $par[0]) { Remove-Item $par[0] -Recurse -Force }
  if ($par[2]) { Copy-Item "$pasta\$($par[1])" $par[0] -Recurse -Force }
}
$raiz = "HKCU:\Software\Classes\SystemFileAssociations"
Get-ChildItem $raiz -ErrorAction SilentlyContinue | ForEach-Object { Get-ChildItem "$($_.PSPath)\shell" -ErrorAction SilentlyContinue } | Where-Object PSChildName -match "^(DropCut\.|ClipShrink\.)" | ForEach-Object { Remove-Item $_.PSPath -Recurse -Force }
if ($estado.menu) {
  cmd /c "reg import `"$pasta\menu.reg`" 2>nul" | Out-Null
  # Chaves vazias que o programa criou e que nao existiam: saem, da mais funda para a mais rasa.
  $antes = @(Select-String -Path "$pasta\menu.reg" -Pattern "^\[(.+)\]$" -Encoding Unicode | ForEach-Object { $_.Matches[0].Groups[1].Value })
  Get-ChildItem $raiz -Recurse | Sort-Object { $_.Name.Length } -Descending | Where-Object { $antes -notcontains $_.Name } | ForEach-Object {
    $k = Get-Item $_.PSPath; if (-not $k.SubKeyCount -and -not $k.ValueCount) { Remove-Item $k.PSPath -Force }
  }
  reg export "HKCU\Software\Classes\SystemFileAssociations" "$pasta\menu-depois.reg" /y | Out-Null
  $igual = (Get-FileHash "$pasta\menu.reg").Hash -eq (Get-FileHash "$pasta\menu-depois.reg").Hash
  "menu do botao direito igual ao de antes: $igual"
}
else { if ((Test-Path $raiz) -and -not (Get-ChildItem $raiz -Recurse | Where-Object ValueCount)) { Remove-Item $raiz -Recurse -Force }; "menu do botao direito nao existia; agora existe: $(Test-Path $raiz)" }
$iguais = @(Get-ChildItem $lugares -Recurse -Filter "DropCut*.lnk" -ErrorAction SilentlyContinue | ForEach-Object FullName)
"atalhos iguais aos de antes: $((@($estado.atalhos | Where-Object { $_ } | Sort-Object) -join '|') -eq (@($iguais | Sort-Object) -join '|')) ($($iguais.Count))"
$agora = @(Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue | Where-Object DisplayName -eq "DropCut").DisplayVersion
"instalado antes: $($estado.instalado) $($estado.versao); agora: $(Test-Path "$bin\dropcut.exe") $agora"
foreach ($par in @("$env:APPDATA\com.dropcut.desktop", "roaming"), @("$env:LOCALAPPDATA\com.dropcut.desktop", "local")) {
  $soma = { param($p) if (Test-Path $p) { (Get-ChildItem $p -Recurse -File | Sort-Object FullName | ForEach-Object { $_.FullName.Substring($p.Length) + (Get-FileHash $_.FullName).Hash }) -join "|" } else { "nao existe" } }
  "pasta $($par[1]) igual a de antes: $((& $soma $par[0]) -eq (& $soma "$pasta\$($par[1])"))"
}
