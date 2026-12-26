# brake.ps1 <seconds> <kbps> <height> <pt-BR|en>: the steps of the page, done in the window of HandBrake, with a photo of each tab.
param([int]$seconds, [int]$kbps, [string]$limit, [string]$lang)
Add-Type -A System.IO.Compression.FileSystem; $ErrorActionPreference = "Continue"; $ProgressPreference = "SilentlyContinue"; $bad = 0; $out = "$env:RUNNER_TEMP\out"; $d = "$env:RUNNER_TEMP\hb"; mkdir $out, $d, C:\Videos -Force | Out-Null
$t0 = Get-Date; function Say($x) { Write-Host "$([int]((Get-Date) - $t0).TotalSeconds)s $x" }
function Check($ok, $name, $detail) { if (-not $ok) { $script:bad++ }; Write-Host "$(if ($ok) { 'PASS' } else { 'FAIL' })  ${name}: $detail" }
$pt = $lang -eq "pt-BR"
$L = if ($pt) { @{ video = "Vídeo"; size = "Dimensões"; avg = "Taxa de Bits Média (kbps):"; multi = "Codificação multipassos"; start = "Iniciar Conversão"; clip = "capivara no skate" } } else { @{ video = "Video"; size = "Dimensions"; avg = "Avg Bitrate (kbps):"; multi = "Multi-Pass Encoding"; start = "Start Encode"; clip = "capybara skating" } }
$base = "https://github.com/HandBrake/HandBrake/releases/download/1.12.0"
Invoke-WebRequest "$base/HandBrake-1.12.0-x86_64-Win_GUI.zip" -OutFile "$d\g.zip"
Check ((Get-FileHash "$d\g.zip").Hash -eq "435b2ade519e2229fc1cc2268c8440578b4324d7d1a9ab3caf29749719a95c9f") "HandBrake" "the file GitHub lists"
Say "opening"; [IO.Compression.ZipFile]::ExtractToDirectory("$d\g.zip", "$d\g"); Say "opened"; $exe = (Get-ChildItem "$d\g" -Recurse -Filter HandBrake.exe | Select-Object -First 1).FullName
Say "signed: $((Get-AuthenticodeSignature $exe).Status) $((Get-AuthenticodeSignature $exe).SignerCertificate.Subject)"
Invoke-WebRequest https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v0.3.0/DropCut-setup.exe -OutFile "$d\dc.exe"; Say "installer here"; $i = Start-Process "$d\dc.exe" /S -PassThru; [void]$i.WaitForExit(90000); Say "installed: $($i.HasExited)"; $ff = "$env:LOCALAPPDATA\DropCut\ffmpeg.exe"; $fp = "$env:LOCALAPPDATA\DropCut\ffprobe.exe"
$in = "C:\Videos\$($L.clip).mp4"; $done = "C:\Videos\$($L.clip) 20 MB.mp4"
# Grain and movement over the whole picture: harder to squeeze than a recorded game.
$null | & $ff -nostdin -v error -y -f lavfi -i "testsrc2=s=1920x1080:r=30,noise=alls=10:allf=t" -f lavfi -i "sine=440:r=48000" -t $seconds -c:v libx264 -preset ultrafast -crf 26 -pix_fmt yuv420p -c:a aac -b:a 160k $in
Say "clip: $([math]::Round((Get-Item $in).Length / 1MB)) MB"
mkdir "$env:APPDATA\HandBrake" -Force | Out-Null; @{ UiLanguage = $(if ($pt) { "pt-BR" } else { "en" }); HandBrakeRunCounter = 5; updateStatus = $false; AppThemeMode = 2 } | ConvertTo-Json | Set-Content "$env:APPDATA\HandBrake\settings.json" -Encoding utf8
Add-Type -A System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type 'using System; using System.Runtime.InteropServices; public static class U { public struct R { public int L, T, X, B; } [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c); [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int q, bool r); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int s); [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, int p, IntPtr v, uint f); }'
[void][U]::SetThreadDpiAwarenessContext([IntPtr](-4)); Set-DisplayResolution -Width 1920 -Height 1080 -Force -EA 0; Start-Sleep 2; [void][U]::SystemParametersInfo(0x009F, 2, [IntPtr]::Zero, 1); Start-Sleep 2
$A = [Windows.Automation.AutomationElement]; $T = [Windows.Automation.TreeScope]::Descendants; $C = [Windows.Automation.ControlType]
function Prop($p, $v) { New-Object Windows.Automation.PropertyCondition $p, $v }
function One($type, $name) { $q = New-Object Windows.Automation.AndCondition (Prop $A::ControlTypeProperty $type), (Prop $A::NameProperty $name); foreach ($n in 1..40) { $f = $win.FindFirst($T, $q); if ($f) { return $f }; Start-Sleep -Milliseconds 250 }; Write-Host "  not there: $name" }
function Shot($n) { $r = New-Object U+R; [void][U]::DwmGetWindowAttribute($p.MainWindowHandle, 9, [ref]$r, 16); $b = New-Object Drawing.Bitmap ($r.X - $r.L), ($r.B - $r.T); [Drawing.Graphics]::FromImage($b).CopyFromScreen($r.L, $r.T, 0, 0, $b.Size); $b.Save("$out\$lang-$n.png") }
Say "opening HandBrake"; $p = Start-Process $exe "`"$in`"" -PassThru; foreach ($n in 1..60) { Start-Sleep 1; $p.Refresh(); if ($p.MainWindowHandle -ne 0) { break } }; Start-Sleep 12; $p.Refresh()
[void][U]::MoveWindow($p.MainWindowHandle, 30, 10, 1640, 1000, $true); [void][U]::SetForegroundWindow($p.MainWindowHandle); Start-Sleep 1; $win = $A::FromHandle($p.MainWindowHandle); Say "window: $($p.MainWindowTitle)"; Shot "0-open"
$tab = One $C::TabItem $L.size; $tab.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep 2
$found = $false
foreach ($box in $win.FindAll($T, (Prop $A::ControlTypeProperty $C::ComboBox))) { try { $x = $box.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); $x.Expand(); Start-Sleep -Milliseconds 500; $all = $box.FindAll($T, (Prop $A::ControlTypeProperty $C::ListItem)); $names = @($all | ForEach-Object { $t = $_.FindFirst($T, (Prop $A::ControlTypeProperty $C::Text)); if ($t) { $t.Current.Name } else { $_.Current.Name } }); if (($names -join "|") -match "720p") { Write-Host "limits: $($names -join ' | ')"; $k = [array]::FindIndex([string[]]$names, [Predicate[string]] { param($s) $s -match "^$limit" }); $all[$k].GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); $found = $true; Write-Host "chose: $($names[$k])" }; $x.Collapse(); if ($found) { break } } catch {} }
Check $found "resolution limit" $limit; Start-Sleep 1; Shot "1-size"
(One $C::TabItem $L.video).GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep 2
(One $C::RadioButton $L.avg).GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep 1
(One $C::Edit $L.avg).GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue("$kbps"); Start-Sleep 1
$multi = (One $C::CheckBox $L.multi).GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern); Write-Host "multi-pass by itself: $($multi.Current.ToggleState)"; if ("$($multi.Current.ToggleState)" -ne "On") { $multi.Toggle() }
$dest = $win.FindFirst($T, (Prop $A::AutomationIdProperty "Destination")); $dest.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($done); Start-Sleep 1; Shot "2-video"
$go = One $C::Button $L.start; if (-not $go) { $win.FindAll($T, (Prop $A::ControlTypeProperty $C::Button)) | ForEach-Object { Write-Host "  button: $($_.Current.Name)" } }
$go.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); $w = [Diagnostics.Stopwatch]::StartNew(); $last = -1; $same = 0
while ($w.Elapsed.TotalMinutes -lt 14) { Start-Sleep 5; if ($w.Elapsed.TotalSeconds -lt 12) { Shot "3-start" }; $f = Get-Item $done -EA 0; $len = if ($f) { $f.Length } else { 0 }; if ($len -gt 0 -and $len -eq $last) { & $fp -v error $done 2>$null; if (-not $LASTEXITCODE) { if (++$same -ge 2) { break } } } else { $same = 0 }; $last = $len }
Say "done"; Shot "4-done"; $f = Get-Item $done -EA 0; $mb = [math]::Round($f.Length / 1e6, 2); $got = & $fp -v error -show_entries "stream=codec_name,width,height,bit_rate:format=duration" -of csv=p=0 $done
Check ($f -and $f.Length -lt 20e6) "$seconds s at $kbps kbps" "$mb million bytes ($([math]::Round($f.Length / 1MB, 2)) MB for Windows), $($got -join ' / '), $([int]$w.Elapsed.TotalSeconds) s"
Stop-Process -Id $p.Id -Force; exit $bad
