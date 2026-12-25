# roteiro-curto.ps1     O teste curto: atualiza, mede parado, ja cabe, grande com a placa, corte. Devolve tudo no fim.
param(
  [Parameter(Mandatory)][string]$pasta,
  [Parameter(Mandatory)][string]$instalador,
  [Parameter(Mandatory)][string]$sha,
  [Parameter(Mandatory)][string]$versao,
  [switch]$demora,  # so mede onde vao os segundos do botao direito
  [switch]$ensaio   # no GitHub: sem placa de som e com a porta que o programa de ensaio ja abre
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$aqui = $PSScriptRoot
$bin = "$env:LOCALAPPDATA\DropCut"
$cfg = "$env:APPDATA\com.dropcut.desktop"
$env:VERSAO = $versao
if ($ensaio) { $env:PORTA = "9222" }
function Diz($t) { $t | Tee-Object -FilePath "$pasta\relatorio.txt" -Append }
function Instala($arquivo, $como = "/S") {
  $p = Start-Process $arquivo -ArgumentList $como -Wait -PassThru
  Start-Sleep 3
  Diz "instalou $(Split-Path $arquivo -Leaf): codigo $($p.ExitCode), programa $((Get-Item "$bin\dropcut.exe").VersionInfo.ProductVersion)"
}
function Fase($f) { $ErrorActionPreference = "Continue"; & node "$aqui\testar.mjs" $pasta $f 2>&1 | ForEach-Object { "$_" }; if ($LASTEXITCODE) { $script:falhas++ } }

New-Item -ItemType Directory -Force $pasta | Out-Null
$falhas = 0
if ((Get-FileHash $instalador -Algorithm SHA256).Hash -ne $sha) { throw "O instalador nao e o que saiu do GitHub." }
$guardado = "$pasta\antes"
if (Test-Path "$guardado\estado.json") { throw "Ja existe uma copia em $guardado. Rode devolver.ps1 antes de testar de novo." }
# O som do PC nao muda: os videos do teste tem uma faixa de som em silencio, e o programa abre mudo.
$env:SEM_SOM = "1"
if (-not $ensaio) { Diz "som, so olhado: $(& "$aqui\som.ps1" ver)" }
try {
  & "$aqui\guardar.ps1" $guardado
  $estado = Get-Content "$guardado\estado.json" -Raw | ConvertFrom-Json
  if ($estado.versao -and -not $estado.instalado) { throw "O DropCut deste PC esta em outra pasta ($($estado.registro)). Pare e avise." }
  if (@($estado.fixado | Where-Object { $_ }).Count) { throw "O DropCut esta fixado na barra de tarefas, e desinstalar tira o pino sem volta. Pare e avise." }
  if ($estado.msi) { throw "O DropCut deste PC veio do .msi, que so sai com outro caminho. Pare e avise." }
  if (-not (Test-Path "$pasta\node_modules\playwright-core")) { cmd /c "npm install --no-audit --no-fund --prefix `"$pasta`" playwright-core@1.56.1 >nul 2>&1" }

  # Por cima da versao antiga, com os ajustes que estao no PC.
  $antiga = "$pasta\DropCut_0.1.3_x64-setup.exe"
  if (-not $estado.instalado) {
    Invoke-WebRequest "https://github.com/LucasHenriqueDiniz/dropcut/releases/download/v0.1.3/DropCut_0.1.3_x64-setup.exe" -OutFile $antiga -UseBasicParsing
    Instala $antiga
    New-Item -ItemType Directory -Force $cfg | Out-Null
    $u = New-Object Text.UTF8Encoding $false
    [IO.File]::WriteAllText("$cfg\settings.json", '{"default_output":"same_folder","default_format":"original","keep_audio_default":true,"default_preset_id":"discord-nitro","auto_open_output_folder":false,"output_filename_template":"{target}mb_{name}","timeline_thumbnail_count":9,"locale":"pt-BR"}', $u)
    [IO.File]::WriteAllText("$cfg\presets.json", '[{"id":"discord-free","label":"10 MB","targetMiB":10,"visible":true,"description":"Discord Free"},{"id":"discord-nitro","label":"50 MB","targetMiB":50,"visible":true,"description":"Nitro Basic"}]', $u)
  }
  if (-not $demora) { Fase "antiga"; Fase "parado" }
  $le = { param($f, $vazio) if (Test-Path "$cfg\$f") { [IO.File]::ReadAllText("$cfg\$f") } else { $vazio } }
  [IO.File]::WriteAllText("$pasta\ajustes-antes.json", "{""settings"":$(& $le 'settings.json' '{}'),""presets"":$(& $le 'presets.json' '[]')}", (New-Object Text.UTF8Encoding $false))
  Instala $instalador "/P"
  Fase "atualizacao"
  if ($demora) {
    Fase "videos"
    Fase "demora"
    # Instalado de novo: o primeiro clique do jeito que o Windows chama, sem o robo.
    Instala $instalador "/P"
    $env:SO_CRU = "1"; Fase "demora"; $env:SO_CRU = $null
  } else {
    Fase "parado"
    Fase "videos"
    Fase "cabe"
    Fase "grande"
    Fase "corte"
  }
} catch {
  $falhas++
  Diz "PAROU: $_"
} finally {
  Diz "== devolvendo"
  Get-CimInstance Win32_Process -Filter "Name='dropcut.exe'" | Where-Object { $_.ExecutablePath -eq "$bin\dropcut.exe" -and $_.CreationDate -gt (Get-Item $guardado).CreationTime } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Start-Sleep 1
  try { & "$aqui\devolver.ps1" $guardado | ForEach-Object { Diz $_ } } catch { $falhas++; Diz "NAO DEVOLVEU TUDO: $_" }
  if (-not $ensaio) { Diz "som no fim, so olhado: $(& "$aqui\som.ps1" ver)" }
  Diz "FIM: $falhas fase(s) com falha"
}
exit $falhas
