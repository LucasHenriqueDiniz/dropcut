# What the right-click menu looks like here, and whether Shift opens the full one.
param([string]$out = "$env:RUNNER_TEMP\out", [string]$tag = "menu")
Add-Type -A System.Windows.Forms, System.Drawing
Add-Type -Name M -Namespace U -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern bool MoveWindow(System.IntPtr h, int x, int y, int w, int q, bool r);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, System.UIntPtr e);'
Add-Type -A UIAutomationClient, UIAutomationTypes
function Shot($name) { $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$out\$tag-$name.png") }
function Right { [U.M]::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [U.M]::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero) }
Get-Process dropcut -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process explorer.exe "C:\Clips"; Start-Sleep 7
$shell = New-Object -ComObject Shell.Application
$window = $shell.Windows() | Where-Object { $_.LocationURL -like "*Clips*" } | Select-Object -First 1
[U.M]::MoveWindow([IntPtr]$window.HWND, 0, 0, 1000, 740, $true) | Out-Null; [U.M]::SetForegroundWindow([IntPtr]$window.HWND) | Out-Null; Start-Sleep 1
$root = [Windows.Automation.AutomationElement]::FromHandle([IntPtr]$window.HWND)
$cond = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ControlTypeProperty), ([Windows.Automation.ControlType]::ListItem)
$item = $root.FindAll("Descendants", $cond) | Where-Object { $_.Current.Name -like "partida*" } | Select-Object -First 1
$at = $item.Current.BoundingRectangle; "file at $at"
[U.M]::SetCursorPos([int]($at.X + 60), [int]($at.Y + $at.Height / 2)) | Out-Null; Start-Sleep 1
Right; Start-Sleep 3; Shot "click"
[Windows.Forms.SendKeys]::SendWait("{ESC}{ESC}"); Start-Sleep 1
[U.M]::keybd_event(0x10, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 100; Right; Start-Sleep -Milliseconds 200; [U.M]::keybd_event(0x10, 0, 2, [UIntPtr]::Zero); Start-Sleep 3; Shot "shift-click"
[Windows.Forms.SendKeys]::SendWait("{ESC}{ESC}"); Start-Sleep 1
"verbs of the shell: " + (($window.Document.Folder.Items() | Where-Object { $_.Name -like "partida*" } | Select-Object -First 1).Verbs() | ForEach-Object Name | Where-Object { $_ }) -join " | "
$window.Quit()
