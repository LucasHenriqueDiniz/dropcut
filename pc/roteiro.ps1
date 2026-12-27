# roteiro.ps1     O teste da 0.3.2 no PC: por cima da versao instalada, botao direito, janelinha, corte, dois cliques, janela do rustyfiles, teclado e aviso do Windows; depois pela 0.3.1. Devolve tudo no fim.
param([Parameter(Mandatory)][string]$pasta, [Parameter(Mandatory)][string]$instalador, [Parameter(Mandatory)][string]$sha, [Parameter(Mandatory)][string]$versao, [switch]$ensaio, [switch]$so, [string]$limite)
$ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"
$aqui = $PSScriptRoot; $bin = "$env:LOCALAPPDATA\DropCut"; $cfg = "$env:APPDATA\com.dropcut.desktop"; $env:VERSAO = $versao; $falhas = 0
# O rustyfiles troca a janela de salvar dos outros programas pela dele. Isto pede a do Windows, so para o que este roteiro abre.
$env:RUSTYFILES_WINDOWS_DIALOG = "1"
function Diz($t) { $l = "$(Get-Date -Format HH:mm:ss) $t"; [IO.File]::AppendAllText("$pasta\relatorio.txt", "$l`n"); $l }
function Instala($arquivo) { if ((Resta) -lt 60) { throw "O horario acabou antes de instalar." }; $w = [Diagnostics.Stopwatch]::StartNew(); $p = Start-Process $arquivo -ArgumentList "/S" -Wait -PassThru; Start-Sleep 2; Diz "instalou $(Split-Path $arquivo -Leaf): codigo $($p.ExitCode), $([int]$w.Elapsed.TotalSeconds) s, programa $((Get-Item "$bin\dropcut.exe").VersionInfo.ProductVersion)" }
# -limite HH:mm: um minuto antes disso tudo ja tem que estar devolvido, e devolver leva ate 40 s. Uma fase que passaria da hora e fechada no meio.
$fim = if ($limite) { (Get-Date).Date.Add([TimeSpan]$limite).AddSeconds(-105) }
function Resta { if ($fim) { [int]($fim - (Get-Date)).TotalSeconds } else { 900 } }
function Fase($f) {
  $resta = Resta; if ($resta -lt 5) { throw "O horario acabou antes da fase $f." }
  $p = Start-Process node -ArgumentList "`"$aqui\testar.mjs`" `"$pasta`" $f" -NoNewWindow -PassThru; $null = $p.Handle
  if (-not $p.WaitForExit($resta * 1000)) { Stop-Process -Id $p.Id -Force; throw "O horario acabou no meio da fase $f." }
  if ($p.ExitCode) { $script:falhas++ }
}

New-Item -ItemType Directory -Force $pasta | Out-Null
if ((Get-FileHash $instalador -Algorithm SHA256).Hash -ne $sha) { throw "O instalador nao e o que saiu do GitHub." }
$guardado = "$pasta\antes"; if (Test-Path "$guardado\estado.json") { throw "Ja existe uma copia em $guardado. Rode devolver.ps1 antes de testar de novo." }
$inicio = Get-Date
try {
  & "$aqui\guardar.ps1" $guardado | Out-Null
  $estado = Get-Content "$guardado\estado.json" -Raw | ConvertFrom-Json
  Diz "antes: instalado $($estado.instalado) $($estado.versao)"
  $chave = Get-Item "HKCU:\Software\Classes\CLSID\{C0B4E2F3-BA21-4773-8DBA-335EC946EB8B}\InprocServer32" -ErrorAction SilentlyContinue; $outra = if ($chave) { $chave.GetValue("") }
  Diz "janela de salvar deste PC: $(if ($outra) { "trocada por $(Split-Path $outra -Leaf); o teste usa a do Windows" } else { 'a do Windows' })"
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
  Fase "um"; Fase "corte"; $env:VEZES = "1"; $env:DUPLO = "1"; Fase "salvar"; if ($outra -or $env:TROCADA) { Fase "rustyfiles" } else { Diz "sem rustyfiles neste PC" }; Fase "teclado"
  if ($so) { return }  # so no ensaio
  # 2. Da 0.3.1 para a nova, partindo de novo do que estava no PC.
  Diz "== devolve, e agora pela 0.3.1"
  & "$aqui\devolver.ps1" $guardado | Out-Null
  $velho = "$pasta\DropCut_0.3.1_x64-setup.exe"
  Invoke-WebRequest "https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v0.3.1/DropCut-setup.exe" -OutFile $velho -UseBasicParsing
  if ((Get-FileHash $velho -Algorithm SHA256).Hash -ne "d995040849eb7f52d0d6a1a88391e4bdfdde40aa916aada58d068ad393b4e0a6") { throw "O instalador da 0.3.1 nao e o publicado." }
  Instala $velho; Fase "antes"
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
