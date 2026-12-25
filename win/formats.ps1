# formats.ps1 <old installer> <new installer>: what changed inside the package, and whether every kind of video still goes through
param([string]$old, [string]$new, [string]$out = "$env:RUNNER_TEMP\out")
$ProgressPreference = "SilentlyContinue"; New-Item -ItemType Directory -Force $out | Out-Null
$bin = "$env:LOCALAPPDATA\DropCut"; $bad = 0
function Files { $h = [ordered]@{}; Get-ChildItem $bin -Recurse -File | Sort-Object FullName | ForEach-Object { $h[$_.FullName.Substring($bin.Length + 1)] = "$((Get-FileHash $_.FullName).Hash.Substring(0, 16)) $($_.Length)" }; $h }
Start-Process $old -ArgumentList "/S" -Wait; $a = Files; $enc = { (& "$bin\ffmpeg.exe" -hide_banner -encoders 2>$null) -join "`n" }; $ea = & $enc
Start-Process "$bin\uninstall.exe" -ArgumentList "/S" -Wait; Start-Sleep 6
Start-Process $new -ArgumentList "/S" -Wait; $b = Files; $eb = & $enc
"FILES"; foreach ($n in @($a.Keys) + @($b.Keys) | Sort-Object -Unique) { "{0,-34} {1,-34} {2,-34} {3}" -f $n, $a[$n], $b[$n], $(if ($a[$n] -eq $b[$n]) { "same" } elseif (-not $b[$n]) { "GONE" } elseif (-not $a[$n]) { "NEW" } else { "changed" }) }
"installers: {0:n1} MB -> {1:n1} MB" -f ((Get-Item $old).Length / 1MB), ((Get-Item $new).Length / 1MB)
"encoders the same: $($ea -eq $eb); h264_nvenc there: $($eb -match 'h264_nvenc')"
# The menu is written the first time the app opens.
$first = Start-Process "$bin\dropcut.exe" -PassThru; Start-Sleep 12; $first.CloseMainWindow() | Out-Null; Start-Sleep 3; if (-not $first.HasExited) { $first.Kill() }
$ff = "$bin\ffmpeg.exe"; $fp = "$bin\ffprobe.exe"; $dir = "C:\Formatos"; New-Item -ItemType Directory -Force $dir | Out-Null
$src = "-f lavfi -i testsrc2=s=1280x720:r=30:d=3 -f lavfi -i sine=d=3"
$kinds = [ordered]@{
  "h264.mp4" = "-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac"; "h264.mov" = "-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac"; "h264.mkv" = "-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac"; "h264.m4v" = "-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac"
  "hevc.mp4" = "-c:v libx265 -preset ultrafast -pix_fmt yuv420p -tag:v hvc1 -c:a aac"; "hevc10.mkv" = "-c:v libx265 -preset ultrafast -pix_fmt yuv420p10le -c:a aac"; "av1.mp4" = "sample"; "av1.webm" = "sample"
  "vp9.webm" = "-c:v libvpx-vp9 -deadline realtime -cpu-used 8 -c:a libopus"; "vp8.webm" = "-c:v libvpx -deadline realtime -c:a libvorbis"; "xvid.avi" = "-c:v mpeg4 -q:v 5 -c:a mp3"; "mjpeg.avi" = "-c:v mjpeg -q:v 5 -c:a pcm_s16le"
  "wmv2.wmv" = "-c:v wmv2 -b:v 3M -c:a wmav2"; "mpeg2.mpg" = "-c:v mpeg2video -b:v 5M -c:a mp2"; "h264.ts" = "-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac"; "h264.flv" = "-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac"; "prores.mov" = "-c:v prores_ks -c:a pcm_s16le"; "h264.3gp" = "-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac"
}
"FORMATS"
foreach ($name in $kinds.Keys) {
  $f = "$dir\$name"; $log = if ($kinds[$name] -eq "sample") { Copy-Item "$PSScriptRoot\..\samples\$name" $f } else { & $ff -hide_banner -loglevel error -y @($src.Split(" ")) @($kinds[$name].Split(" ")) $f 2>&1 }
  if (-not (Test-Path $f) -or (Get-Item $f).Length -lt 1000) { "{0,-12} could not be made here: {1}" -f $name, ($log | Select-Object -First 1); continue }
  $ext = [IO.Path]::GetExtension($name); $menu = Get-ChildItem "HKCU:\Software\Classes\SystemFileAssociations\$ext\shell" -Recurse -ErrorAction SilentlyContinue | Where-Object PSChildName -eq "command" | ForEach-Object { $_.GetValue("") } | Where-Object { $_ -match "discord-free-20" } | Select-Object -First 1
  if (-not $menu) { "{0,-12} NO MENU for {1}" -f $name, $ext; $bad++; continue }
  $exe, $rest = [regex]::Match($menu, '^"([^"]+)"\s+(.*)$').Groups[1, 2].Value; $made = "$dir\20mb_$([IO.Path]::GetFileNameWithoutExtension($name)).mp4"; Remove-Item $made -ErrorAction SilentlyContinue
  $w = [Diagnostics.Stopwatch]::StartNew(); $p = Start-Process $exe -ArgumentList $rest.Replace("%1", $f) -PassThru; while (-not (Test-Path $made) -and $w.Elapsed.TotalSeconds -lt 60) { Start-Sleep -Milliseconds 50 }; $ms = $w.ElapsedMilliseconds
  if (-not $p.WaitForExit(20000)) { $p.Kill() }
  if (-not (Test-Path $made)) { "{0,-12} NO FILE after 60 s" -f $name; $bad++; continue }
  $info = (& $fp -v error -show_entries "stream=codec_name,pix_fmt:format=duration" -of csv=p=0 $made) -join " "; $sum = { param($x) (& $ff -v error -i $x -map 0 -c copy -f streamhash -hash md5 - 2>$null) -join " " }
  $same = (& $sum $f) -eq (& $sum $made); $fine = $info -match "h264" -and $info -match "yuv420p" -and $info -match "aac"; if (-not $fine) { $bad++ }
  "{0,-12} {1} {2,6} ms  {3}  {4}" -f $name, $(if ($fine) { "ok " } else { "BAD" }), $ms, $(if ($same) { "untouched" } else { "encoded  " }), $info
}
"TWO AT ONCE"
$menu = Get-ChildItem "HKCU:\Software\Classes\SystemFileAssociations\.mp4\shell" -Recurse | Where-Object PSChildName -eq "command" | ForEach-Object { $_.GetValue("") } | Where-Object { $_ -match "discord-free-20" } | Select-Object -First 1
$exe, $rest = [regex]::Match($menu, '^"([^"]+)"\s+(.*)$').Groups[1, 2].Value; $most = 0; $seen = 0
foreach ($n in 1..6) {
  $two = "xvid.avi", "h264.mp4" | ForEach-Object { Start-Process $exe -ArgumentList $rest.Replace("%1", "$dir\$_") -PassThru }; $w = [Diagnostics.Stopwatch]::StartNew()
  while (@($two | Where-Object { -not $_.HasExited }).Count -and $w.Elapsed.TotalSeconds -lt 60) { $c = @(Get-Process ffmpeg -ErrorAction SilentlyContinue).Count; if ($c) { $seen++ }; if ($c -gt $most) { $most = $c } }
}
"the most FFmpeg at one time, in 6 pairs: $most (looked $seen times while one ran)"; if ($most -ne 1) { $bad++ }
"problems: $bad"; exit $bad
