# Issue 35: the menu that the installer writes for someone who comes from 0.1.2, before the app is opened.
param([string]$new)
function Menu { @(Get-ChildItem 'HKCU:\Software\Classes\SystemFileAssociations\.mp4\shell' -ErrorAction SilentlyContinue | ForEach-Object { "$($_.GetValue(''))$($_.GetValue('MUIVerb'))" }) }
$bad = 0; $dir = "$env:APPDATA\com.dropcut.desktop"; $lists = @{}
$old = "$env:RUNNER_TEMP\012.exe"
gh release download v0.1.2 -R LucasHenriqueDiniz/dropcut --pattern '*setup.exe' --output $old; if (-not (Test-Path $old)) { throw 'no 0.1.2' }
Start-Process $old -ArgumentList '/S' -Wait
$p = Start-Process "$env:LOCALAPPDATA\DropCut\dropcut.exe" -PassThru; Start-Sleep 10; $p.CloseMainWindow() | Out-Null; Start-Sleep 3; if (-not $p.HasExited) { $p.Kill() }
"0.1.2: $(Menu)"; Get-ChildItem $dir | ForEach-Object Name; if (Test-Path "$dir\presets.json") { Get-Content "$dir\presets.json" -Raw }
New-Item -ItemType Directory -Force $dir | Out-Null
[IO.File]::WriteAllText("$dir\presets.json", '[{"id":"discord-free","label":"10 MB","targetMiB":10,"visible":true,"description":"Discord Free"},{"id":"discord-nitro","label":"50 MB","targetMiB":50,"visible":true,"description":"Nitro Basic"}]')
Start-Process $new -ArgumentList '/S' -Wait
$now = Menu; "new, never opened: $now"; Get-ChildItem 'HKCU:\Software\Classes\SystemFileAssociations\.mp4\shell' -Recurse | ForEach-Object { "  $($_.PSChildName) = $($_.GetValue(''))$($_.GetValue('MUIVerb'))" }
if ("$now" -match '\(20 MB\)') { 'PASSOU  o menu diz 20 MB sem abrir o programa' } else { 'FALHOU  o menu nao diz 20 MB'; $bad = 1 }
$p = Start-Process "$env:LOCALAPPDATA\DropCut\dropcut.exe" -PassThru; Start-Sleep 10; $open = -not $p.HasExited; $p.CloseMainWindow() | Out-Null; Start-Sleep 3
if ($open -and "$(Menu)" -eq "$now") { 'PASSOU  abre, e o menu continua igual' } else { "FALHOU  aberto=$open menu=$(Menu)"; $bad = 1 }
Get-Content "$dir\presets.json" -Raw
exit $bad
