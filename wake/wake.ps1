param([string]$setup, [string]$out)
New-Item -ItemType Directory -Force $out | Out-Null
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class W { delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public static string All(int pid) { string r = ""; EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); if (q == pid) { var s = new StringBuilder(80); GetWindowText(h, s, 80); var c = new StringBuilder(80); GetClassName(h, c, 80); r += "\n    " + h + " '" + s + "' " + c + " visible=" + IsWindowVisible(h) + " iconic=" + IsIconic(h); } return true; }, IntPtr.Zero); return r; }
  public static IntPtr Main(int pid) { IntPtr r = IntPtr.Zero; EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); if (q == pid && IsWindowVisible(h)) { var s = new StringBuilder(64); GetWindowText(h, s, 64); if (s.ToString() == "DropCut") { r = h; return false; } } return true; }, IntPtr.Zero); return r; }
}
"@
Add-Type -A System.Windows.Forms, System.Drawing
function Shot($name) { $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$out\$name.png"); $i }
Start-Process $setup -ArgumentList "/S" -Wait
$bad = 0; $p = Start-Process "$env:LOCALAPPDATA\DropCut\dropcut.exe" -PassThru; Start-Sleep 10; $h = [W]::Main($p.Id); $first = Shot "1-open"
"MainWindowHandle $((Get-Process -Id $p.Id).MainWindowHandle), found $h, windows:$([W]::All($p.Id))"
foreach ($round in 1..3) {
  if ($round -eq 2) { [void][W]::PostMessage($h, 0x112, [IntPtr]0xF020, [IntPtr]::Zero) } else { [void][W]::ShowWindow($h, 6) }
  Start-Sleep $(if ($round -eq 3) { 60 } else { 15 }); $small = [W]::IsIconic($h); $hung = [W]::IsHungAppWindow($h); $handle = (Get-Process -Id $p.Id).MainWindowHandle
  if ($round -eq 2) { [void][W]::PostMessage($h, 0x112, [IntPtr]0xF120, [IntPtr]::Zero) } else { [void][W]::ShowWindow($h, 9) }
  Start-Sleep 2; $now = Shot "2-restored-$round"; $same = 0; $n = 0
  foreach ($x in 0..60) { foreach ($y in 0..40) { $a = $first.GetPixel(330 + $x * 20, 95 + $y * 20); $b = $now.GetPixel(330 + $x * 20, 95 + $y * 20); $n++; if ([math]::Abs($a.R - $b.R) + [math]::Abs($a.G - $b.G) + [math]::Abs($a.B - $b.B) -lt 30) { $same++ } } }
  $ok = $small -and -not $hung -and -not [W]::IsIconic($h) -and $same / $n -gt 0.8; if (-not $ok) { $bad = 1 }
  "$(if ($ok) { 'PASS' } else { 'FAIL' })  round ${round}: minimized $small, hung $hung, handle then $handle, still minimized $([W]::IsIconic($h)), $([math]::Round(100 * $same / $n))% of the picture is back"
}
[void][W]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero); if (-not $p.WaitForExit(8000)) { "FAIL it did not close"; $bad = 1; $p.Kill() } else { "PASS  it closes" }
exit $bad
