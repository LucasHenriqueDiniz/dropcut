// Dirige o DropCut instalado, por dentro, e confere cada promessa com ffprobe.
//   node testar.mjs <pasta de trabalho> <fase>       fases: antiga, atualizacao, desinstalar, limpo, videos, tudo, aberto, parado, cabe, grande, corte, demora
// PORTA=9222 usa a porta de um programa que ja abre com ela.
import { createRequire } from 'node:module';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [work, phase] = process.argv.slice(2);
const { chromium } = createRequire(path.join(work, 'x.js'))('playwright-core');
const BIN = path.join(process.env.LOCALAPPDATA, 'DropCut');
const APP = path.join(BIN, 'dropcut.exe');
const CONFIG = path.join(process.env.APPDATA, 'com.dropcut.desktop');
const PORT = Number(process.env.PORTA || 9337);
const PHOTOS = path.join(work, 'fotos');
const V = path.join(work, 'vídeos de teste çã');
const MIB = 1024 * 1024;
fs.mkdirSync(PHOTOS, { recursive: true });
fs.mkdirSync(V, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${code}`], { encoding: 'utf8' }).trim();
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
let failures = 0;
const report = (ok, name, detail = '') => {
  if (!ok) failures++;
  const line = `${ok ? 'PASSOU' : 'FALHOU'}  ${name}${detail ? `: ${detail}` : ''}`;
  console.log(line);
  fs.appendFileSync(path.join(work, 'relatorio.txt'), `${line}\n`);
};
const note = (text) => { console.log(`        ${text}`); fs.appendFileSync(path.join(work, 'relatorio.txt'), `        ${text}\n`); };
const step = async (name, run) => { try { await run(); } catch (error) { report(false, name, String(error?.message ?? error).slice(0, 700)); } };

const ff = (args, cwd = V) => {
  // Quatro nucleos e prioridade baixa: ha outros trabalhos neste PC.
  const r = spawnSync('cmd', ['/c', 'start', '/b', '/wait', '/belownormal', '/affinity', 'F', '""', `"${path.join(BIN, 'ffmpeg.exe')}"`, '-hide_banner', '-loglevel', 'error', '-y', args], { cwd, windowsVerbatimArguments: true, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.stdout}`);
};
const probe = (file) => {
  const data = JSON.parse(execFileSync(path.join(BIN, 'ffprobe.exe'), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }));
  const video = data.streams.find((s) => s.codec_type === 'video');
  const audio = data.streams.find((s) => s.codec_type === 'audio');
  return { codec: video.codec_name, profile: video.profile, width: video.width, height: video.height, pix: video.pix_fmt, transfer: video.color_transfer ?? '', fps: video.r_frame_rate, rotation: video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0, audio: audio?.codec_name ?? 'nenhum', seconds: Number(data.format.duration), bytes: fs.statSync(file).size };
};
const describe = (p) => `${p.width}x${p.height} ${p.fps} ${p.codec} ${p.profile} ${p.pix} som ${p.audio} ${p.seconds.toFixed(1)}s ${(p.bytes / MIB).toFixed(2)} MiB`;

/** So os processos que nasceram do nosso. */
const children = (pid) => JSON.parse(ps(`ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid} AND Name='ffmpeg.exe'" | ForEach-Object { @{ id=$_.ProcessId; cmd=$_.CommandLine } })`) || '[]');
// One look at every process: asking for one program at a time saw the end of one export and the start of the next as two.
const exporting = () => JSON.parse(ps(`ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe'" | ForEach-Object { @{ cmd=$_.CommandLine } })`) || '[]').filter((c) => (c.cmd ?? '').includes('dropcut-exporting-')).length;
const alive = (pid) => ps(`if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { 'sim' } else { 'nao' }`) === 'sim';
const calm = (pid) => { try { ps(`$p = Get-Process -Id ${pid}; $p.PriorityClass = 'BelowNormal'; $p.ProcessorAffinity = 15`); } catch { /* already gone */ } };
const leftovers = (folder) => fs.readdirSync(folder).filter((name) => name.startsWith('dropcut-exporting-'));

async function open(args = [], env = {}, port = PORT) {
  const app = spawn(APP, args, { stdio: 'ignore', cwd: work, windowsVerbatimArguments: args.length > 0, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-allow-origins=* --mute-audio`, ...env } });
  calm(app.pid);
  for (let i = 0; i < 80; i++) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const page = browser.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost/.test(p.url()));
      if (page) {
        await page.waitForLoadState();
        const errors = [];
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
        page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
        return { app, browser, page, errors };
      }
      await browser.close();
    } catch { /* not yet */ }
    await sleep(300);
  }
  app.kill();
  throw new Error('a porta de controle nao abriu');
}
const invoke = (page, cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a).then((value) => ({ value }), (error) => ({ error: typeof error === 'string' ? { code: error } : error })), [cmd, args]);
const photo = (page, name) => page.screenshot({ path: path.join(PHOTOS, `${name}.png`) });
async function close(session) {
  await invoke(session.page, 'plugin:window|close', { label: 'main' }).catch(() => {});
  for (let i = 0; i < 40 && session.app.exitCode === null; i++) await sleep(250);
  if (session.app.exitCode === null) { session.app.kill(); return false; }
  return true;
}

/** Exporta pela mesma chamada que o botao usa. `during` roda uma vez, quando a barra passa de `at`. */
async function exportClip(session, input, output, target, { from = 0, to, format = 'original', at = 101, during } = {}) {
  const { page, app } = session;
  const seconds = to ?? probe(input).seconds;
  await invoke(page, 'probe_video', { inputPath: input });
  await page.evaluate(() => {
    window.__seen = [];
    if (window.__listening) return;
    window.__listening = true;
    const tauri = window.__TAURI_INTERNALS__;
    return tauri.invoke('plugin:event|listen', { event: 'encode-progress', target: { kind: 'Any' }, handler: tauri.transformCallback(({ payload }) => window.__seen.push(payload)) });
  });
  const began = Date.now();
  const started = await invoke(page, 'start_encode', { request: { inputPath: input, outputPath: output, target, startSeconds: from, endSeconds: seconds, format, keepAudio: true } });
  if (started.error) return { ...started, encoder: '' };
  let encoder = '';
  for (;;) {
    const last = await page.evaluate(() => window.__seen.at(-1)).catch(() => null);
    if (!encoder && last?.state === 'encoding') {
      const command = children(app.pid).map((c) => c.cmd ?? '').find((c) => c.includes('dropcut-exporting-'));
      encoder = command?.includes('h264_nvenc') ? 'placa (h264_nvenc)' : command?.includes('libx264') ? 'processador (libx264)' : '';
    }
    if (during && last?.state === 'encoding' && last.progress >= at) { const run = during; during = null; await run(last); }
    if (last && ['done', 'error', 'cancelled'].includes(last.state)) return { ...last, encoder, took: (Date.now() - began) / 1000 };
    if (Date.now() - began > 600_000) throw new Error('passou de 10 minutos');
    if (app.exitCode !== null) return { state: 'fechado', encoder };
    await sleep(200);
  }
}

const GAME = path.join(V, 'Jogo Final.mp4');
const PHONE = path.join(V, 'celular em pé HDR.mov');
const LONG = path.join(V, 'partida longa.mp4');
const ACCENT = path.join(V, 'férias & pôr do sol (1) 100% 🎬.mp4');

function phoneVideo(tone) {
  // Como um iPhone grava: deitado, com a marca de girar, HEVC de 10 bits em HLG.
  ff(`-f lavfi -i "testsrc2=s=1920x1080:r=30:d=8" -f lavfi -i "${tone(600, 8)}" -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le -tag:v hvc1 -x265-params "colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:log-level=error:pools=4" -c:a aac -shortest "${path.join(V, 'plano.mov')}"`);
  ff(`-display_rotation 90 -i "${path.join(V, 'plano.mov')}" -c copy "${PHONE}"`);
  fs.rmSync(path.join(V, 'plano.mov'));
}

function makeVideos() {
  const tone = (hz, d) => (process.env.SEM_SOM ? `anullsrc=r=48000:cl=stereo:d=${d}` : `sine=f=${hz}:d=${d}`);
  const h264 = '-c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -b:a 160k -shortest';
  ff(`-f lavfi -i "testsrc2=s=1920x1080:r=60:d=20,noise=alls=22:allf=t" -f lavfi -i "${tone(440, 20)}" -b:v 45M ${h264} "${GAME}"`);
  if (!process.env.SEM_SOM) ff(`-f lavfi -i "testsrc2=s=1920x1080:r=60:d=90,noise=alls=12:allf=t" -f lavfi -i "${tone(330, 90)}" -b:v 20M ${h264} "${LONG}"`);
  ff(`-f lavfi -i "testsrc2=s=1280x720:r=30:d=8" -f lavfi -i "${tone(550, 8)}" ${h264} "${ACCENT}"`);
  const made = process.env.SEM_SOM ? [GAME, ACCENT] : [GAME, LONG, ACCENT, PHONE];
  if (!process.env.SEM_SOM) phoneVideo(tone);
  for (const file of made) { const p = probe(file); note(`${path.basename(file)}: ${describe(p)} giro ${p.rotation}`); }
}

const menuEntries = () => Number(ps(`@(Get-ChildItem 'HKCU:\\Software\\Classes\\SystemFileAssociations' -ErrorAction SilentlyContinue | ForEach-Object { Get-ChildItem ($_.PSPath + '\\shell') -ErrorAction SilentlyContinue } | Where-Object PSChildName -match '^(DropCut|ClipShrink)').Count`));
const menuCommand = () => ps(`(Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Classes\\SystemFileAssociations\\.mp4\\shell\\DropCut.Compress.discord_free_20\\command' -ErrorAction SilentlyContinue).'(default)'`);
const settle = async (wanted) => { for (let i = 0; i < 40 && menuEntries() !== wanted; i++) await sleep(300); return menuEntries(); };

async function upgrade() {
  // Os ajustes que estavam no PC antes de instalar a versao nova, guardados pelo roteiro.
  const before = JSON.parse(fs.readFileSync(path.join(work, 'ajustes-antes.json'), 'utf8'));
  const session = await open();
  await sleep(2500);
  await photo(session.page, '01-aberto-depois-de-atualizar');
  const version = (await invoke(session.page, 'plugin:app|version')).value;
  report(version === process.env.VERSAO, 'abre na versao nova', version);
  const settings = (await invoke(session.page, 'get_settings')).value;
  const presets = (await invoke(session.page, 'load_presets')).value;
  const word = { 'pt-BR': 'Configurações', es: 'Configuración', en: 'Settings' }[before.settings.locale];
  report(Boolean(word) && (await session.page.locator('header').innerText()).includes(word), 'o idioma escolhido antes continua', before.settings.locale);
  const lost = Object.entries(before.settings).filter(([key, value]) => JSON.stringify(settings[key]) !== JSON.stringify(value));
  report(lost.length === 0, 'os ajustes de antes continuam', lost.length ? JSON.stringify(lost) : `${Object.keys(before.settings).length} ajustes iguais`);
  const missing = before.presets.filter((old) => !presets.some((now) => now.id === old.id && now.targetMiB === old.targetMiB && now.visible === old.visible));
  report(missing.length === 0, 'os tamanhos de antes continuam', missing.length ? JSON.stringify(missing) : presets.map((p) => p.label).join(', '));
  report(session.errors.length === 0, 'nenhum erro no console', session.errors.join(' | '));
  await sleep(3000);
  const command = menuCommand();
  report(menuEntries() > 0 && command.includes(APP), 'o menu volta com os nomes novos', `${menuEntries()} entradas; ${command}`);
  report(await close(session), 'fecha sozinho');
}

async function everything() {
  let session = await open();
  const { page } = session;
  await page.evaluate(() => { localStorage.setItem('dropcut.onboarding.v1', 'done'); });

  await step('aviso de versao nova', async () => {
    await page.evaluate(() => localStorage.removeItem('dropcut.updates.v2'));
    await page.reload(); await sleep(5000);
    const memory = await page.evaluate(() => JSON.parse(localStorage.getItem('dropcut.updates.v2') ?? 'null'));
    report(Boolean(memory?.askedAt), 'pergunta ao GitHub ao abrir', JSON.stringify(memory).slice(0, 90));
    report(await page.getByText('9.9.9').count() === 0, 'nao avisa quando a ultima versao publicada e esta ou mais velha');
    await page.evaluate(() => localStorage.setItem('dropcut.updates.v2', JSON.stringify({ askedAt: Date.now(), dismissed: null, latest: { version: '9.9.9', notes: '## Português\n- Exemplo.\n\n## English\n- Example.' } })));
    await page.reload(); await sleep(2500);
    const strip = page.locator('aside').filter({ hasText: '9.9.9' });
    await photo(page, '02-aviso-de-versao');
    report(await strip.count() === 1, 'mostra a faixa quando ha versao mais nova', (await strip.innerText().catch(() => '')).replace(/\n+/g, ' | '));
    await strip.locator('button').last().click();
    await page.reload(); await sleep(2000);
    report(await strip.count() === 0, 'fechar a faixa vale para sempre naquela versao');
    await page.evaluate(() => localStorage.removeItem('dropcut.updates.v2'));
  });

  await step('abrir um video na janela', async () => {
    await invoke(page, 'plugin:event|emit_to', { target: { kind: 'Webview', label: 'main' }, event: 'tauri://drag-drop', payload: { paths: [ACCENT], position: { x: 300, y: 300 } } });
    await page.waitForSelector('[role=slider]', { timeout: 30000 });
    await sleep(4000);
    const ready = await page.evaluate(() => { const v = document.querySelector('video'); return { state: v.readyState, w: v.videoWidth, error: v.error?.message ?? null }; });
    await photo(page, '03-video-aberto');
    report(ready.state >= 2 && ready.w === 1280, 'mostra o video de um caminho com acento, espaco e emoji', JSON.stringify(ready));
  });

  const card = ps(`(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name + ' (' + $_.DriverVersion + ')' }) -join '; '`);
  note(`placas: ${card}`);
  await step('1080p com a placa', async () => {
    const out = path.join(V, 'com a placa.mp4');
    const done = await exportClip(session, GAME, out, 20);
    const p = probe(out);
    report(done.state === 'done' && p.width === 1920 && p.height === 1080, '1080p continua 1080p', describe(p));
    report(p.bytes < 20 * MIB, 'fica abaixo de 20 MiB', `${p.bytes} bytes`);
    report(/NVIDIA/i.test(card) ? done.encoder.startsWith('placa') : true, 'usou o que o PC tem', `${done.encoder}, ${done.took?.toFixed(1)} s para 20 s de video`);
    await photo(page, '04-depois-de-exportar');
  });

  await step('salvar por cima mudando so maiusculas', async () => {
    const before = sha(GAME);
    const answer = await exportClip(session, GAME, path.join(V, 'JOGO final.MP4'), 20);
    report((answer.error?.code ?? '').includes('replacesSource'), 'recusa', JSON.stringify(answer.error ?? answer.state));
    report(sha(GAME) === before, 'o original continua igual', before.slice(0, 16));
  });

  await step('celular em HDR', async () => {
    const out = path.join(V, 'celular pronto.mp4');
    const done = await exportClip(session, PHONE, out, 20);
    const p = probe(out);
    report(done.state === 'done' && p.codec === 'h264' && p.pix === 'yuv420p' && p.transfer !== 'arib-std-b67', 'vira H.264 comum de 8 bits', `${describe(p)} cor ${p.transfer || 'padrao'} ${done.encoder}`);
    report(p.height > p.width && p.rotation === 0, 'continua em pe', `${p.width}x${p.height}`);
    ff(`-ss 2 -i "${out}" -frames:v 1 "${path.join(PHOTOS, '05-celular-quadro.png')}"`);
  });

  await step('caminho com acento', async () => {
    const out = path.join(V, '20mb_férias & pôr do sol (1) 100% 🎬.mp4');
    const done = await exportClip(session, ACCENT, out, 20);
    report(done.state === 'done' && fs.existsSync(out), 'exporta de e para um caminho com acento, espaco, & e emoji', done.error?.message ?? describe(probe(out)));
  });

  await step('cancelar no meio', async () => {
    const out = path.join(V, 'cancelado.mp4');
    let ids = [];
    const done = await exportClip(session, LONG, out, 20, { at: 8, during: async () => { ids = children(session.app.pid).map((c) => c.id); await photo(page, '06-exportando'); await invoke(page, 'cancel_export'); } });
    await sleep(1500);
    report(done.state === 'cancelled' && !fs.existsSync(out) && leftovers(V).length === 0, 'nao sobra arquivo', `${done.state}, ${leftovers(V).length} sobras`);
    report(ids.length > 0 && ids.every((id) => !alive(id)), 'o FFmpeg parou', ids.join(' '));
  });

  await step('fechar a janela no meio', async () => {
    let ids = [];
    let closed = false;
    exportClip(session, LONG, path.join(V, 'fechado.mp4'), 20, { at: 8, during: async () => { ids = children(session.app.pid).map((c) => c.id); closed = await close(session); } }).catch(() => {});
    for (let i = 0; i < 300 && !closed; i++) await sleep(200);
    await sleep(1500);
    report(closed && ids.length > 0 && ids.every((id) => !alive(id)), 'programa e FFmpeg terminam', `FFmpeg ${ids.join(' ')}`);
    report(!fs.existsSync(path.join(V, 'fechado.mp4')) && leftovers(V).length === 0, 'nao sobra arquivo', leftovers(V).join(' '));
  });
  report(session.errors.length === 0, 'nenhum erro no console', session.errors.join(' | '));

  await step('programa derrubado no meio', async () => {
    session = await open();
    let ids = [];
    exportClip(session, LONG, path.join(V, 'derrubado.mp4'), 20, { at: 8, during: async () => { ids = children(session.app.pid).map((c) => c.id); process.kill(session.app.pid); } }).catch(() => {});
    for (let i = 0; i < 300 && !ids.length; i++) await sleep(200);
    await sleep(2500);
    report(ids.length > 0 && ids.every((id) => !alive(id)), 'o FFmpeg cai junto', `FFmpeg ${ids.join(' ')}`);
    for (const name of leftovers(V)) fs.rmSync(path.join(V, name));
  });

  await step('sem usar a placa', async () => {
    session = await open([], { CUDA_VISIBLE_DEVICES: '-1' });
    const out = path.join(V, 'sem a placa.mp4');
    const done = await exportClip(session, GAME, out, 20, { to: 12 });
    const p = probe(out);
    report(done.state === 'done' && done.encoder.startsWith('processador'), 'exporta um trecho curto pelo processador', `${done.encoder}, ${done.took?.toFixed(1)} s para 12 s de video, em 4 nucleos`);
    report(p.width === 1920 && p.height === 1080 && p.bytes < 20 * MIB, '1080p e abaixo de 20 MiB', describe(p));
    await close(session);
  });

  await step('botao direito em dois videos ao mesmo tempo', async () => {
    const entries = await settle(menuEntries());
    const command = menuCommand();
    report(entries > 0 && command.includes(APP), 'o menu existe e aponta para este programa', `${entries} entradas; ${command}`);
    const two = [GAME, ACCENT].map((input, i) => {
      const app = spawn(APP, [command.replace(/^"[^"]+"\s*/, '').replace('%1', input)], { stdio: 'ignore', windowsVerbatimArguments: true, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--mute-audio' } });
      calm(app.pid);
      return app;
    });
    let most = 0;
    const began = Date.now();
    while (two.some((app) => app.exitCode === null) && Date.now() - began < 400_000) {
      const running = exporting();
      most = Math.max(most, running);
      await sleep(400);
    }
    const files = [`20mb_${path.basename(GAME)}`, `20mb_${path.basename(ACCENT, '.mp4')}_1.mp4`].map((name) => path.join(V, name));
    report(files.every((file) => fs.existsSync(file) && fs.statSync(file).size < 20 * MIB), 'os dois ficam prontos, sem trocar nenhum arquivo', files.map((f) => `${path.basename(f)} ${fs.existsSync(f) ? fs.statSync(f).size : 'falta'}`).join('; '));
    report(most === 1, 'um por vez', `no maximo ${most} FFmpeg juntos, ${((Date.now() - began) / 1000).toFixed(0)} s no total`);
    for (const app of two) if (app.exitCode === null) app.kill();
  });

  await step('menu desligado', async () => {
    session = await open();
    await invoke(session.page, 'set_context_menu', { enabled: false });
    report(await settle(0) === 0, 'desligar tira o menu');
    await close(session);
    session = await open(); await sleep(6000);
    report(menuEntries() === 0, 'continua desligado depois de abrir de novo', `${menuEntries()} entradas`);
    await invoke(session.page, 'set_context_menu', { enabled: true });
    await sleep(1500);
    report(menuEntries() > 0, 'ligar traz o menu de volta', `${menuEntries()} entradas`);
    await session.page.locator('header a[href="/settings"]').click(); await sleep(800);
    await photo(session.page, '07-configuracoes');
    await close(session);
  });
}

/** Tudo o que o DropCut pode deixar em um PC, em um lugar so. */
const residue = () => JSON.parse(ps(`
  $bin = "$env:LOCALAPPDATA\\DropCut"
  $menu = 'HKCU:\\Software\\Classes\\SystemFileAssociations'
  $places = @("$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs", [Environment]::GetFolderPath('Desktop'))
  ConvertTo-Json -Compress @{
    programa = @(Get-ChildItem $bin -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object FullName)
    pasta = Test-Path $bin
    atalhos = @(Get-ChildItem $places -Recurse -Filter 'DropCut*.lnk' -ErrorAction SilentlyContinue | ForEach-Object FullName)
    aplicativos = @(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -eq 'DropCut' | ForEach-Object PSChildName)
    processos = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$bin\\*" } | ForEach-Object { "$($_.Name) $($_.ProcessId)" })
    ajustes = @("$env:APPDATA\\com.dropcut.desktop", "$env:LOCALAPPDATA\\com.dropcut.desktop" | Where-Object { Test-Path $_ })
    inicio = @((Get-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue).Property | Where-Object { $_ -match 'dropcut' })
    registro = @(Get-ChildItem 'HKCU:\\Software\\dropcut' -ErrorAction SilentlyContinue | ForEach-Object { "$($_.PSChildName): $($_.Property -join ', ')" })
    temporarios = @(Get-ChildItem $env:TEMP -Filter 'dropcut-*' -ErrorAction SilentlyContinue | ForEach-Object Name)
    vazias = @(Get-ChildItem $menu -Recurse -ErrorAction SilentlyContinue | Where-Object { -not $_.SubKeyCount -and -not $_.ValueCount } | ForEach-Object { $_.Name -replace '.*SystemFileAssociations\\\\', '' })
  }`));

async function uninstall({ erase = false } = {}) {
  const before = residue();
  report(menuEntries() > 0, 'menu antes de desinstalar', `${menuEntries()} entradas`);
  note(`antes: ${before.programa.length} arquivos, atalhos ${before.atalhos.length}, aplicativos ${before.aplicativos.length}`);
  // Um valor e uma entrada de outro programa, que tem de continuar la.
  const other = 'HKCU:\\Software\\Classes\\SystemFileAssociations';
  const mine = [['.mkv'], ['.avi\\shell'], ['.mov\\shell\\OutroPrograma']];
  for (const [key] of mine) ps(`if (-not (Test-Path '${other}\\${key}')) { New-Item '${other}\\${key}' -Force | Out-Null }; Set-ItemProperty '${other}\\${key}' DropCutTeste 'fica'`);
  spawnSync(path.join(BIN, 'uninstall.exe'), erase ? ['/S', '/DELETEAPPDATA'] : ['/S']);
  for (let i = 0; i < 80 && (fs.existsSync(APP) || menuEntries() > 0); i++) await sleep(500);
  await sleep(6000);
  let left = residue();
  // O desinstalador espera ate dez segundos a janela soltar os arquivos dela.
  for (let i = 0; erase && left.ajustes.length && i < 10; i++) { await sleep(1000); left = residue(); }
  report(!left.pasta, 'a pasta do programa e o FFmpeg sairam', left.programa.join(' '));
  report(menuEntries() === 0, 'menu depois de desinstalar', `${menuEntries()} entradas`);
  report(left.atalhos.length === 0, 'atalhos sairam', left.atalhos.join(' '));
  report(left.aplicativos.length === 0, 'saiu da lista de aplicativos', left.aplicativos.join(' '));
  report(left.processos.length === 0, 'nenhum processo ficou', left.processos.join(' '));
  report(left.inicio.length === 0, 'nada abre com o Windows', left.inicio.join(' '));
  const kept = mine.filter(([key]) => ps(`(Get-ItemProperty '${other}\\${key}' -ErrorAction SilentlyContinue).DropCutTeste`) === 'fica');
  report(kept.length === mine.length, 'o que e de outro programa no menu continua', kept.map(([key]) => key).join(', '));
  for (const [key] of mine) ps(`Remove-ItemProperty '${other}\\${key}' DropCutTeste -ErrorAction SilentlyContinue`);
  ps(`Remove-Item '${other}\\.mov\\shell\\OutroPrograma' -Recurse -Force -ErrorAction SilentlyContinue`);
  const empty = left.vazias.filter((key) => !before.vazias.includes(key) && !/^\.(mkv|avi|mov)/.test(key));
  report(!empty.length, 'nenhuma pasta vazia no menu', empty.join(', '));
  if (erase) report(left.ajustes.length === 0, 'com "apagar os dados" os ajustes saem', left.ajustes.join(' '));
  else report(left.ajustes.length > 0, 'sem "apagar os dados" os ajustes ficam');
  note(`restos sem efeito: registro [${left.registro.join('; ')}], temporarios [${left.temporarios.join(', ')}], chaves vazias do menu [${left.vazias.join(', ')}]`);
}

/** Desinstalar com o programa aberto e um video sendo exportado. */
async function uninstallWhileBusy() {
  const session = await open();
  let ids = [];
  exportClip(session, LONG, path.join(V, 'desinstalado no meio.mp4'), 20, { at: 5, during: async () => { ids = children(session.app.pid).map((c) => c.id); } }).catch(() => {});
  for (let i = 0; i < 300 && !ids.length; i++) await sleep(200);
  report(ids.length > 0, 'ha um video sendo exportado', `FFmpeg ${ids.join(' ')}`);
  await uninstall({ erase: true });
  report(ids.every((id) => !alive(id)) && session.app.exitCode !== null, 'o programa e o FFmpeg abertos terminaram');
}

/** A versao de antes, aberta uma vez, como fez quem ja usa: e ela que cria o menu antigo. */
async function old() {
  // No ensaio a porta so abre no programa novo; abrir a janela ja basta para criar o menu.
  const session = await open().catch(() => null);
  await sleep(6000);
  const version = session ? (await invoke(session.page, 'plugin:app|version')).value : 'antiga';
  if (session) {
    // Uma escolha que nao e a do Windows, feita na versao antiga: tem de valer depois de atualizar.
    await session.page.evaluate(() => localStorage.setItem('dropcut.locale.v1', 'es'));
    await session.page.reload(); await sleep(3000);
    await photo(session.page, '00-versao-antiga');
    await close(session);
  }
  report(menuEntries() > 0, `a versao ${version} abriu e criou o menu dela`, `${menuEntries()} entradas`);
}

async function clean() {
  // Primeira vez em um PC que nunca teve o DropCut.
  const session = await open();
  await sleep(3500);
  await photo(session.page, '08-primeira-vez');
  const settings = (await invoke(session.page, 'get_settings')).value;
  report(settings.default_preset_id === 'discord-free-20', 'comeca em 20 MB', settings.default_preset_id);
  // Como um Windows em espanhol e um em portugues que nunca teve o DropCut.
  const { page } = session;
  const detected = await page.evaluate(() => navigator.language);
  note(`idioma deste Windows: ${detected}; o programa abriu em ${settings.locale || 'nenhum ainda'}`);
  const cdp = await page.context().newCDPSession(page);
  for (const [language, word] of [['en-US', 'Settings'], ['es-ES', 'Configuración'], ['pt-BR', 'Configurações']]) {
    await cdp.send('Network.setUserAgentOverride', { userAgent: await page.evaluate(() => navigator.userAgent), acceptLanguage: language });
    fs.rmSync(path.join(CONFIG, 'settings.json'), { force: true });
    await page.evaluate(() => localStorage.removeItem('dropcut.locale.v1'));
    await page.reload(); await sleep(3000);
    const saved = (await invoke(page, 'get_settings')).value.locale;
    report(saved.slice(0, 2) === language.slice(0, 2) && (await page.locator('header').innerText()).includes(word), `num Windows em ${language}, abre nesse idioma`, saved || 'nada salvo');
  }
  const label = ps(`(Get-Item 'HKCU:\\Software\\Classes\\SystemFileAssociations\\.mp4\\shell\\DropCut.Compress.discord_free_20').GetValue('')`);
  report(label.startsWith('Comprimir com o DropCut'), 'o menu segue o idioma', label);
  report(session.errors.length === 0, 'nenhum erro no console', session.errors.join(' | '));
  report(await close(session), 'fecha sozinho');
}

// ---- Fases do teste curto (roteiro-curto.ps1) ----

/** O que o programa gasta parado e minimizado, num PC com placa de video. */
async function idle() {
  const app = spawn(APP, [], { stdio: 'ignore', cwd: work });
  try {
    const { parado, minimizado } = JSON.parse(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'medir.ps1'), String(app.pid)], { encoding: 'utf8' }));
    const say = (m) => `CPU ${m.cpu}% de um nucleo, placa ${m.placa}%, memoria ${m.memoria} MB`;
    const version = ps(`(Get-Item '${APP}').VersionInfo.ProductVersion`);
    note(`${version} parado: ${say(parado)}`);
    note(`${version} minimizado: ${say(minimizado)}`);
    if (version === process.env.VERSAO) report(parado.cpu < 5 && minimizado.cpu < 5 && parado.placa < 3 && minimizado.placa < 3, 'parado e minimizado quase nao gasta', `${parado.cpu}% e ${minimizado.cpu}%`);
  } finally {
    for (let i = 0; i < 40 && app.exitCode === null; i++) await sleep(250);
    report(app.exitCode !== null, 'fecha sozinho');
    if (app.exitCode === null) app.kill();
  }
}

const hash = (file) => execFileSync(path.join(BIN, 'ffmpeg.exe'), ['-v', 'error', '-i', file, '-map', '0', '-c', 'copy', '-f', 'streamhash', '-hash', 'md5', '-'], { encoding: 'utf8' }).trim();

/** O nome que o programa da ao arquivo, seguindo o modelo dos ajustes deste PC. */
function outputFor(input) {
  let model = '{target}mb_{name}';
  try { model = JSON.parse(fs.readFileSync(path.join(CONFIG, 'settings.json'), 'utf8')).output_filename_template || model; } catch { /* sem ajustes salvos */ }
  return path.join(V, `${model.replaceAll('{target}', '20').replaceAll('{name}', path.basename(input, path.extname(input)))}.mp4`);
}

/** A linha de 20 MB do botao direito, como o Windows a chama. */
async function rightClick(input, output, name) {
  await settle(menuEntries());
  const command = menuCommand();
  if (!command.includes(APP)) throw new Error(`o menu nao aponta para este programa: ${command}`);
  fs.rmSync(output, { force: true });
  const began = Date.now();
  const session = await open([command.replace(/^"[^"]+"\s*/, '').replace('%1', input)]);
  let encoder = '', ready = 0, text = '';
  for (let shot = false; session.app.exitCode === null && Date.now() - began < 400_000;) {
    if (!encoder) {
      const run = children(session.app.pid).map((c) => c.cmd ?? '').find((c) => c.includes('dropcut-exporting-'));
      encoder = run?.includes('h264_nvenc') ? 'placa (h264_nvenc)' : run?.includes('libx264') ? 'processador (libx264)' : '';
    }
    if (encoder && !shot) { shot = true; await photo(session.page, `${name}-comprimindo`).catch(() => {}); }
    if (!ready && fs.existsSync(output)) {
      ready = Date.now() - began;
      await sleep(400);
      text = (await session.page.locator('body').innerText().catch(() => '')).replace(/\n+/g, ' | ');
      await photo(session.page, `${name}-pronto`).catch(() => {});
    }
    await sleep(ready ? 250 : 100);
  }
  const closed = session.app.exitCode !== null;
  if (!closed) session.app.kill();
  return { encoder, ready, text, closed };
}

/** Onde vao os segundos do botao direito: a hora de cada processo que nasce e do arquivo pronto. */
async function slow() {
  const out = outputFor(ACCENT);
  // Instalar de novo tira o menu ate o programa abrir. A linha dele e a mesma.
  const kept = path.join(work, 'linha-do-menu.txt');
  if (!process.env.SO_CRU) { await settle(menuEntries()); fs.writeFileSync(kept, menuCommand()); }
  const line = fs.readFileSync(kept, 'utf8');
  if (!line.includes(APP)) throw new Error(`o menu nao aponta para este programa: ${line}`);
  const watch = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', `
    $visto = @{}
    while ($true) {
      foreach ($p in Get-Process dropcut, ffmpeg, ffprobe, msedgewebview2 -ErrorAction SilentlyContinue) {
        if ($visto[$p.Id]) { continue }
        $visto[$p.Id] = $true
        try { [Console]::WriteLine("$($p.ProcessName) $([DateTimeOffset]::new($p.StartTime).ToUnixTimeMilliseconds())") } catch { }
      }
      Start-Sleep -Milliseconds 40
    }`], { stdio: ['ignore', 'pipe', 'ignore'] });
  const born = [];
  let misses = 0;
  watch.stdout.on('data', (data) => { for (const line of String(data).split(/\r?\n/)) { const [name, at] = line.split(' '); if (at) born.push({ name, at: Number(at) }); } });
  await sleep(3000);
  const tries = process.env.SO_CRU ? ['cru', 'cru'] : ['robo', 'robo', 'cru', 'cru'];
  for (const [i, how] of tries.entries()) {
    fs.rmSync(out, { force: true });
    const command = line.replace(/^"[^"]+"\s*/, '').replace('%1', ACCENT);
    const began = Date.now();
    let ready = 0, partial = 0, connected = 0, app;
    const look = setInterval(() => {
      if (!partial && leftovers(V).length) partial = Date.now() - began;
      if (!ready && fs.existsSync(out)) ready = Date.now() - began;
    }, 10);
    if (how === 'robo') {
      app = (await open([command])).app;
      connected = Date.now() - began;
    } else app = spawn(APP, [command], { stdio: 'ignore', cwd: work, windowsVerbatimArguments: true });
    while (app.exitCode === null && Date.now() - began < 60_000) await sleep(50);
    const closed = Date.now() - began;
    if (!ready) misses++;
    if (app.exitCode === null) app.kill();
    clearInterval(look);
    await sleep(700);
    const mine = born.filter((p) => p.at >= began - 50).sort((a, b) => a.at - b.at);
    const first = (name) => { const p = mine.find((q) => q.name === name); return p ? `${p.at - began}` : '-'; };
    const all = (name) => mine.filter((q) => q.name === name).map((p) => p.at - began).join('+') || '-';
    note(`${i + 1} ${how}: programa ${first('dropcut')}, tela ${first('msedgewebview2')}, ffprobe ${all('ffprobe')}, ffmpeg ${all('ffmpeg')}, provisorio ${partial || '-'}, pronto ${ready || '-'}, robo ligado ${connected || '-'}, fechou ${closed} ms`);
  }
  watch.kill();
  report(misses === 0, 'mediu o botao direito', `${misses} sem arquivo pronto`);
}

async function fits() {
  const out = outputFor(ACCENT);
  const done = await rightClick(ACCENT, out, '10-ja-cabe');
  report(fs.existsSync(out) && hash(out) === hash(ACCENT), 'video de menos de 20 MB sai igual', `${(fs.statSync(ACCENT).size / MIB).toFixed(2)} MiB, pronto em ${done.ready} ms contando a abertura`);
  report(/J\u00e1 cabe|Ya cabe|Already fits/i.test(done.text), 'a janelinha diz que ja cabia', done.text);
  report(done.closed, 'a janelinha fecha sozinha');
}

async function big() {
  const card = ps(`(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) -join '; '`);
  const out = outputFor(GAME);
  const done = await rightClick(GAME, out, '11-grande');
  const p = probe(out);
  report(p.bytes < 20 * MIB && p.width === 1920 && p.height === 1080 && Math.abs(p.seconds - 20) < 0.1, 'video grande fica abaixo de 20 MiB em 1080p', `${(fs.statSync(GAME).size / MIB).toFixed(1)} MiB virou ${describe(p)}`);
  report(/NVIDIA/i.test(card) ? done.encoder.startsWith('placa') : done.encoder !== '', 'usou o que o PC tem', `${done.encoder}, ${(done.ready / 1000).toFixed(1)} s`);
  report(done.closed && leftovers(V).length === 0, 'a janelinha fecha e nao sobra arquivo', done.text);
}

async function cut() {
  const session = await open();
  const { page } = session;
  await page.evaluate(() => localStorage.setItem('dropcut.onboarding.v1', 'done'));
  await page.reload(); await sleep(2500);
  await invoke(page, 'plugin:event|emit_to', { target: { kind: 'Webview', label: 'main' }, event: 'tauri://drag-drop', payload: { paths: [ACCENT], position: { x: 300, y: 300 } } });
  await page.waitForSelector('[role=slider]', { timeout: 30000 });
  await sleep(3000);
  // Inicio, posicao e fim, na ordem em que estao na tela.
  const [start, , end] = await page.locator('[role=group] [role=slider]').all();
  await start.focus(); for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight');
  await end.focus(); for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
  await sleep(800);
  const [from, to] = await Promise.all([start, end].map(async (h) => Number(await h.getAttribute('aria-valuenow'))));
  await photo(page, '12-corte');
  report(Math.abs(from - 2) < 0.05 && Math.abs(to - 5) < 0.1, 'as alcas do corte andam pelo teclado', `${from} s ate ${to} s`);
  const out = path.join(V, 'cortado.mp4');
  const done = await exportClip(session, ACCENT, out, 20, { from, to });
  const p = probe(out);
  report(done.state === 'done' && Math.abs(p.seconds - (to - from)) < 0.1 && p.bytes < 20 * MIB, 'o corte sai com a duracao certa', describe(p));
  report(done.result?.untouched === false && hash(out) !== hash(ACCENT), 'um corte nao conta como "ja cabe"', done.encoder);
  report(session.errors.length === 0, 'nenhum erro no console', session.errors.join(' | '));
  report(await close(session), 'fecha sozinho');
}

console.log(`== ${phase}`);
fs.appendFileSync(path.join(work, 'relatorio.txt'), `== ${phase}\n`);
await step(phase, { videos: makeVideos, atualizacao: upgrade, tudo: everything, desinstalar: uninstall, aberto: uninstallWhileBusy, antiga: old, limpo: clean, parado: idle, cabe: fits, grande: big, corte: cut, demora: slow }[phase]);
console.log(failures ? `${failures} falha(s)` : 'sem falhas');
process.exit(failures ? 1 : 0);
