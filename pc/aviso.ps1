# aviso.ps1 <instalador> <pasta>    Abre uma copia do instalador marcada como baixada da internet, le o aviso do Windows e fecha sem instalar.
param([string]$instalador, [string]$pasta)
$ErrorActionPreference = "Continue"; $saida = "$pasta\aviso.txt"; function Diz($t) { $t | Add-Content $saida -Encoding UTF8 }
Add-Type -A UIAutomationClient, UIAutomationTypes
Add-Type -Namespace A -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr h, uint m, System.IntPtr w, System.IntPtr l);'
New-Item -ItemType Directory -Force "$pasta\baixado" | Out-Null; $copia = "$pasta\baixado\DropCut-setup.exe"; Copy-Item $instalador $copia -Force
Set-Content -Path $copia -Stream Zone.Identifier -Value "[ZoneTransfer]`r`nZoneId=3`r`nHostUrl=https://github.com/LucasHenriqueDiniz/dropcut/releases"
$raiz = [Windows.Automation.AutomationElement]::RootElement; $todas = [Windows.Automation.Condition]::TrueCondition
function Janelas { @($raiz.FindAll("Children", $todas) | ForEach-Object { [pscustomobject]@{ h = $_.Current.NativeWindowHandle; id = $_.Current.ProcessId; e = $_ } }) }
$antes = @(Janelas | ForEach-Object h)
$quem = Start-Process powershell -ArgumentList "-NoProfile -Command `"Start-Process -FilePath '$copia'`"" -WindowStyle Hidden -PassThru
$achou = $false
for ($i = 0; $i -lt 60 -and -not $achou; $i++) {
  Start-Sleep -Milliseconds 400
  foreach ($j in Janelas | Where-Object { $antes -notcontains $_.h }) {
    $p = Get-Process -Id $j.id -ErrorAction SilentlyContinue; if ("$($p.Name)" -notmatch "smartscreen|DropCut-setup|consent") { continue }
    Start-Sleep 1; $achou = $true
    $textos = @($j.e.FindAll("Descendants", $todas) | ForEach-Object { $_.Current.Name } | Where-Object { $_ } | Select-Object -Unique)
    Diz "aviso do Windows, janela de $($p.Name): $($j.e.Current.Name) | $($textos -join ' | ')"
    [void][A.W]::PostMessage([IntPtr]$j.h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero); break
  }
}
if (-not $achou) { Diz "nenhum aviso do Windows em 24 s" }
Start-Sleep 1
# So o que esta copia abriu.
Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $copia } | ForEach-Object { Diz "o instalador ficou aberto ($($_.ProcessId)); fechado sem instalar"; Stop-Process -Id $_.ProcessId -Force }
if (-not $quem.HasExited) { Stop-Process -Id $quem.Id -Force -ErrorAction SilentlyContinue }
