# roteiro.ps1     O teste da 0.3.0 no PC: por cima da 0.2.3, botao direito, janelinha, memoria, corte, aviso do Windows. Devolve tudo no fim.
param([Parameter(Mandatory)][string]$pasta, [Parameter(Mandatory)][string]$instalador, [Parameter(Mandatory)][string]$sha, [Parameter(Mandatory)][string]$versao, [switch]$ensaio, [switch]$so)
$ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"
$aqui = $PSScriptRoot; $bin = "$env:LOCALAPPDATA\DropCut"; $cfg = "$env:APPDATA\com.dropcut.desktop"; $env:VERSAO = $versao; $falhas = 0
function Diz($t) { $l = "$(Get-Date -Format HH:mm:ss) $t"; [IO.File]::AppendAllText("$pasta\relatorio.txt", "$l`n"); $l }
function Instala($arquivo) { $w = [Diagnostics.Stopwatch]::StartNew(); $p = Start-Process $arquivo -ArgumentList "/S" -Wait -PassThru; Start-Sleep 2; Diz "instalou $(Split-Path $arquivo -Leaf): codigo $($p.ExitCode), $([int]$w.Elapsed.TotalSeconds) s, programa $((Get-Item "$bin\dropcut.exe").VersionInfo.ProductVersion)" }
function Fase($f) { $antes = $ErrorActionPreference; $ErrorActionPreference = "Continue"; & node "$aqui\testar.mjs" $pasta $f 2>&1 | ForEach-Object { "$_" }; if ($LASTEXITCODE) { $script:falhas++ }; $ErrorActionPreference = $antes }

New-Item -ItemType Directory -Force $pasta | Out-Null
if ((Get-FileHash $instalador -Algorithm SHA256).Hash -ne $sha) { throw "O instalador nao e o que saiu do GitHub." }
$guardado = "$pasta\antes"; if (Test-Path "$guardado\estado.json") { throw "Ja existe uma copia em $guardado. Rode devolver.ps1 antes de testar de novo." }
$inicio = Get-Date
try {
  & "$aqui\guardar.ps1" $guardado | Out-Null
  $estado = Get-Content "$guardado\estado.json" -Raw | ConvertFrom-Json
  Diz "antes: instalado $($estado.instalado) $($estado.versao)"
  if ($estado.versao -and -not $estado.instalado) { throw "O DropCut deste PC esta em outra pasta. Pare e avise." }
  if (@($estado.fixado | Where-Object { $_ }).Count) { throw "O DropCut esta fixado na barra de tarefas, e desinstalar tira o pino sem volta. Pare e avise." }
  if ($estado.msi) { throw "O DropCut deste PC veio do .msi. Pare e avise." }
  if (-not (Test-Path "$pasta\node_modules\playwright-core")) { cmd /c "npm install --no-audit --no-fund --prefix `"$pasta`" playwright-core@1.56.1 >nul 2>&1" }
  $aviso = Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$aqui\aviso.ps1`" `"$instalador`" `"$pasta`"" -WindowStyle Hidden -PassThru -Wait
  if (Test-Path "$pasta\aviso.txt") { Get-Content "$pasta\aviso.txt" | ForEach-Object { Diz "  $_" } }

  # 1. O caminho de quem tem a versao velha: direto para a nova, com os ajustes e o historico que estao no PC.
  if ($estado.instalado) {
    Diz "== direto da $($estado.versao)"; Fase "videos"; Fase "antes"
    Instala $instalador; Fase "menu"; Fase "atualizacao"
  } else { Instala $instalador; Fase "videos" }
  if ($so) { Fase "corte"; return }  # so no ensaio
  Fase "um"; Fase "varios"; Fase "corte"; Fase "memoria"
  # 2. Da 0.2.3 para a nova, partindo de novo do que estava no PC.
  Diz "== devolve, e agora pela 0.2.3"
  & "$aqui\devolver.ps1" $guardado | Out-Null
  $velho = "$pasta\DropCut_0.2.3_x64-setup.exe"
  Invoke-WebRequest "https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v0.2.3/DropCut-setup.exe" -OutFile $velho -UseBasicParsing
  Instala $velho; Fase "antiga"
  Instala $instalador; Fase "menu"; Fase "atualizacao"
} catch { $falhas++; Diz "PAROU: $_" } finally {
  Diz "== devolvendo"
  Get-CimInstance Win32_Process -Filter "Name='dropcut.exe'" | Where-Object { $_.ExecutablePath -eq "$bin\dropcut.exe" -and $_.CreationDate -gt $inicio } | ForEach-Object { Diz "ainda aberto: $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force }
  Start-Sleep 1
  try { & "$aqui\devolver.ps1" $guardado | ForEach-Object { Diz $_ } } catch { $falhas++; Diz "NAO DEVOLVEU TUDO: $_" }
  try { $d = @(Get-WinEvent -FilterHashtable @{ LogName = "Microsoft-Windows-Windows Defender/Operational"; Id = 1116, 1117, 1121, 5007; StartTime = $inicio } -ErrorAction Stop | Where-Object { $_.Message -match "DropCut" }); Diz "Defender falou do DropCut: $($d.Count) vez(es)"; $d | Select-Object -First 3 | ForEach-Object { Diz "  $($_.Id) $($_.Message.Substring(0, [math]::Min(400, $_.Message.Length)) -replace '\s+', ' ')" } } catch { Diz "Defender: $(if ($_.FullyQualifiedErrorId -match 'NoMatching') { 'nenhum aviso' } else { $_ })" }
  Diz "FIM: $falhas fase(s) com falha, $([math]::Round(((Get-Date) - $inicio).TotalMinutes, 1)) min"
}
exit $falhas
