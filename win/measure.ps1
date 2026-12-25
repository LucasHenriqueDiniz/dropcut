# measure.ps1 <installer> <label>: what DropCut costs on this machine. Prints lines and writes <label>.json
param([string]$setup, [string]$label, [string]$out = "$env:RUNNER_TEMP\out", [switch]$uninstall)
(Get-Process -Id $PID).PriorityClass = "Normal"; Remove-Item C:\Clips -Recurse -Force -ErrorAction SilentlyContinue
Add-Type -Name M -Namespace Anim -MemberDefinition '[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, int p, System.IntPtr v, uint f);'; [void][Anim.M]::SystemParametersInfo(0x1043, 0, [IntPtr]1, 3) # animations are off on a server, and on everywhere else
$ErrorActionPreference = "Continue"; $ProgressPreference = "SilentlyContinue"
New-Item -ItemType Directory -Force $out | Out-Null
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class W {
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static IntPtr Visible(int pid) { IntPtr r = IntPtr.Zero; EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); if (q == pid && IsWindowVisible(h)) { var s = new StringBuilder(64); GetWindowText(h, s, 64); if (s.ToString() == "DropCut") { r = h; return false; } } return true; }, IntPtr.Zero); return r; }
}
"@
Add-Type -A System.Windows.Forms, System.Drawing
function Shot($name) { $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$out\$label-$name.png") }
$bin = "$env:LOCALAPPDATA\DropCut"; $app = "$bin\dropcut.exe"; $r = [ordered]@{ label = $label; os = (Get-CimInstance Win32_OperatingSystem).Caption; build = [Environment]::OSVersion.Version.Build; cores = [Environment]::ProcessorCount }
function Say($k, $v) { $r[$k] = $v; "{0,-34} {1}" -f $k, ($v -join " ") }
function Family { # DropCut and everything it started
  $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name; $ids = @($all | Where-Object Name -eq "dropcut.exe" | ForEach-Object ProcessId); $seen = @($ids)
  while ($ids) { $ids = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $seen -notcontains $_.ProcessId } | ForEach-Object ProcessId); $seen += $ids }
  @($seen | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
}
function Memory { $ids = @(Family | ForEach-Object Id); $sum = 0; Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, WorkingSetPrivate | Where-Object { $ids -contains $_.IDProcess } | ForEach-Object { $sum += $_.WorkingSetPrivate }; [math]::Round($sum / 1MB) }
function Cpu($seconds = 15) { # percent of one core
  $a = @{}; Family | ForEach-Object { $a[$_.Id] = $_.TotalProcessorTime.TotalSeconds }; $w = [Diagnostics.Stopwatch]::StartNew(); Start-Sleep $seconds; $used = 0
  Family | ForEach-Object { $used += $_.TotalProcessorTime.TotalSeconds - [double]$a[$_.Id] }; [math]::Round(100 * $used / $w.Elapsed.TotalSeconds, 1)
}
function Open { $w = [Diagnostics.Stopwatch]::StartNew(); $p = Start-Process $app -PassThru; while (-not ($h = [W]::Visible($p.Id)) -or $h -eq [IntPtr]::Zero) { if ($w.Elapsed.TotalSeconds -gt 60) { break }; Start-Sleep -Milliseconds 10 }; [pscustomobject]@{ p = $p; h = $h; ms = [int]$w.ElapsedMilliseconds } }
function Close($s) { $w = [Diagnostics.Stopwatch]::StartNew(); [W]::PostMessage($s.h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; while (@(Get-Process dropcut -ErrorAction SilentlyContinue).Count -and $w.Elapsed.TotalSeconds -lt 20) { Start-Sleep -Milliseconds 20 }; [int]$w.ElapsedMilliseconds }
function Median($v) { $s = @($v | Sort-Object); $s[[math]::Floor($s.Count / 2)] }

Say "installer MB" ([math]::Round((Get-Item $setup).Length / 1MB, 1))
$w = [Diagnostics.Stopwatch]::StartNew(); $code = (Start-Process $setup -ArgumentList "/S" -Wait -PassThru).ExitCode; Say "install" @("code", $code, "seconds", [math]::Round($w.Elapsed.TotalSeconds, 1))
Say "installed MB" ([math]::Round((Get-ChildItem $bin -Recurse -File | Measure-Object Length -Sum).Sum / 1MB))
Say "webview2" (Get-ItemProperty "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" -ErrorAction SilentlyContinue).pv

$first = Open; Say "first open ms" $first.ms; Start-Sleep 8; Shot "first"; [void](Close $first); Start-Sleep 2
# From here on the tour is over, as for anyone who already uses it.
$s = Open; Start-Sleep 5
$times = @(); [void](Close $s); Start-Sleep 1; foreach ($n in 1..7) { $x = Open; $times += $x.ms; Start-Sleep 2; [void](Close $x); Start-Sleep 1 }
Say "open ms (median of 7)" (Median $times); Say "open ms all" $times
$s = Open; Start-Sleep 12
Say "idle memory MB" (Memory); Say "idle processes" (Family).Count; Say "idle cpu % of a core" (Cpu); Say "idle by process" @(Family | Sort-Object TotalProcessorTime -Descending | Select-Object -First 3 | ForEach-Object { "$($_.Name)=$([math]::Round($_.TotalProcessorTime.TotalSeconds,1))s" })
[W]::ShowWindow($s.h, 6) | Out-Null; Start-Sleep 5; Say "minimized cpu %" (Cpu); Say "minimized memory MB" (Memory); Start-Sleep 25; Say "minimized memory later MB" (Memory); [W]::ShowWindow($s.h, 9) | Out-Null; Start-Sleep 1
Say "close ms" (Close $s); Start-Sleep 5
Say "left after closing" @(Get-CimInstance Win32_Process | Where-Object { $_.Name -match "^(dropcut|ffmpeg|ffprobe)\.exe$" -or ($_.Name -eq "msedgewebview2.exe" -and $_.CommandLine -match "com\.dropcut") }).Count

$dir = "C:\Clips"; New-Item -ItemType Directory -Force $dir | Out-Null; $ff = "$bin\ffmpeg.exe"; $clip = "$dir\partida um.mp4"
& $ff -hide_banner -loglevel error -y -f lavfi -i "testsrc2=s=1920x1080:r=60:d=30,noise=alls=18:allf=t" -f lavfi -i "sine=f=330:d=30" -c:v libx264 -preset ultrafast -b:v 40M -pix_fmt yuv420p -c:a aac -b:a 160k -shortest $clip
Say "clip MB" ([math]::Round((Get-Item $clip).Length / 1MB))
$verbs = Get-ChildItem "HKCU:\Software\Classes\SystemFileAssociations\.mp4\shell" -Recurse -ErrorAction SilentlyContinue | Where-Object PSChildName -eq "command" | ForEach-Object { "$($_.Name -replace '^.*\\shell\\', '') => $($_.GetValue(''))" }
"menu:"; $verbs
$menu = (Get-ChildItem "HKCU:\Software\Classes\SystemFileAssociations\.mp4\shell" -Recurse | Where-Object PSChildName -eq "command" | ForEach-Object { $_.GetValue("") } | Where-Object { $_ -match "discord-free-20|--discord|dropcut\.exe"" ""%1" } | Select-Object -First 1)

function Click($files) { # what Explorer does for every selected file, and what happens next
  $w = [Diagnostics.Stopwatch]::StartNew(); $began = Get-Date; $exe, $rest = [regex]::Match($menu, '^"([^"]+)"\s+(.*)$').Groups[1, 2].Value
  foreach ($f in $files) { Start-Process $exe -ArgumentList $rest.Replace("%1", $f) }
  $seen = @{}; $peak = 0; $views = 0; $shown = 0; $prio = ""; $next = 0
  while ($true) {
    foreach ($p in Get-Process ffmpeg, ffprobe -ErrorAction SilentlyContinue) { if (-not $seen[$p.Id]) { $seen[$p.Id] = [pscustomobject]@{ name = $p.Name; at = ($p.StartTime - $began).TotalMilliseconds; last = 0; prio = "$($p.PriorityClass)" } }; $seen[$p.Id].last = $w.ElapsedMilliseconds }
    $mine = @(Get-Process dropcut -ErrorAction SilentlyContinue)
    if (-not $shown) { foreach ($p in $mine) { if ([W]::Visible($p.Id) -ne [IntPtr]::Zero) { $shown = $w.ElapsedMilliseconds } } }
    if ($w.ElapsedMilliseconds -gt $next) { $m = Memory; if ($m -gt $peak) { $peak = $m }; $views = [math]::Max($views, @(Family | Where-Object Name -eq "msedgewebview2").Count); $next = $w.ElapsedMilliseconds + 1500; if ($next -lt 6000 -and $shown) { Shot "progress-$($files.Count)" } }
    if (-not $mine.Count -and $w.ElapsedMilliseconds -gt 1500) { break }; if ($w.Elapsed.TotalMinutes -gt 12) { "timeout"; break }; Start-Sleep -Milliseconds 15
  }
  $encode = $seen.Values | Where-Object name -eq "ffmpeg" | Sort-Object { $_.at - $_.last } | Select-Object -First 1
  [pscustomobject]@{ total = [math]::Round($w.Elapsed.TotalSeconds, 1); ffmpeg = [int]$encode.at; window = [int]$shown; peak = $peak; views = $views; prio = $encode.prio }
}
if ($menu) {
  [void](Click @($clip)); Get-ChildItem $dir -Filter "20mb*" | Remove-Item
  $one = foreach ($n in 1..3) { Click @($clip); if ($n -lt 3) { Get-ChildItem $dir -Filter "20mb*" | Remove-Item } }
  Say "click to ffmpeg ms" (Median $one.ffmpeg); Say "click to window ms" (Median $one.window); Say "one file seconds" (Median $one.total); Say "one file peak MB" (Median $one.peak); Say "ffmpeg priority" $one[0].prio
  Get-ChildItem $dir | ForEach-Object { "$($_.Name) $([math]::Round($_.Length / 1MB, 2)) MiB" }
  $many = 1..5 | ForEach-Object { $f = "$dir\jogo $_.mp4"; & $ff -hide_banner -loglevel error -y -ss ($_ * 2) -t 8 -i $clip -c copy $f; $f }
  $five = Click $many; Say "five files seconds" $five.total; Say "five files peak MB" $five.peak; Say "five files webviews" $five.views
  Say "five files made" @(Get-ChildItem $dir -Filter "*mb_jogo*").Count
}
if ($menu) { # a video that is already small enough
  $small = "$dir\curto.mp4"; & $ff -hide_banner -loglevel error -y -i $clip -t 2.2 -c copy $small; $made = "$dir\20mb_curto.mp4"
  Say "small clip MB" ([math]::Round((Get-Item $small).Length / 1MB, 1))
  $exe, $rest = [regex]::Match($menu, '^"([^"]+)"\s+(.*)$').Groups[1, 2].Value
  $w = [Diagnostics.Stopwatch]::StartNew(); Start-Process $exe -ArgumentList $rest.Replace("%1", $small); while (-not (Test-Path $made) -and $w.Elapsed.TotalSeconds -lt 120) { Start-Sleep -Milliseconds 20 }
  Say "small clip ready ms" ([int]$w.ElapsedMilliseconds); Start-Sleep 2; Shot "small"
  while (@(Get-Process dropcut -ErrorAction SilentlyContinue).Count -and $w.Elapsed.TotalSeconds -lt 60) { Start-Sleep -Milliseconds 100 }
  $sum = { param($f) (& $ff -v error -i $f -map 0 -c copy -f streamhash -hash md5 - ) -join " " }
  Say "small clip came out MB" ([math]::Round((Get-Item $made).Length / 1MB, 1)); Say "small clip identical" ((& $sum $small) -eq (& $sum $made))
}
$bytes = Get-ChildItem $dir | ForEach-Object { "$($_.Name) $($_.Length)" }; $bytes
$r | ConvertTo-Json | Set-Content "$out\$label.json"
if ($uninstall) { Start-Process "$bin\uninstall.exe" -ArgumentList "/S" -Wait; Start-Sleep 6; "left after uninstall: $((Get-ChildItem $bin -Recurse -File -ErrorAction SilentlyContinue).Name -join ' ')"; Remove-Item "$env:APPDATA\com.dropcut*", "$env:LOCALAPPDATA\com.dropcut*" -Recurse -Force -ErrorAction SilentlyContinue }
exit 0
