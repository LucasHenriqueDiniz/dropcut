# hang.ps1 <way>: installs 0.3.0 on a clean Windows and says, second by second, what is still running.
param([string]$way)
$ErrorActionPreference = "Continue"; $ProgressPreference = "SilentlyContinue"; $t0 = Get-Date
function Say($x) { Write-Host "$([int]((Get-Date) - $t0).TotalSeconds)s $x" }
function Procs { Get-CimInstance Win32_Process | Where-Object { $_.CreationDate -gt $t0 -and $_.Name -notmatch "conhost|WmiPrvSE" } | ForEach-Object { "   $($_.ProcessId) < $($_.ParentProcessId) $($_.Name): $("$($_.CommandLine)".Substring(0, [math]::Min(150, "$($_.CommandLine)".Length)))" } }
Say "session $((Get-Process -Id $PID).SessionId), $(whoami), interactive $([Environment]::UserInteractive)"
$s = "$env:RUNNER_TEMP\DropCut-setup.exe"; Invoke-WebRequest https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v0.3.0/DropCut-setup.exe -OutFile $s; Say "downloaded $((Get-FileHash $s).Hash)"
if ($way -eq "winget") { winget settings --enable LocalManifestFiles; Say "winget settings: $LASTEXITCODE"; $p = Start-Process winget "install --manifest winget\0.3.0 --silent --accept-package-agreements --accept-source-agreements --disable-interactivity" -PassThru -NoNewWindow }
elseif ($way -eq "expand") { Say "runtimes"; dotnet --list-runtimes | Out-String | Write-Host; $p = Start-Process $s /S -PassThru }
else { $p = Start-Process $s /S -PassThru }
foreach ($n in 1..12) { Start-Sleep 5; if ($p.HasExited) { Say "finished, code $($p.ExitCode)"; break }; Say "still running"; Procs }
Say "after"; Procs; Get-ChildItem "$env:LOCALAPPDATA\DropCut" -EA 0 | Select-Object Name, Length | Out-String | Write-Host
Get-ChildItem "$env:APPDATA\com.dropcut*", "$env:LOCALAPPDATA\com.dropcut*" -Recurse -EA 0 | Select-Object FullName, Length | Format-Table -Auto | Out-String -Width 200 | Write-Host
if (-not $p.HasExited) { exit 1 }
