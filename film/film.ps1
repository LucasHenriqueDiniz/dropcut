# film.ps1 <installer> <out>: the right-click menu, the small window, Ctrl+V and dragging, with a real mouse, filmed.
param([string]$setup, [string]$out, [string[]]$langs = @("pt-BR", "en"))
$ErrorActionPreference = "Continue"; $ProgressPreference = "SilentlyContinue"; $here = $PSScriptRoot; $script:bad = 0
New-Item -ItemType Directory -Force $out, C:\Videos | Out-Null
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class U {
  public struct R { public int L, T, Rr, B; } public struct Pt { public int X, Y; }
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref Pt p);
  // Only what can be seen: Windows adds an edge of a few points that is not drawn.
  public static R Seen(IntPtr h) { R r; GetClientRect(h, out r); var p = new Pt(); ClientToScreen(h, ref p); return new R { L = p.X, T = p.Y, Rr = p.X + r.Rr, B = p.Y + r.B }; }
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int q, bool r);
  [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out Pt p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, int p, IntPtr v, uint f);
  [DllImport("user32.dll")] public static extern bool SetSysColors(int n, int[] e, int[] c);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", EntryPoint="SystemParametersInfoW")] public static extern bool WorkArea(uint a, int p, out R r, uint f);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr m);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetMenuString(IntPtr m, uint i, StringBuilder s, int n, uint f);
  [DllImport("user32.dll")] static extern bool GetMenuItemRect(IntPtr h, IntPtr m, uint i, out R r);
  public static int[] Item(string like) { int[] found = null; string start = like.TrimEnd('*');
    EnumWindows((h, l) => { var c = new StringBuilder(40); GetClassName(h, c, 40); if (c.ToString() != "#32768" || !IsWindowVisible(h)) return true; var m = SendMessage(h, 0x01E1, IntPtr.Zero, IntPtr.Zero);
      for (int i = 0; i < GetMenuItemCount(m); i++) { var s = new StringBuilder(200); GetMenuString(m, (uint)i, s, 200, 0x400); var t = s.ToString().Replace("&", ""); R b;
        if ((like.EndsWith("*") ? t.StartsWith(start) : t == like) && GetMenuItemRect(IntPtr.Zero, m, (uint)i, out b)) { found = new[] { b.L, b.T, b.Rr - b.L, b.B - b.T }; return false; } } return true; }, IntPtr.Zero); return found; }
  // Whatever a build machine has open does not belong in the film.
  public static string Only(IntPtr one, IntPtr other) { string r = ""; EnumWindows((h, l) => { R b; var c = new StringBuilder(80); GetClassName(h, c, 80); var k = c.ToString();
    if (h == one || h == other || !IsWindowVisible(h) || !GetWindowRect(h, out b) || b.Rr - b.L < 60 || b.B - b.T < 40 || k == "Progman" || k == "WorkerW" || k.StartsWith("Shell_") || k.StartsWith("Windows.UI.Core") || k.StartsWith("XamlExplorer")) return true;
    r += " [" + k + " '" + Title(h) + "']"; ShowWindow(h, 6); MoveWindow(h, -6000, 0, b.Rr - b.L, b.B - b.T, false); return true; }, IntPtr.Zero); return r; }
  public static void Hide(string title) { EnumWindows((h, l) => { if (IsWindowVisible(h) && Title(h).Contains(title)) ShowWindow(h, 6); return true; }, IntPtr.Zero); }
  public static string Title(IntPtr h) { var s = new StringBuilder(400); GetWindowText(h, s, 400); return s.ToString(); }
  public static List<IntPtr> Of(string exe, int least) { var r = new List<IntPtr>(); var ids = new HashSet<uint>(); foreach (var p in System.Diagnostics.Process.GetProcessesByName(exe)) ids.Add((uint)p.Id);
    EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); R b; if (ids.Contains(q) && IsWindowVisible(h) && GetWindowRect(h, out b) && b.Rr - b.L > least) r.Add(h); return true; }, IntPtr.Zero); return r; }
  public static void To(double x, double y) { mouse_event(0x8001, (uint)Math.Round((x + 0.5) * 65536 / GetSystemMetrics(0)), (uint)Math.Round((y + 0.5) * 65536 / GetSystemMetrics(1)), 0, UIntPtr.Zero); }
  public static void Glide(double x, double y, int ms) { Pt a; GetCursorPos(out a); int n = Math.Max(2, ms / 16); for (int i = 1; i <= n; i++) { double t = (double)i / n, e = t * t * (3 - 2 * t); To(a.X + (x - a.X) * e, a.Y + (y - a.Y) * e); System.Threading.Thread.Sleep(16); } }
  public static void Press(uint down, uint up) { mouse_event(down, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(70); mouse_event(up, 0, 0, 0, UIntPtr.Zero); }
}
"@
Add-Type -A System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
[void][U]::SetThreadDpiAwarenessContext([IntPtr](-4))
function Check($ok, $name, $detail) { if (-not $ok) { $script:bad++ }; Write-Host "$(if ($ok) { 'PASS' } else { 'FAIL' })  ${name}: $detail" }
function Shot($name) { $i = New-Object Drawing.Bitmap 1920, 1080; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$out\$name.png") }
function Left { [U]::Press(2, 4) }
function Right { [U]::Press(8, 16) }
function Clip { ([Windows.Forms.Clipboard]::GetFileDropList() | ForEach-Object { $_ }) }
$auto = [Windows.Automation.AutomationElement]; $T = [Windows.Automation.TreeScope]
function Kind($type) { New-Object Windows.Automation.PropertyCondition $auto::ControlTypeProperty, $type }
$ITEM = Kind ([Windows.Automation.ControlType]::MenuItem)
function Area($x, $y, $w, $h) { [pscustomobject]@{ X = $x; Y = $y; Width = $w; Height = $h } }
function MenuItem($like, [int]$seconds = 6) { # in the full menu, which is a plain menu of Windows
  $until = (Get-Date).AddSeconds($seconds)
  do { $found = [U]::Item($like); if ($found) { return Area $found[0] $found[1] $found[2] $found[3] }; Start-Sleep -Milliseconds 80 } while ((Get-Date) -lt $until)
}
function NewMenuItem($name, [int]$seconds = 3) { # the short menu of Windows 11 hangs below the window that opened it
  $until = (Get-Date).AddSeconds($seconds); $named = New-Object Windows.Automation.AndCondition $ITEM, (New-Object Windows.Automation.PropertyCondition $auto::NameProperty, $name)
  do { $one = $auto::FromHandle([U]::GetForegroundWindow()).FindFirst($T::Descendants, $named); if ($one) { return $one.Current.BoundingRectangle }; if ([U]::Item("*")) { return }; Start-Sleep -Milliseconds 80 } while ((Get-Date) -lt $until)
}

# 150%, as on most laptops, so a screen of 1280 by 720 is filmed with 1920 by 1080 points.
Set-DisplayResolution -Width 1920 -Height 1080 -Force -ErrorAction SilentlyContinue; Start-Sleep 2
[void][U]::SystemParametersInfo(0x009F, 2, [IntPtr]::Zero, 1); Start-Sleep 3
[void][U]::SystemParametersInfo(20, 0, [Runtime.InteropServices.Marshal]::StringToHGlobalUni(""), 3); [void][U]::SetSysColors(1, @(1), @(0xE4436D)); Start-Sleep 1
# Animations are off on a server. Every other Windows comes with them on.
[void][U]::SystemParametersInfo(0x1043, 0, [IntPtr]1, 3); [U]::Hide("hosted-compute-agent")
Stop-Process -Name ServerManager -ErrorAction SilentlyContinue
$area = New-Object U+R; [void][U]::WorkArea(48, 0, [ref]$area, 0); "work area $($area.Rr) x $($area.B)"
$zip = "$env:RUNNER_TEMP\ff.zip"; Invoke-WebRequest "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip" -OutFile $zip
Expand-Archive $zip "$env:RUNNER_TEMP\ff"; $camera = (Get-ChildItem "$env:RUNNER_TEMP\ff" -Recurse -Filter ffmpeg.exe | Select-Object -First 1).FullName; "camera $camera"
function Film($name) {
  $i = New-Object Diagnostics.ProcessStartInfo $camera, "-hide_banner -loglevel error -y -f gdigrab -framerate 30 -draw_mouse 1 -video_size 1920x1080 -i desktop -c:v libx264 -preset ultrafast -crf 12 -pix_fmt yuv420p `"$out\$name.mkv`""
  $i.RedirectStandardInput = $true; $i.UseShellExecute = $false; $i.Environment["__COMPAT_LAYER"] = "HighDpiAware"; $script:film = [Diagnostics.Process]::Start($i); $script:clock = [Diagnostics.Stopwatch]::StartNew(); Start-Sleep 1
}
function Cut { $script:film.StandardInput.Write("q"); $script:film.StandardInput.Flush(); if (-not $script:film.WaitForExit(20000)) { $script:film.Kill() } }
function Mark($what) { if ($script:clock) { Write-Host ("  {0,6:n2}s {1}" -f $script:clock.Elapsed.TotalSeconds, $what) } }

Start-Process $setup -ArgumentList "/S" -Wait
$bin = "$env:LOCALAPPDATA\DropCut"; $app = "$bin\dropcut.exe"; $ff = "$bin\ffmpeg.exe"; $settings = "$env:APPDATA\com.dropcut.desktop\settings.json"
$names = @{ "pt-BR" = @("fugindo dos zumbis", "capivara no skate", "Comprimir para o Discord*", "calma que vai", "20mb_"); "en" = @("running from zombies", "capybara skating", "Compress for Discord*", "hold on, almost there", "20mb_") }

foreach ($lang in $langs) {
  $zombie, $capy, $verb, $line = $names[$lang][0..3]; $tag = $lang.Substring(0, 2); $dir = "C:\" + $(if ($lang -eq "en") { "My videos" } else { "Meus vídeos" }); New-Item -ItemType Directory -Force $dir | Out-Null
  & $ff -hide_banner -loglevel error -y -i "$here\clip.mp4" -t 13 -vf "scale=1920:1080:flags=lanczos,fps=60" -c:v libx264 -preset ultrafast -b:v 46M -minrate 46M -maxrate 46M -bufsize 46M -x264-params nal-hrd=cbr -pix_fmt yuv420p -c:a aac "$dir\$zombie.mp4"
  & $ff -hide_banner -loglevel error -y -ss 30 -i "$env:RUNNER_TEMP\in\clip.mp4" -t 9 -c:v libx264 -preset ultrafast -b:v 49.6M -minrate 49.6M -maxrate 49.6M -bufsize 49.6M -x264-params nal-hrd=cbr -pix_fmt yuv420p "$dir\$capy.mp4"
  Get-ChildItem $dir | ForEach-Object { "$($_.Name) $([math]::Round($_.Length / 1MB)) MB" }
  # The language is chosen in the app, with the test build. Then the real installer goes over it, as an update does.
  Start-Process ($setup -replace "DropCut-setup", "camera") -ArgumentList "/S" -Wait; $p = Start-Process $app -PassThru; node "$here\lang.mjs" $lang; Start-Sleep 2; [void]$p.CloseMainWindow(); Start-Sleep 4
  Start-Process $setup -ArgumentList "/S" -Wait; Start-Process $app -ArgumentList "--refresh-menu" -Wait; "settings: $((Get-Content $settings -Raw) -replace '\s+', ' ')"

  $edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
  $page = "file:///" + ("$here\chat.html" -replace "\\", "/") + $(if ($lang -eq "en") { "#en" } else { "#pt" })
  Start-Process $edge -ArgumentList "--app=$page", "--user-data-dir=$env:RUNNER_TEMP\edge-$tag", "--no-first-run", "--no-default-browser-check", "--disable-features=msEdgeSidebarV2,Translate"
  Start-Process explorer.exe "`"$dir`""; Start-Sleep 9
  $folder = (New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.Document.Folder.Self.Path -eq $dir } | Select-Object -First 1
  $files = [IntPtr]$folder.HWND; $chat = [U]::Of("msedge", 200) | Where-Object { [U]::Title($_) -like "Bia*" } | Select-Object -First 1
  [void][U]::MoveWindow($files, 10, 10, 1120, 1000, $true); [void][U]::MoveWindow($chat, 1150, 10, 760, 700, $true)
  [void][U]::ShowWindow($chat, 9); [void][U]::SetForegroundWindow($chat); Start-Sleep 1; [U]::Glide(900, 700, 200); Left; [void][U]::SetForegroundWindow($files); Start-Sleep 2; "put away:$([U]::Only($files, $chat))"
  function File($name) { ($auto::FromHandle($files).FindAll($T::Descendants, (Kind ([Windows.Automation.ControlType]::ListItem))) | Where-Object { $_.Current.Name -like "$name*" } | Select-Object -First 1).Current.BoundingRectangle }

  function Compress($name, [switch]$photos) {
    if ($photos) { [void][U]::MoveWindow($files, 10, 10, 1240, 1000, $true); Start-Sleep 1 }
    $at = File $name; [U]::Glide($at.X + 90, $at.Y + $at.Height / 2, 700); Start-Sleep -Milliseconds 350; Right; Mark "right-click"
    $first = NewMenuItem "Show more options"
    if ($first) { Start-Sleep -Milliseconds 700; if ($photos) { Shot "$tag-menu-new" }; [U]::Glide($first.X + 120, $first.Y + $first.Height / 2, 650); Start-Sleep -Milliseconds 350; Left }
    $main = MenuItem $verb; if (-not $main) { Shot "$tag-no-menu"; Check $false "$lang menu" "the entry was not there"; [Windows.Forms.SendKeys]::SendWait("{ESC}{ESC}"); return $false }
    if ($photos) {
      $more = MenuItem "DropCut"; [U]::Glide($more.X + 150, $more.Y + $more.Height / 2, 500); Start-Sleep 2; Shot "$tag-menu-sizes"; Write-Host "menu box $main sizes $more"
    }
    [U]::Glide($main.X + 150, $main.Y + $main.Height / 2, 550); Start-Sleep -Milliseconds 750; if ($photos) { Shot "$tag-menu" }
    [Windows.Forms.Clipboard]::SetText("before"); $script:front = [U]::GetForegroundWindow(); Left; Mark "chosen"; return $true
  }
  function Small { $w = [Diagnostics.Stopwatch]::StartNew(); do { $h = [U]::Of("dropcut", 100) | Select-Object -First 1; if ($h) { return $h }; Start-Sleep -Milliseconds 40 } while ($w.Elapsed.TotalSeconds -lt 20) }
  function Gone($seconds) { $w = [Diagnostics.Stopwatch]::StartNew(); while (@(Get-Process dropcut -ErrorAction SilentlyContinue).Count -and $w.Elapsed.TotalSeconds -lt $seconds) { Start-Sleep -Milliseconds 100 }; $w.Elapsed.TotalSeconds }
  function Ready { $w = [Diagnostics.Stopwatch]::StartNew(); while (-not (Clip) -and $w.Elapsed.TotalSeconds -lt 180) { Start-Sleep -Milliseconds 120 }; [bool](Clip) }

  # The photos of the menu, without choosing anything.
  if (Compress $capy -photos) { "photographed the menu" }
  $h = Small; Start-Sleep 3; Shot "$tag-small"; [void](Ready); Start-Sleep 2; Shot "$tag-small-ready"; "left after $([math]::Round((Gone 40), 1)) s"; [void][U]::MoveWindow($files, 10, 10, 1120, 1000, $true)
  Get-ChildItem $dir -Filter "20mb*" | Remove-Item; Start-Sleep 1

  # One: right-click, write in the chat meanwhile, Ctrl+V.
  [U]::Glide(700, 860, 300); Left; Start-Sleep 1; Film "$tag-paste"
  [void](Compress $zombie); $h = Small; $r = [U]::Seen($h); Mark "small window"
  $dpi = [U]::GetDpiForWindow($h) / 96; $right = $area.Rr - $r.Rr; $bottom = $area.B - $r.B
  Check ([math]::Abs($right - 16 * $dpi) -le 2 -and [math]::Abs($bottom - 16 * $dpi) -le 2) "$lang in the corner, above the taskbar" "$($r.Rr - $r.L) x $($r.B - $r.T) at $($dpi * 100)%, $right from the right, $bottom from the bottom"
  Start-Sleep 1; $now = [U]::GetForegroundWindow(); $who = 0; [void][U]::GetWindowThreadProcessId($now, [ref]$who); $name = (Get-Process -Id $who).Name
  Check ($name -ne "dropcut") "$lang it does not take the keyboard" "in front: $name"
  $c = New-Object U+R; [void][U]::GetWindowRect($chat, [ref]$c)
  [U]::Glide($c.L + 300, $c.B - 70, 800); Left; Start-Sleep -Milliseconds 400
  foreach ($key in $line.ToCharArray()) { [Windows.Forms.SendKeys]::SendWait("$key"); Start-Sleep -Milliseconds 55 }; [Windows.Forms.SendKeys]::SendWait("{ENTER}"); Mark "wrote"
  $ok = Ready; Mark "ready"; Start-Sleep -Milliseconds 2300
  $key = { param($k, $up) [U]::keybd_event($k, 0, $(if ($up) { 2 } else { 0 }), [UIntPtr]::Zero) }; & $key 0x11; & $key 0x56; Start-Sleep -Milliseconds 90; & $key 0x56 1; & $key 0x11 1; Mark "Ctrl+V"
  $left = Gone 30; Mark "gone"; Start-Sleep 2; Cut
  $title = [U]::Title($chat); $size = (Get-Item (Clip | Select-Object -First 1)).Length
  Check ($title -like "*paste:$size*") "$lang Ctrl+V puts the whole video in the chat" $title
  Check ($title -like "*said $($line.Length)*") "$lang every key pressed meanwhile reached the chat" $title
  Check ($left -lt 12) "$lang it leaves on its own" "$([math]::Round($left, 1)) s after Ctrl+V"

  # Two: dragged from the small window to the chat, in place of Ctrl+V.
  [U]::Glide(700, 860, 300); Left; Start-Sleep 1; Film "$tag-drag"
  [void](Compress $capy); $h = Small; Mark "small window"; [void](Ready); Mark "ready"; Start-Sleep -Milliseconds 1700
  $r = [U]::Seen($h); $k = [U]::GetDpiForWindow($h) / 96
  [U]::Glide($r.L + 92 * $k, $r.T + 65 * $k, 700); Start-Sleep -Milliseconds 500; [U]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 200
  [U]::Glide($c.L + 330, $c.T + 330, 1100); Start-Sleep -Milliseconds 400; Shot "$tag-dragging"; [U]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Mark "dropped"
  $left = Gone 30; Mark "gone"; Start-Sleep 2; Cut; $title = [U]::Title($chat); $size = (Get-Item (Clip | Select-Object -First 1)).Length
  Check ($title -like "*drop:$size*") "$lang the video can be dragged to the chat" $title
  Check (Test-Path (Clip | Select-Object -First 1)) "$lang dragging leaves the file where it was" "$(Clip)"

  # Three: closed with the mouse, and cancelled in the middle.
  [U]::Glide(700, 860, 300); Left; [void](Compress $zombie); $h = Small; Start-Sleep 2; $r = [U]::Seen($h); $k = [U]::GetDpiForWindow($h) / 96; $before = @(Get-ChildItem $dir).Count
  [U]::Glide($r.Rr - 26 * $k, $r.T + 26 * $k, 500); Start-Sleep -Milliseconds 300; Shot "$tag-cancel"; Left; $left = Gone 12; Start-Sleep 1
  Check (@(Get-ChildItem $dir).Count -le $before -and -not @(Get-Process ffmpeg -ErrorAction SilentlyContinue).Count) "$lang cancelling stops it and leaves nothing behind" "$([math]::Round($left, 1)) s, $((Get-ChildItem $dir).Name -join ' | ')"
  $folder.Quit(); [void](Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { [U]::Title($_.MainWindowHandle) -like "Bia*" } | ForEach-Object { $_.CloseMainWindow() }); Start-Sleep 3
}
"$script:bad failed"; exit [math]::Min(1, $script:bad)
