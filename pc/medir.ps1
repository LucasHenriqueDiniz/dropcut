# medir.ps1 <numero do processo>     CPU, placa e memoria do DropCut parado e depois minimizado. Uma linha de JSON.
param([Parameter(Mandatory)][int]$id)
$ErrorActionPreference = "Stop"
Add-Type -Namespace J -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
function Familia {
  $todos = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId; $ids = @($id); $vistos = @($id)
  while ($ids) { $ids = @($todos | Where-Object { $ids -contains $_.ParentProcessId -and $vistos -notcontains $_.ProcessId } | ForEach-Object ProcessId); $vistos += $ids }
  $vistos
}
function Mede($segundos = 15) {
  $ids = @(Familia); $antes = @{}; $placa = @(); $uso = 0
  Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $antes[$_.Id] = $_.TotalProcessorTime.TotalSeconds }
  $w = [Diagnostics.Stopwatch]::StartNew()
  while ($w.Elapsed.TotalSeconds -lt $segundos) {
    $soma = 0
    Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^pid_(\d+)_' -and $ids -contains [int]$Matches[1] } | ForEach-Object { $soma += $_.UtilizationPercentage }
    $placa += $soma; Start-Sleep -Milliseconds 700
  }
  $t = $w.Elapsed.TotalSeconds
  Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $uso += $_.TotalProcessorTime.TotalSeconds - [double]$antes[$_.Id] }
  $mem = 0; Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, WorkingSetPrivate | Where-Object { $ids -contains $_.IDProcess } | ForEach-Object { $mem += $_.WorkingSetPrivate }
  [ordered]@{ cpu = [math]::Round(100 * $uso / $t, 1); placa = [math]::Round(($placa | Measure-Object -Average).Average, 1); memoria = [math]::Round($mem / 1MB) }
}
$p = Get-Process -Id $id
for ($i = 0; $i -lt 60 -and $p.MainWindowHandle -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $p.Refresh() }
if ($p.MainWindowHandle -eq [IntPtr]::Zero) { throw "a janela nao apareceu" }
$h = $p.MainWindowHandle
Start-Sleep 12
$parado = Mede
[void][J.W]::ShowWindow($h, 7); Start-Sleep 5
if (-not [J.W]::IsIconic($h)) { throw "nao minimizou" }
$min = Mede
[void][J.W]::ShowWindow($h, 4); Start-Sleep 1
ConvertTo-Json -Compress ([ordered]@{ parado = $parado; minimizado = $min })
[void][J.W]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)   # o mesmo que clicar no X
