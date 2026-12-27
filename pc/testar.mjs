// testar.mjs <pasta> <fase>     Dirige o DropCut instalado por dentro. Fases: videos, antiga, menu, atualizacao, um, varios, corte, salvar, teclado, memoria
import { createRequire } from 'node:module';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const [work, phase] = process.argv.slice(2);
const { chromium } = createRequire(path.join(work, 'x.js'))('playwright-core');
const BIN = path.join(process.env.LOCALAPPDATA, 'DropCut'), APP = path.join(BIN, 'dropcut.exe'), CONFIG = path.join(process.env.APPDATA, 'com.dropcut.desktop');
const PHOTOS = path.join(work, 'fotos'), V = path.join(work, 'vídeos de teste çã'), PASTED = path.join(work, 'colado'), PORT = 9337, MIB = 1048576;
for (const folder of [PHOTOS, V, PASTED]) fs.mkdirSync(folder, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-STA', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -A System.Windows.Forms; ${code}`], { encoding: 'utf8' }).trim();
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
let failures = 0;
const say = (line) => { console.log(line); fs.appendFileSync(path.join(work, 'relatorio.txt'), `${line}\n`); };
const report = (ok, name, detail = '') => { if (!ok) failures++; say(`${ok ? 'PASSOU' : 'FALHOU'}  ${name}${detail ? `: ${detail}` : ''}`); };
const clip = (n) => path.join(V, `partida ${n}.mp4`);
const SMALL = path.join(V, 'férias & pôr do sol (1) 🎬.mp4');
const out = (file) => path.join(V, `20mb_${path.basename(file)}`);
const probe = (file) => { const d = JSON.parse(execFileSync(path.join(BIN, 'ffprobe.exe'), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' })); const v = d.streams.find((s) => s.codec_type === 'video'); return { w: v.width, h: v.height, seconds: Number(d.format.duration), bytes: fs.statSync(file).size }; };
const read = (name, empty) => { try { return JSON.parse(fs.readFileSync(path.join(CONFIG, name), 'utf8')); } catch { return empty; } };
const files = () => ps('[Windows.Forms.Clipboard]::GetFileDropList()').split(/\r?\n/).filter(Boolean);
const menu = () => ps(`Get-ChildItem 'HKCU:\\Software\\Classes\\SystemFileAssociations\\.mp4\\shell' -ErrorAction SilentlyContinue | Where-Object PSChildName -like 'DropCut*' | ForEach-Object { $_.GetValue('') + $_.GetValue('MUIVerb') + '=>' + (Get-Item ($_.PSPath + '\\command') -ErrorAction SilentlyContinue | ForEach-Object { $_.GetValue('') }) }`).split(/\r?\n/).filter(Boolean);
const quiet = (pid) => { try { ps(`$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { $p.PriorityClass = 'BelowNormal' }`); } catch { /* ja saiu */ } };

/** O que estava copiado volta no fim, sem ser lido nem escrito em lugar nenhum. So se o que esta la agora e nosso. */
function keeper() {
  const code = `Add-Type -A System.Windows.Forms; $c = [Windows.Forms.Clipboard]; $o = $c::GetDataObject(); $n = New-Object Windows.Forms.DataObject; $k = 0
    if ($o) { foreach ($f in $o.GetFormats($false)) { try { $v = $o.GetData($f, $false); if ($v -ne $null) { $n.SetData($f, $false, $v); $k++ } } catch { } } }
    [Console]::WriteLine('pronto'); [void][Console]::ReadLine()
    $nosso = @($c::GetFileDropList() | Where-Object { $_ -like '${work}*' }).Count
    if ($nosso) { if ($k) { $c::SetDataObject($n, $true, 10, 100) } else { $c::Clear() } }
    [Console]::WriteLine("$(if ($nosso) { 'voltou o que estava copiado' } else { 'nada do teste ficou nela, nao mexi' }), $k formato(s)")`;
  const p = spawn('powershell', ['-NoProfile', '-NonInteractive', '-STA', '-Command', code], { stdio: ['pipe', 'pipe', 'ignore'] });
  let said = ''; p.stdout.on('data', (d) => { said += d; });
  return { ready: async () => { for (let i = 0; i < 100 && !said.includes('pronto'); i++) await sleep(100); }, back: async () => { p.stdin.write('\n'); p.stdin.end(); for (let i = 0; i < 100 && p.exitCode === null; i++) await sleep(100); say(`        area de transferencia: ${said.split('pronto')[1]?.trim() || 'sem resposta'}`); } };
}

async function attach(app) {
  for (let i = 0; i < 100; i++) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost/.test(p.url()));
      if (page) { await page.waitForLoadState(); const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 300))); page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300))); return { app, browser, page, errors }; }
      await browser.close();
    } catch { /* ainda nao */ }
    await sleep(150);
  }
  app.kill(); throw new Error('a porta de controle nao abriu');
}
const opened = [];
const start = (args = [], robot = true) => { const app = spawn(APP, args, { stdio: 'ignore', cwd: work, windowsVerbatimArguments: true, env: { ...process.env, ...(robot ? { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --remote-allow-origins=* --mute-audio` } : { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--mute-audio' }) } }); quiet(app.pid); opened.push(app); return app; };
const open = (args) => attach(start(args));
const invoke = (page, cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [cmd, args]);
const photo = (page, name) => page.screenshot({ path: path.join(PHOTOS, `${name}.png`) }).catch((e) => say(`        sem foto ${name}: ${String(e).slice(0, 80)}`));
async function close(s) { await invoke(s.page, 'plugin:window|close', { label: 'main' }).catch(() => {}); for (let i = 0; i < 40 && s.app.exitCode === null; i++) await sleep(250); const ok = s.app.exitCode !== null; if (!ok) s.app.kill(); return ok; }
/** Espera a janela de salvar do Windows por ate 45 s, contados do go(), e aperta nela 1 (Salvar) ou 2 (Cancelar), sem usar o teclado. */
function saver(pid, button) {
  const code = `Add-Type -Namespace D -Name W -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern System.IntPtr FindWindowEx(System.IntPtr p, System.IntPtr a, string c, string t); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint id); [DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h); [DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr h, uint m, System.IntPtr w, System.IntPtr l);'
    function Acha { $h = [IntPtr]::Zero; while (($h = [D.W]::FindWindowEx([IntPtr]::Zero, $h, '#32770', [NullString]::Value)) -ne [IntPtr]::Zero) { $id = 0; [void][D.W]::GetWindowThreadProcessId($h, [ref]$id); if ($id -eq ${pid} -and [D.W]::IsWindowVisible($h)) { $h } } }
    [Console]::WriteLine('pronto'); [void][Console]::ReadLine(); $w = [Diagnostics.Stopwatch]::StartNew(); $n = 0
    while ($w.ElapsedMilliseconds -lt 45000) { $n = @(Acha).Count; if ($n) { break }; Start-Sleep -Milliseconds 40 }
    if (-not $n) { [Console]::WriteLine('fim 0'); exit }
    $ms = $w.ElapsedMilliseconds; Start-Sleep -Milliseconds 1200; $n = @(Acha).Count
    for ($i = 1; $i -le 6; $i++) { Acha | ForEach-Object { [void][D.W]::PostMessage($_, 0x111, [IntPtr]${button}, [IntPtr]::Zero) }; Start-Sleep -Milliseconds 700; if (-not @(Acha).Count) { break } }
    [Console]::WriteLine("fim $n $ms $i")`;
  const p = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', code], { stdio: ['pipe', 'pipe', 'ignore'] });
  let said = ''; p.stdout.on('data', (d) => { said += d; });
  const until = async (word, ms) => { for (let i = 0; i < ms / 50 && !said.includes(word); i++) await sleep(50); };
  return { ready: () => until('pronto', 30_000), go: () => { p.stdin.write('\n'); p.stdin.end(); }, done: async () => { await until('fim', 60_000); await sleep(50); const [n = 0, ms = 0, presses = 0] = (said.split('fim ')[1] ?? '').trim().split(' ').map(Number); return { n, ms, presses }; } };
}
/** As alcas nos 2 s e 14 s, e o clique no botao, com a hora em que ele chegou. */
async function cutAndClick(s, button, click = (b) => b.click()) {
  const { page } = s; page.setDefaultTimeout(30_000);
  await page.locator('.dock .main').waitFor(); await page.waitForFunction(() => document.querySelectorAll('.shots i[style]').length > 0, null, { timeout: 60_000 });
  await page.locator('.grip').first().focus(); for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.locator('.grip.end').focus(); for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft');
  await sleep(1200); const [from, to] = await Promise.all(['.grip:not(.end)', '.grip.end'].map(async (g) => Number(await page.locator(g).first().getAttribute('aria-valuenow'))));
  await page.evaluate(() => { window.clicks = 0; document.querySelector('.dock .main').addEventListener('click', () => { window.clicks++; }, true); });
  const w = saver(s.app.pid, button); await w.ready();
  return { from, to, go: async () => { w.go(); await click(page.locator('.dock .main')); return { clicks: await page.evaluate(() => window.clicks), ...await w.done() }; } };
}
const main = () => menu().find((line) => /"%1"$/.test(line) && !/--/.test(line))?.split('=>')[1] ?? '';
const argsFor = (file) => [main().replace(/^"[^"]+"\s*/, '').replace('%1', file)];

const phases = {
  async videos() {
    const make = (args) => { const r = spawnSync(path.join(BIN, 'ffmpeg.exe'), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); };
    const silent = ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];
    make(['-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=60:d=20,noise=alls=22:allf=t', ...silent, '-c:v', 'libx264', '-threads', '4', '-preset', 'ultrafast', '-b:v', '45M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip(1)]);
    for (const n of [2, 3]) make(['-ss', String(n * 2), '-i', clip(1), '-t', '10', '-c', 'copy', clip(n)]);
    make(['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=8', ...silent, '-c:v', 'libx264', '-threads', '4', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', SMALL]);
    say(`        videos: ${[clip(1), clip(2), clip(3), SMALL].map((f) => `${(fs.statSync(f).size / MIB).toFixed(1)} MB`).join(', ')}`);
  },
  /** Na 0.2.3: ajustes diferentes do padrao e um video no historico. */
  async antiga() {
    const s = await open(); await sleep(2500);
    say(`        versao antiga aberta: ${await invoke(s.page, 'plugin:app|version')}; menu com ${menu().length} linhas`);
    const now = await invoke(s.page, 'get_settings');
    await invoke(s.page, 'save_settings', { settings: { ...now, output_filename_template: '{target}mb_{name}', timeline_thumbnail_count: 7, auto_open_output_folder: false } });
    await s.page.evaluate(() => localStorage.setItem('dropcut.onboarding.v1', 'done')); await sleep(500); await close(s);
    const k = keeper(); await k.ready();
    const line = menu().find((l) => l.includes('discord-free-20'))?.split('=>')[1];
    const app = start([line.replace(/^"[^"]+"\s*/, '').replace('%1', SMALL)], false);
    for (let i = 0; i < 120 && app.exitCode === null; i++) await sleep(250);
    report(fs.existsSync(out(SMALL)), 'a 0.2.3 funciona antes de atualizar'); fs.rmSync(out(SMALL), { force: true }); await k.back();
    await phases.antes();
  },
  async antes() {
    const kept = { settings: read('settings.json', {}), presets: read('presets.json', []), history: read('history.json', []) };
    fs.writeFileSync(path.join(work, 'antes.json'), JSON.stringify(kept));
    say(`        no PC: ${Object.keys(kept.settings).length} ajustes, ${kept.presets.length} tamanhos, ${kept.history.length} no historico`);
  },
  async menu() {
    const lines = menu(); const labels = lines.map((l) => l.split('=>')[0]);
    report(lines.length === 2 && /Discord.*20 MB/.test(labels.join()) && main().includes(APP), 'o menu novo aparece sem abrir o programa', labels.join(' | '));
  },
  async atualizacao() {
    const before = JSON.parse(fs.readFileSync(path.join(work, 'antes.json'), 'utf8'));
    const s = await open(); await sleep(3000); await photo(s.page, '01-depois-de-atualizar');
    report(await invoke(s.page, 'plugin:app|version') === process.env.VERSAO, 'abre na versao nova', await invoke(s.page, 'plugin:app|version'));
    const settings = await invoke(s.page, 'get_settings'), presets = await invoke(s.page, 'load_presets'), history = await invoke(s.page, 'load_history');
    const lost = Object.entries(before.settings).filter(([key, value]) => JSON.stringify(settings[key]) !== JSON.stringify(value)).map(([key]) => key);
    report(lost.length === 0, 'os ajustes continuam', lost.length ? `mudou ${lost}` : `${Object.keys(before.settings).length} iguais`);
    report(before.presets.every((o) => presets.some((n) => n.id === o.id && n.targetMiB === o.targetMiB && n.visible === o.visible)), 'os tamanhos continuam', `${before.presets.length} antes, ${presets.length} agora`);
    const kept = before.history.filter((o) => fs.existsSync(o.outputPath));
    report(history.length === kept.length && kept.every((o) => history.some((n) => n.outputPath === o.outputPath)), 'o historico continua', `${before.history.length} antes, ${kept.length} com o arquivo ainda no PC, ${history.length} agora`);
    say(`        por cima da tela: ${(await s.page.locator('[role=dialog]').allInnerTexts()).join(' / ').replace(/\s+/g, ' ').slice(0, 260) || 'nada'}`);
    await s.page.evaluate(() => localStorage.setItem('dropcut.onboarding.v1', 'done')); await s.page.reload(); await sleep(2500); await photo(s.page, '01b-inicio');
    for (let i = 0; i < 3 && await s.page.locator('[role=dialog]').count(); i++) { await s.page.keyboard.press('Escape'); await sleep(600); }
    const word = { pt: 'Tamanhos', es: 'Tamaños', en: 'Sizes' }[String(before.settings.locale ?? '').slice(0, 2)];
    const seen = await s.page.locator('.bar a[href="/sizes"]').evaluate((a) => [a.textContent, a.title, a.getAttribute('aria-label')].join(' '));
    if (word) report(seen.includes(word), 'o idioma continua', `${before.settings.locale}, ${seen.trim()}`);
    if (history.length) { await s.page.locator('.bar a[href="/history"]').click(); await sleep(2500); report(!/undefined|NaN|Invalid/.test(await s.page.locator('body').innerText()), 'o historico antigo abre na tela nova'); }
    // Daqui em diante os videos do teste saem ao lado do original, com nome conhecido.
    await invoke(s.page, 'save_settings', { settings: { ...settings, default_output: 'same_folder', output_filename_template: '{target}mb_{name}', auto_open_output_folder: false } });
    await s.page.evaluate(() => localStorage.setItem('dropcut.onboarding.v1', 'done'));
    report(menu().length === 2, 'o menu continua depois de abrir', `${menu().length} linhas`);
    report(s.errors.length === 0, 'nenhum erro na tela', s.errors.join(' | '));
    report(await close(s), 'fecha sozinho');
  },
  async um() {
    const k = keeper(); await k.ready(); const began = Date.now();
    try {
      const s = await open(argsFor(clip(1))); let shown = false, said = '';
      const size = await s.page.evaluate(() => ({ w: innerWidth, h: innerHeight, right: screen.availLeft + screen.availWidth - (screenX + outerWidth), low: screen.availTop + screen.availHeight - (screenY + outerHeight) }));
      report(size.w === 480 && size.h === 180, 'a janelinha abre no canto', JSON.stringify(size));
      while (s.app.exitCode === null && Date.now() - began < 180_000) {
        const at = await s.page.locator('[role=progressbar]').getAttribute('aria-valuenow', { timeout: 300 }).catch(() => null);
        if (!shown && Number(at) >= 25) { shown = true; await photo(s.page, '02-janelinha-progresso'); say(`        no meio: ${(await s.page.locator('section').innerText().catch(() => '')).replace(/\n+/g, ' | ')}`); }
        if (await s.page.locator('.corner.done.ended').count().catch(() => 0)) { await sleep(1200); await photo(s.page, '03-janelinha-pronto'); said = (await s.page.locator('section').innerText().catch(() => '')).replace(/\n+/g, ' | '); break; }
        await sleep(120);
      }
      const took = (Date.now() - began) / 1000, copied = files();
      report(shown && /MB/.test(said), 'mostra o progresso e o pronto', `${said}; ${took.toFixed(1)} s para ${(fs.statSync(clip(1)).size / MIB).toFixed(0)} MB`);
      const p = probe(out(clip(1))); report(p.bytes < 20 * MIB && p.h === 1080, 'fica abaixo de 20 MB', `${(p.bytes / MIB).toFixed(2)} MB, ${p.w}x${p.h}, ${p.seconds.toFixed(1)} s`);
      report(copied.length === 1 && copied[0] === out(clip(1)), 'o video pronto esta copiado');
      ps(`(New-Object -ComObject Shell.Application).NameSpace('${PASTED}').Self.InvokeVerb('Paste')`); const landed = path.join(PASTED, path.basename(out(clip(1))));
      for (let i = 0; i < 40 && !(fs.existsSync(landed) && fs.statSync(landed).size === p.bytes); i++) await sleep(250);
      report(fs.existsSync(landed) && sha(landed) === sha(out(clip(1))), 'colar entrega o video inteiro');
      for (let i = 0; i < 80 && s.app.exitCode === null; i++) await sleep(250);
      report(s.app.exitCode !== null, 'a janelinha sai sozinha', `${((Date.now() - began) / 1000 - took).toFixed(1)} s depois de pronto`); if (s.app.exitCode === null) s.app.kill();
    } finally { await k.back(); }
  },
  async varios() {
    const k = keeper(); await k.ready(); const began = Date.now(), all = [clip(2), clip(3), SMALL];
    try {
      const first = start(argsFor(all[0])), others = all.slice(1).map((f) => start(argsFor(f), false)); const s = await attach(first); let mid = false, said = '';
      while (first.exitCode === null && Date.now() - began < 180_000) {
        const at = await s.page.locator('[role=progressbar]').getAttribute('aria-valuenow', { timeout: 300 }).catch(() => null);
        if (!mid && Number(at) >= 20) { mid = true; await photo(s.page, '04-varios-progresso'); }
        if (await s.page.locator('.corner.done.ended').count().catch(() => 0)) { await sleep(1200); await photo(s.page, '05-varios-pronto'); said = (await s.page.locator('section').innerText().catch(() => '')).replace(/\n+/g, ' | '); break; }
        await sleep(120);
      }
      report(others.every((o) => o.exitCode !== null), 'tres videos, uma janelinha so', said);
      const copied = files(); report(copied.length === 3 && all.every((f) => copied.includes(out(f)) && fs.statSync(out(f)).size < 20 * MIB), 'os tres prontos e copiados', `${copied.length} em ${((Date.now() - began) / 1000).toFixed(1)} s`);
      for (let i = 0; i < 80 && first.exitCode === null; i++) await sleep(250);
      report(first.exitCode !== null && !fs.readdirSync(V).some((n) => n.startsWith('dropcut-exporting-')), 'sai sozinha e nao deixa sobra'); if (first.exitCode === null) first.kill();
    } finally { await k.back(); }
  },
  /** Pela tela: alcas, botao e a janela de salvar do Windows, que recebe o "Salvar" sem usar o teclado. */
  async corte() {
    const k = keeper(); await k.ready();
    try {
      const s = await open([`--edit "${clip(1)}"`]), { page } = s; page.setDefaultTimeout(30_000);
      const cut = await cutAndClick(s, 1), { from, to } = cut;
      await photo(page, '06-corte'); report(from > 1 && from < 5 && to > 10 && to < 18, 'as alcas cortam', `${from} s ate ${to} s`);
      const target = path.join(V, '20mb_partida 1 corte.mp4'); fs.rmSync(out(clip(1)), { force: true });
      const save = await cut.go(); report(save.clicks === 1 && save.n === 1, 'o botao abre a janela de salvar', `${save.clicks} clique, ${save.n} janela, ${save.ms} ms depois, fechou na vez ${save.presses}`);
      if (!save.n) { await photo(page, '06b-sem-janela'); throw new Error(`na tela: ${(await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400)}; erros: ${s.errors.join(' | ')}`); }
      await page.locator('[role=progressbar], .dock.ready').first().waitFor(); await sleep(500); await photo(page, '07-comprimindo');
      await page.locator('.dock.ready').waitFor({ timeout: 120_000 }); await sleep(1500); await photo(page, '08-pronto');
      const made = files()[0] ?? target, p = probe(made);
      report(made.startsWith(V) && Math.abs(p.seconds - (to - from)) < 0.15 && p.bytes < parseInt(path.basename(made)) * MIB, 'o corte sai com a duracao certa e no tamanho escolhido', `${p.seconds.toFixed(2)} s, ${(p.bytes / MIB).toFixed(2)} MB de ${parseInt(path.basename(made))}`);
      await page.locator('.dock.ready .main').click(); await page.locator('.home').waitFor(); await sleep(1800); await photo(page, '09-inicio');
      report(s.errors.length === 0, 'nenhum erro na tela', s.errors.join(' | ')); report(await close(s), 'fecha sozinho');
    } finally { await k.back(); }
  },
  /** So mede: quanto a janela de salvar demora, VEZES vezes, e quantas abrem com dois cliques (DUPLO=1). Sempre cancela. */
  async salvar() {
    const times = Number(process.env.VEZES ?? 5), seen = [];
    const first = await open(); await sleep(2500); await first.page.evaluate(() => localStorage.setItem('dropcut.onboarding.v1', 'done')); await sleep(500); await close(first);
    for (let i = 0; i < times + (process.env.DUPLO ? 1 : 0); i++) {
      const twice = i === times, s = await open([`--edit "${clip(1)}"`]); const cut = await cutAndClick(s, 2, twice ? (b) => b.dblclick() : undefined), save = await cut.go();
      if (!twice) seen.push(save); else report(save.clicks === 2 && save.n === 1, 'dois cliques abrem uma janela so', `${save.n}`);
      say(`        ${twice ? 'dois cliques' : `vez ${i + 1}`}: ${save.clicks} clique(s), ${save.n} janela(s), ${save.ms} ms`);
      if (!save.n) { await photo(s.page, `06c-sem-janela-${i}`); say(`        na tela: ${(await s.page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 300)}; erros: ${s.errors.join(' | ')}`); }
      await sleep(600); await close(s);
    }
    report(seen.every((x) => x.clicks === 1 && x.n === 1), 'o botao abre a janela de salvar todas as vezes', `${seen.map((x) => x.ms).join(', ')} ms`);
  },
  /** Com as janelas de arquivo do Windows quebradas (quebra.ps1): o que a pessoa ve, e se o video sai mesmo assim. */
  async semjanela() {
    const first = await open(); await sleep(2500); await first.page.evaluate(() => localStorage.setItem('dropcut.onboarding.v1', 'done')); await first.page.reload(); await sleep(1500);
    await first.page.locator('.home .main').click(); await sleep(1500);
    const said = await first.page.locator('[role=alert]').allInnerTexts(); report(said.length > 0, 'escolher video: diz que a janela nao abriu', said.join(' | ')); await photo(first.page, '20-escolher'); await close(first);
    const s = await open([`--edit "${clip(1)}"`]), { page } = s, cut = await cutAndClick(s, 1), before = fs.readdirSync(V);
    await page.locator('.dock .main').click(); await sleep(2500); await photo(page, '21-salvar');
    const question = page.getByRole('dialog'); const asks = await question.count(); report(asks === 1, 'Compress: pergunta onde salvar', asks ? (await question.innerText()).replace(/\n+/g, ' | ') : 'nada na tela');
    if (asks) {
      await question.locator('.main').click(); await page.locator('.dock.ready').waitFor({ timeout: 120_000 }); await sleep(800); await photo(page, '22-pronto');
      const made = fs.readdirSync(V).filter((name) => !before.includes(name)), p = made[0] && probe(path.join(V, made[0]));
      report(made.length === 1 && Math.abs(p.seconds - (cut.to - cut.from)) < 0.15 && p.bytes < parseInt(made[0]) * MIB, 'o corte sai na pasta do video', `${made.join(', ')}: ${p?.seconds.toFixed(2)} s, ${(p?.bytes / MIB).toFixed(2)} MB`);
    }
    await close(s);
  },
  /** Com a janela que o rustyfiles poe no lugar da do Windows, a que o dono do PC ve. No PC so abre e cancela; com ACEITAR=1 (GitHub) exporta e escolhe um video. */
  async rustyfiles() {
    delete process.env.RUSTYFILES_WINDOWS_DIALOG;
    const picker = async (args) => {
      const p = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'picker.ps1'), ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
      let said = ''; for (const out of [p.stdout, p.stderr]) out.on('data', (d) => { said += d; });
      const until = async (word, ms) => { for (let i = 0; i < ms / 50 && !said.includes(word) && p.exitCode === null; i++) await sleep(50); };
      await until('pronto', 30_000);
      return { go: () => { p.stdin.write('\n'); p.stdin.end(); }, done: async () => { await until('fim ', 60_000); await sleep(100); return said.split('pronto')[1]?.trim().replace(/\s+/g, ' ') || said.slice(0, 400) || 'sem resposta'; } };
    };
    const good = (said) => /abriu=sim/.test(said) && /controlou=sim/.test(said);
    if (!process.env.ACEITAR) {
      const calm = async (page) => (await page.locator('[role=dialog], [role=alert]').allInnerTexts()).join(' | ').replace(/\n+/g, ' | ');
      const s = await open([`--edit "${clip(1)}"`]); await cutAndClick(s, 2); const before = fs.readdirSync(V).join();
      const name = path.basename(await invoke(s.page, 'suggest_output_path', { inputPath: clip(1), targetMib: 10 }));
      const w = await picker(['2', '-esperado', name, '-foto', path.join(PHOTOS, '30-rustyfiles-salvar.png')]); w.go(); await s.page.locator('.dock .main').click(); const saved = await w.done(); await sleep(1200);
      report(good(saved), 'rustyfiles: a janela de salvar abre e cancela', saved); const after = await calm(s.page);
      report(!after && await s.page.locator('.dock .main').isEnabled() && fs.readdirSync(V).join() === before, 'rustyfiles: cancelar volta ao corte, sem aviso e sem arquivo', after); report(await close(s), 'fecha sozinho');
      const h = await open(); await h.page.locator('.home .main').waitFor(); await sleep(1200);
      const o = await picker(['2', '-foto', path.join(PHOTOS, '31-rustyfiles-abrir.png')]); o.go(); await h.page.locator('.home .main').click(); const opened = await o.done(); await sleep(1200);
      report(good(opened), 'rustyfiles: a janela de escolher video abre e cancela', opened); const calmHome = await calm(h.page);
      report(!calmHome && await h.page.locator('.home .main').isEnabled(), 'rustyfiles: cancelar volta ao inicio, sem aviso', calmHome); report(await close(h), 'fecha sozinho');
      return;
    }
    const s = await open([`--edit "${clip(1)}"`]), { page } = s, cut = await cutAndClick(s, 2), before = fs.readdirSync(V);
    const size = (await invoke(page, 'load_presets')).find((x) => x.id === 'discord-free')?.targetMiB ?? 10; const name = path.basename(await invoke(page, 'suggest_output_path', { inputPath: clip(1), targetMib: size }));
    const w = await picker(['1', '-esperado', name, '-foto', path.join(PHOTOS, '30-rustyfiles-salvar.png')]); w.go(); await page.locator('.dock .main').click(); const saved = await w.done();
    const problem = await page.getByRole('dialog').count() ? (await page.getByRole('dialog').innerText()).replace(/\n+/g, ' | ') : '';
    report(/abriu=sim/.test(saved) && !problem, 'rustyfiles: a janela de salvar abre', `${saved}${problem && `; na tela: ${problem}`}`);
    if (good(saved)) {
      await page.locator('.dock.ready').waitFor({ timeout: 90_000 }); const made = fs.readdirSync(V).filter((n) => !before.includes(n)), p = made[0] && probe(path.join(V, made[0]));
      report(made.length === 1 && made[0] === name && Math.abs(p.seconds - (cut.to - cut.from)) < 0.15 && p.bytes < size * MIB, 'rustyfiles: o corte sai onde ela mandou', `${made.join(', ')}: ${p?.seconds.toFixed(2)} s, ${(p?.bytes / MIB).toFixed(2)} MB`);
      await page.locator('.dock.ready .main').click(); await page.locator('.home').waitFor(); await sleep(1200);
      const o = await picker(['1', '-nome', SMALL, '-foto', path.join(PHOTOS, '31-rustyfiles-abrir.png')]); o.go(); await page.locator('.home .main').click(); const opened = await o.done();
      report(/abriu=sim/.test(opened), 'rustyfiles: a janela de escolher video abre', opened);
      if (good(opened)) { await page.locator('.dock .main').waitFor(); report((await page.locator('body').innerText()).includes(path.basename(SMALL)), 'rustyfiles: o video escolhido abre no DropCut'); }
    } else say('        nao deu para controlar a janela: exportar e escolher com ela ficam sem teste');
    report(s.errors.length === 0, 'nenhum erro na tela', s.errors.join(' | ')); report(await close(s), 'fecha sozinho');
  },
  /** So teclas mandadas para dentro da janela: o teclado e o mouse de quem esta no PC nao sao tocados. */
  async teclado() {
    const s = await open([`--edit "${clip(1)}"`]), { page } = s; page.setDefaultTimeout(30_000);
    const press = async (key, times = 1) => { for (let i = 0; i < times; i++) await page.keyboard.press(key); await sleep(120); };
    const at = () => page.evaluate(() => { const n = document.activeElement; return n === document.body ? 'nada' : n.matches('.crate, .edit') ? n.className : n.className.split(' ').slice(0, 2).join('.') || `${n.tagName.toLowerCase()} ${n.getAttribute('href') ?? ''}`.trim(); });
    const tabTo = async (selector) => { for (let i = 0; i < 60; i++) { if (await page.evaluate((q) => document.activeElement?.matches(q), selector)) return; await press('Tab'); } throw new Error(`o Tab nao chegou em ${selector}: ${await at()}`); };
    const value = async (selector) => Number(await page.locator(selector).first().getAttribute('aria-valuenow'));
    await page.locator('.dock .main').waitFor(); await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2); await sleep(600);
    report(await at() === 'timeline', 'o video abre com o teclado na linha do tempo', await at());
    await press('Space'); await sleep(900); const playing = await page.evaluate(() => !document.querySelector('video').paused); await press('Space');
    report(playing && await page.evaluate(() => document.querySelector('video').paused), 'Espaco toca e para');
    await tabTo('.needle'); await press('Home'); await press('Shift+ArrowRight', 3); await press('i'); await press('Shift+ArrowRight', 6); await press('o');
    const cut = [await value('.grip:not(.end)'), await value('.grip.end')]; report(Math.abs(cut[0] - 3) < 0.02 && Math.abs(cut[1] - 9) < 0.02, 'I e O cortam na linha branca', cut.join(' a '));
    await tabTo('.range'); await press('Shift+ArrowRight', 2); await photo(page, '10-teclado-trecho');
    const moved = [await value('.grip:not(.end)'), await value('.grip.end')]; report(Math.abs(moved[0] - 5) < 0.02 && Math.abs(moved[1] - 11) < 0.02, 'o trecho anda inteiro', moved.join(' a '));
    await tabTo('.bar a[href="/settings"]'); await press('Enter'); await sleep(900); report(await at() === 'h1', 'os Ajustes recebem o teclado', await at());
    const before = (await invoke(page, 'get_settings')).auto_open_output_folder; const folder = page.locator('.switch').filter({ hasText: /pasta|folder|carpeta/i }).first();
    for (let i = 0; i < 60 && !(await folder.evaluate((n) => n === document.activeElement)); i++) await press('Tab');
    await press('Space'); await sleep(900); const now = (await invoke(page, 'get_settings')).auto_open_output_folder; await photo(page, '11-teclado-ajustes'); await press('Space'); await sleep(900);
    report(now === !before && (await invoke(page, 'get_settings')).auto_open_output_folder === before, 'uma chave liga, desliga e fica gravada');
    await tabTo('.title > a'); await press('Enter'); await sleep(900); report(await at() === 'timeline' && Math.abs(await value('.grip.end') - 11) < 0.02, 'a volta cai na linha do tempo, com o corte', await at());
    report(s.errors.length === 0, 'nenhum erro na tela', s.errors.join(' | ')); report(await close(s), 'fecha sozinho');
  },
  async memoria() {
    const app = start([], false);
    const text = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'memoria.ps1'), String(app.pid)], { encoding: 'utf8' }).trim(); const m = JSON.parse(text);
    say(`        aberto: ${m.aberto} MB, CPU ${m.cpu}%; minimizado: ${m.logo} MB logo, ${m.depois} MB depois de 40 s, CPU ${m.cpuMin}%`);
    report(m.depois < 25 && m.cpu < 5 && m.cpuMin < 2, 'minimizado devolve a memoria', `${m.aberto} para ${m.depois} MB`); report(m.voltou, 'volta ao abrir de novo');
    for (let i = 0; i < 40 && app.exitCode === null; i++) await sleep(250); report(app.exitCode !== null, 'fecha sozinho'); if (app.exitCode === null) app.kill();
  },
};
say(`== ${phase}`);
try { await phases[phase](); } catch (error) { report(false, phase, String(error?.stack ?? error).slice(0, 700)); }
for (const app of opened) if (app.exitCode === null && app.signalCode === null) { say(`        ficou aberto (${app.pid}), fechei`); app.kill(); }
process.exit(failures ? 1 : 0);
