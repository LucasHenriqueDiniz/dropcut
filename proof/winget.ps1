# winget.ps1: the files in winget\0.3.0, checked and used for real: install, list, remove, update from 0.2.3.
$ErrorActionPreference = "Continue"; $ProgressPreference = "SilentlyContinue"; $bad = 0; $m = "winget\0.3.0"; $id = "LucasHenriqueDiniz.DropCut"
function Check($ok, $name, $detail) { if (-not $ok) { $script:bad++ }; Write-Host "$(if ($ok) { 'PASS' } else { 'FAIL' })  ${name}: $detail" }
function Entry { Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*, HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\* -EA 0 | Where-Object DisplayName -like "DropCut*" }
winget --version
$v = winget validate --manifest $m 2>&1 | Out-String; Check ($LASTEXITCODE -eq 0 -and $v -notmatch "arning") "validate" ($v.Trim() -replace "\s+", " ")
winget settings --enable LocalManifestFiles | Out-Null
# The usual downloader of winget waits forever on a build machine. This one is the plain one.
$cfg = "$env:LOCALAPPDATA\Packages\Microsoft.DesktopAppInstaller_8wekyb3d8bbwe\LocalState"; New-Item -ItemType Directory -Force $cfg | Out-Null; '{ "network": { "downloader": "wininet" } }' | Set-Content "$cfg\settings.json"
$out = "$env:RUNNER_TEMP\w.txt"; $q = Start-Process winget "install --manifest $m --silent --accept-package-agreements --accept-source-agreements --disable-interactivity --verbose-logs" -PassThru -NoNewWindow -RedirectStandardOutput $out; $null = $q.Handle
if (-not $q.WaitForExit(100000)) { Write-Host "still there after 100 s"; Get-Content $out -Tail 5; Get-ChildItem "$cfg\DiagOutputDir" | Sort-Object LastWriteTime | Select-Object -Last 1 | Get-Content -Tail 45; Get-Process | Where-Object StartTime -gt (Get-Date).AddMinutes(-3) | Select-Object Id, Name, MainWindowTitle | Format-Table | Out-String | Write-Host; exit 9 }
$c = $q.ExitCode; $i = Get-Content $out -Raw; Check ($c -eq 0) "install" "code $c"; if ($c) { Write-Host $i }
$e = Entry; $e | Select-Object PSChildName, DisplayName, DisplayVersion, Publisher, InstallLocation, UninstallString | Format-List | Out-String | Write-Host
Check ($e.DisplayVersion -eq "0.3.0") "Windows lists it" $e.DisplayVersion
Check (Test-Path "$env:LOCALAPPDATA\DropCut\*.exe") "files" ((Get-ChildItem "$env:LOCALAPPDATA\DropCut\*.exe").Name -join ", ")
Check (-not (Get-Process DropCut -EA 0)) "silent" "the app did not open by itself"
winget list DropCut --accept-source-agreements --disable-interactivity | Out-String | Write-Host
$u = winget uninstall --manifest $m --silent --accept-source-agreements --disable-interactivity 2>&1 | Out-String; Check ($LASTEXITCODE -eq 0) "uninstall" "code $LASTEXITCODE"; Start-Sleep 4
Check (-not (Entry)) "gone from Windows" "$((Entry).DisplayVersion)"
$old = "$env:RUNNER_TEMP\old.exe"; Invoke-WebRequest https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v0.2.3/DropCut_0.2.3_x64-setup.exe -OutFile $old -EA 0
if (Test-Path $old) { Start-Process $old /S -Wait; Check ((Entry).DisplayVersion -eq "0.2.3") "0.2.3 there" (Entry).DisplayVersion
  winget install --manifest $m --silent --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null; Check ((Entry).DisplayVersion -eq "0.3.0") "update from 0.2.3" "code $LASTEXITCODE, $((Entry).DisplayVersion)" } else { Check $false "0.2.3" "not downloaded" }
exit $bad
