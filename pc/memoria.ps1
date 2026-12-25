# memoria.ps1 <processo>    Memoria do DropCut aberto e minimizado, como o Gerenciador de Tarefas conta. Uma linha de JSON.
param([int]$id)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class W {
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static IntPtr Visible(int pid) { IntPtr r = IntPtr.Zero; EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); if (q == pid && IsWindowVisible(h)) { var s = new StringBuilder(64); GetWindowText(h, s, 64); if (s.ToString() == "DropCut") { r = h; return false; } } return true; }, IntPtr.Zero); return r; }
}
"@
function Familia { $t = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId; $ids = @($id); $v = @($id); while ($ids) { $ids = @($t | Where-Object { $ids -contains $_.ParentProcessId -and $v -notcontains $_.ProcessId } | ForEach-Object ProcessId); $v += $ids }; $v }
function Memoria { $ids = @(Familia); $s = 0; Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, WorkingSetPrivate | Where-Object { $ids -contains $_.IDProcess } | ForEach-Object { $s += $_.WorkingSetPrivate }; [math]::Round($s / 1MB) }
function Cpu { $ids = @(Familia); $a = @{}; Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $a[$_.Id] = $_.TotalProcessorTime.TotalSeconds }; $w = [Diagnostics.Stopwatch]::StartNew(); Start-Sleep 10; $u = 0; Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $u += $_.TotalProcessorTime.TotalSeconds - [double]$a[$_.Id] }; [math]::Round(100 * $u / $w.Elapsed.TotalSeconds, 1) }
$h = [IntPtr]::Zero; for ($i = 0; $i -lt 80 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $h = [W]::Visible($id) }
if ($h -eq [IntPtr]::Zero) { throw "a janela nao apareceu" }
Start-Sleep 10; $r = [ordered]@{ aberto = Memoria; cpu = Cpu }
[void][W]::ShowWindow($h, 7); Start-Sleep 6; $r.logo = Memoria; $r.cpuMin = Cpu; Start-Sleep 24; $r.depois = Memoria
[void][W]::ShowWindow($h, 4); Start-Sleep 2; $r.voltou = -not [W]::IsIconic($h) -and (Memoria) -gt $r.depois
[void][W]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero); ConvertTo-Json -Compress $r
