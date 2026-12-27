# Presses the keys of Windows itself, and reads what the test needs back. One line in, one line of base64 out.
[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::InputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, Microsoft.VisualBasic
Add-Type -Namespace Win -Name Keys -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder t, int n); [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern short VkKeyScan(char c);'
function Key($code, $up) { [Win.Keys]::keybd_event($code, 0, ($(if (($code -ge 0x21 -and $code -le 0x28) -or $code -eq 0x2D) { 1 } else { 0 }) -bor $(if ($up) { 2 } else { 0 })), [UIntPtr]::Zero); Start-Sleep -Milliseconds 15 }
$names = @{ TAB = 0x09; ESC = 0x1B; HOME = 0x24; END = 0x23; LEFT = 0x25; UP = 0x26; RIGHT = 0x27; DOWN = 0x28; PGUP = 0x21; PGDN = 0x22; F5 = 0x74 }
# The keys go in as a keyboard sends them. SendKeys holds the keyboard with a hook of its own, and NVDA cannot pass them on.
function Press($text) {
  $held = @(); $i = 0
  while ($i -lt $text.Length) {
    $c = $text[$i]
    if ('+^%'.Contains($c)) { $held += @{ '+' = 0x10; '^' = 0x11; '%' = 0x12 }["$c"]; $i++; continue }
    $extra = @()
    if ($c -eq '{') { $end = $text.IndexOf('}', $i); $code = $names[$text.Substring($i + 1, $end - $i - 1)]; $i = $end }
    elseif ($c -eq '~') { $code = 0x0D }
    else { $scan = [Win.Keys]::VkKeyScan($c); $code = $scan -band 0xFF; if ($scan -band 0x100) { $extra = @(0x10) } }
    foreach ($m in $held + $extra) { Key $m }
    Key $code; Key $code 1
    foreach ($m in $held + $extra) { Key $m 1 }
    $held = @(); $i++; if ($env:READER -ne 'none') { Start-Sleep -Milliseconds 90 }
  }
}
while ($null -ne ($line = [Console]::ReadLine())) {
  $verb, $rest = $line -split ' ', 2; $answer = ''
  try {
    switch ($verb) {
      'keys' { Press $rest }
      'front' { [Microsoft.VisualBasic.Interaction]::AppActivate([int]$rest) }
      'who' { $h = [Win.Keys]::GetForegroundWindow(); $p = 0; $null = [Win.Keys]::GetWindowThreadProcessId($h, [ref]$p); $t = New-Object Text.StringBuilder 200; $null = [Win.Keys]::GetWindowText($h, $t, 200); $answer = "$((Get-Process -Id $p).ProcessName): $t" }
      'narrator' { [Windows.Forms.Clipboard]::Clear(); Key 0x2D; Key 0x11; Key 0x58; Key 0x58 1; Key 0x11 1; Key 0x2D 1; Start-Sleep -Milliseconds 350; $answer = [Windows.Forms.Clipboard]::GetText() }
      'files' { $answer = @([Windows.Forms.Clipboard]::GetFileDropList()) -join '|' }
      'menu' { $answer = @(Get-ChildItem 'HKCU:\Software\Classes\SystemFileAssociations\.mp4\shell' -ErrorAction SilentlyContinue | ForEach-Object { "$($_.GetValue(''))$($_.GetValue('MUIVerb'))" }) -join '|' }
      'photo' { $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save($rest) }
    }
  } catch { $answer = "ERRO $_" }
  [Console]::WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$answer")))
}
