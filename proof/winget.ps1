# winget.ps1: the files in winget\0.3.0, checked and used for real: install, list, remove, update from 0.2.3.
$ErrorActionPreference = "Continue"; $ProgressPreference = "SilentlyContinue"; $bad = 0; $m = "winget\0.3.0"; $id = "LucasHenriqueDiniz.DropCut"
function Check($ok, $name, $detail) { if (-not $ok) { $script:bad++ }; Write-Host "$(if ($ok) { 'PASS' } else { 'FAIL' })  ${name}: $detail" }
function Entry { Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*, HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\* -EA 0 | Where-Object DisplayName -like "DropCut*" }
# The build machine has an older winget, which does not know the 1.28 files.
$z = "$env:RUNNER_TEMP\wgnew"; New-Item -ItemType Directory -Force $z | Out-Null
gh release download v1.30.320 -R microsoft/winget-cli -D $z -p "Microsoft.DesktopAppInstaller_8wekyb3d8bbwe.msixbundle" -p "DesktopAppInstaller_Dependencies.zip" -p "*_License1.xml"
Expand-Archive "$z\DesktopAppInstaller_Dependencies.zip" "$z\d"
try { Add-AppxProvisionedPackage -Online -PackagePath (Get-Item "$z\*.msixbundle").FullName -DependencyPackagePath (Get-ChildItem "$z\d\x64\*.appx").FullName -LicensePath (Get-Item "$z\*License1.xml").FullName | Out-Null } catch { Write-Host "provision: $_" }
try { Add-AppxPackage (Get-Item "$z\*.msixbundle").FullName -DependencyPath (Get-ChildItem "$z\d\x64\*.appx").FullName -ForceApplicationShutdown } catch { Write-Host "install: $_" }
Write-Host "winget $(winget --version)"
$real = "$env:RUNNER_TEMP\real.exe"; $y = Get-Content "$m\$id.installer.yaml" -Raw; $url = [regex]::Match($y, "InstallerUrl: (\S+)").Groups[1].Value; $want = [regex]::Match($y, "InstallerSha256: (\S+)").Groups[1].Value
Invoke-WebRequest $url -OutFile $real; Check ((Get-FileHash $real).Hash -eq $want) "the file behind the link" "$((Get-Item $real).Length) bytes, $((Get-FileHash $real).Hash)"
$v = winget validate --manifest $m 2>&1 | Out-String; Check ($LASTEXITCODE -eq 0 -and $v -notmatch "arning") "validate" ($v.Trim() -replace "\s+", " ")
winget settings --enable LocalManifestFiles | Out-Null
# The usual downloader of winget waits forever on a build machine. This one is the plain one.
$cfg = "$env:LOCALAPPDATA\Packages\Microsoft.DesktopAppInstaller_8wekyb3d8bbwe\LocalState"; New-Item -ItemType Directory -Force $cfg | Out-Null; '{ "network": { "downloader": "wininet" } }' | Set-Content "$cfg\settings.json"
$out = "$env:RUNNER_TEMP\w.txt"; $q = Start-Process winget "install --manifest $m --silent --accept-package-agreements --accept-source-agreements --disable-interactivity --verbose-logs" -PassThru -NoNewWindow -RedirectStandardOutput $out; $null = $q.Handle
# A file tried from here carries the mark of the internet, so Windows asks about it. Answered like a person would, with a photo.
Add-Type -A System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes; $A = [Windows.Automation.AutomationElement]; New-Item -ItemType Directory -Force "$env:RUNNER_TEMP\shots" | Out-Null
function Photo($n) { $z = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $j = New-Object Drawing.Bitmap $z.Width, $z.Height; [Drawing.Graphics]::FromImage($j).CopyFromScreen(0, 0, 0, 0, $j.Size); $j.Save("$env:RUNNER_TEMP\shots\$n.png") }
function Press($name) { foreach ($n in 1..20) { $x = $A::RootElement.FindFirst([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.PropertyCondition $A::NameProperty, $name)); if ($x) { Write-Host "Windows asks: $name"; try { $x.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { $pt = $x.GetClickablePoint(); [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$pt.X), ([int]$pt.Y); Write-Host "no button pattern: $_" }; return $true }; if ($q.HasExited) { return $false }; Start-Sleep 1 }; Write-Host "no '$name' on the screen"; $false }
if (Press "More info") { Start-Sleep 2; Photo "1-aviso"; [void](Press "Run anyway"); Start-Sleep 2; Photo "2-depois" } else { Photo "1-nada" }
if (-not $q.WaitForExit(90000)) { Write-Host "still there"; Photo "3-parado"; $A::RootElement.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition) | ForEach-Object { "  window: $($_.Current.Name) / $($_.Current.ClassName)" } | Write-Host; exit 9 }
$c = $q.ExitCode; $i = Get-Content $out -Raw; Check ($c -eq 0) "install" "code $c"; if ($c) { Write-Host $i }
$e = Entry; $e | Select-Object PSChildName, DisplayName, DisplayVersion, Publisher, InstallLocation, UninstallString | Format-List | Out-String | Write-Host
Check ($e.DisplayVersion -eq "0.3.0") "Windows lists it" $e.DisplayVersion
Check (Test-Path "$env:LOCALAPPDATA\DropCut\*.exe") "files" ((Get-ChildItem "$env:LOCALAPPDATA\DropCut\*.exe").Name -join ", ")
Check (-not (Get-Process DropCut -EA 0)) "silent" "the app did not open by itself"
winget list DropCut --accept-source-agreements --disable-interactivity | Out-String | Write-Host
Write-Host "quiet uninstall text: '$((Entry).QuietUninstallString)'"
$u = winget uninstall --manifest $m --silent --accept-source-agreements --disable-interactivity 2>&1 | Out-String; Check ($LASTEXITCODE -eq 0) "winget uninstall" "code $LASTEXITCODE"; Start-Sleep 8; Photo "4-remover"
Get-Process | Where-Object { $_.MainWindowTitle -and $_.StartTime -gt (Get-Date).AddSeconds(-20) } | ForEach-Object { Write-Host "window left open: $($_.Name) '$($_.MainWindowTitle)'"; Stop-Process -Id $_.Id }
Start-Process "$env:LOCALAPPDATA\DropCut\uninstall.exe" /S; $w = [Diagnostics.Stopwatch]::StartNew(); while ((Entry) -and $w.Elapsed.TotalSeconds -lt 40) { Start-Sleep 1 }; Check (-not (Entry)) "removed by its own uninstaller, with /S" "after $([int]$w.Elapsed.TotalSeconds) s"; Start-Sleep 3
$old = "$env:RUNNER_TEMP\old.exe"; Invoke-WebRequest https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v0.2.3/DropCut_0.2.3_x64-setup.exe -OutFile $old -EA 0
if (Test-Path $old) { Start-Process $old /S -Wait; Check ((Entry).DisplayVersion -eq "0.2.3") "0.2.3 there" (Entry).DisplayVersion
  $q = Start-Process winget "install --manifest $m --silent --accept-package-agreements --accept-source-agreements --disable-interactivity" -PassThru -NoNewWindow -RedirectStandardOutput "$out.2"; $null = $q.Handle; if (Press "More info") { Start-Sleep 2; [void](Press "Run anyway") }; [void]$q.WaitForExit(90000); Start-Sleep 2; Check ((Entry).DisplayVersion -eq "0.3.0") "update from 0.2.3" "code $($q.ExitCode), $((Entry).DisplayVersion)" } else { Check $false "0.2.3" "not downloaded" }
exit $bad
