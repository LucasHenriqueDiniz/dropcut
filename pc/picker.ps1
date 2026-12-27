# picker.ps1 <botao> [-nome <texto>] [-esperado <nome>] [-foto <arquivo>]    Espera a janela de arquivos do rustyfiles que o DropCut pediu e aperta nela 1 (aceitar) ou 2 (cancelar), sem teclado nem mouse.
# So mexe em janela que nao existia no comeco, do rustyfiles, e com os botoes da janela de arquivos. Com -esperado, so se o nome sugerido for esse.
param([string]$botao = "1", [string]$nome, [string]$esperado, [string]$foto, [int]$limite = 45)
$ErrorActionPreference = "Stop"; [Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -A UIAutomationClient, UIAutomationTypes, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Collections.Generic; using System.Drawing; using System.Runtime.InteropServices; using System.Text;
public static class J {
  delegate bool Each(IntPtr h, IntPtr p); public struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr d, uint f);
  public static long[] Of(int[] ids) { var all = new List<long>(); EnumWindows((h, _) => { uint id; GetWindowThreadProcessId(h, out id); if (IsWindowVisible(h) && Array.IndexOf(ids, (int)id) >= 0) all.Add(h.ToInt64()); return true; }, IntPtr.Zero); return all.ToArray(); }
  public static void Photo(IntPtr h, string file) { R r; GetWindowRect(h, out r); using (var b = new Bitmap(Math.Max(1, r.r - r.l), Math.Max(1, r.b - r.t))) { using (var g = Graphics.FromImage(b)) { var d = g.GetHdc(); PrintWindow(h, d, 2); g.ReleaseHdc(d); } b.Save(file); } }
}
'@
$A = [Windows.Automation.AutomationElement]
function Dele { $ids = @(Get-Process rustyfiles -ErrorAction SilentlyContinue | ForEach-Object Id); if ($ids.Count) { [J]::Of([int[]]$ids) } }
function Parte($janela, $id) { $janela.FindFirst("Descendants", (New-Object Windows.Automation.PropertyCondition $A::AutomationIdProperty, $id)) }
$antes = @(Dele); [Console]::WriteLine("pronto"); [void][Console]::ReadLine()
$w = [Diagnostics.Stopwatch]::StartNew(); $h = 0; $ms = 0; $visto = 0
while ($w.Elapsed.TotalSeconds -lt $limite) {
  foreach ($x in @(Dele | Where-Object { $antes -notcontains $_ })) {
    if (-not $visto) { $visto = $w.ElapsedMilliseconds; $primeira = $x }
    try { $j = $A::FromHandle([IntPtr]$x); if ((Parte $j "1") -and (Parte $j "2")) { $h = $x; $ms = $w.ElapsedMilliseconds } } catch { }
  }
  if ($h) { break }; Start-Sleep -Milliseconds 150
}
if (-not $h) {
  if ($visto) { if ($foto) { [J]::Photo([IntPtr]$primeira, $foto) }; foreach ($m in 0x100, 0x101) { [void][J]::PostMessage([IntPtr]$primeira, $m, [IntPtr]27, [IntPtr]0) } }
  [Console]::WriteLine("fim abriu=$(if ($visto) { 'sim' } else { 'nao' }) ms=$visto controlou=nao"); exit
}
Start-Sleep -Milliseconds 900; $j = $A::FromHandle([IntPtr]$h); $texto = Parte $j "1001"; $valor = $texto.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
$sugerido = $valor.Current.Value; $nosso = -not $esperado -or $sugerido -eq $esperado
if ($nosso -and $nome) { $valor.SetValue($nome); Start-Sleep -Milliseconds 700 }
$aperta = if ($nosso) { $botao } else { "2" }
(Parte $j $aperta).GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
for ($i = 0; $i -lt 40 -and [J]::IsWindow([IntPtr]$h); $i++) { Start-Sleep -Milliseconds 100 }
$fechou = -not [J]::IsWindow([IntPtr]$h)
if (-not $fechou) { if ($foto) { [J]::Photo([IntPtr]$h, $foto) }; try { (Parte $j "2").GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { }; Start-Sleep 1; if ([J]::IsWindow([IntPtr]$h)) { [void][J]::PostMessage([IntPtr]$h, 0x10, [IntPtr]0, [IntPtr]0) } }
[Console]::WriteLine("fim abriu=sim ms=$ms controlou=$(if ($fechou) { 'sim' } else { 'nao' }) sugerido=$(if ($esperado) { $sugerido } else { '-' })")
