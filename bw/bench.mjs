// bench.mjs <work>: the installed DropCut, used like a person would, in two languages.
// Photographs every screen, exports for real, reads the clipboard of Windows and pastes in Edge.
import { createRequire } from 'node:module';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const work = process.argv[2];
const { chromium } = createRequire(path.join(work, 'x.js'))('playwright-core');
const BIN = path.join(process.env.LOCALAPPDATA, 'DropCut');
const APP = path.join(BIN, 'dropcut.exe');
const PHOTOS = path.join(work, 'photos');
fs.mkdirSync(PHOTOS, { recursive: true });
const PORT = 9337;
const MIB = 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-STA', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -A System.Windows.Forms, System.Drawing; ${code}`], { encoding: 'utf8' }).trim();
let failures = 0;
const report = (ok, name, detail = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`); };
const step = async (name, run) => { try { await run(); } catch (error) { report(false, name, String(error?.stack ?? error).slice(0, 900)); screen(`error-${name.replace(/\W+/g, '-')}`); } };
const screen = (name) => ps(`$b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save('${path.join(PHOTOS, name)}.png')`);
const clipboardFiles = () => ps(`[Windows.Forms.Clipboard]::GetFileDropList()`).split(/\r?\n/).filter(Boolean);
const clipboardText = (text) => ps(`[Windows.Forms.Clipboard]::SetText('${text}')`);

async function open(args = []) {
  const app = spawn(APP, args, { stdio: 'ignore', cwd: work, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --remote-allow-origins=* --mute-audio` } });
  for (let i = 0; i < 100; i++) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost/.test(p.url()));
      if (page) {
        page.setDefaultTimeout(20_000);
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
  throw new Error('the window did not open');
}
const invoke = (page, cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [cmd, args]);
async function close({ app, page }) {
  await invoke(page, 'plugin:window|close', { label: 'main' }).catch(() => {});
  for (let i = 0; i < 40 && app.exitCode === null; i++) await sleep(250);
  if (app.exitCode === null) app.kill();
}
const calm = async (page) => { await page.waitForFunction(() => !document.documentElement.matches(':active-view-transition')); await sleep(900); };

/** What a chat made with the engine of Discord gets from Ctrl+V. */
let edge, chat;
async function paste() {
  if (!edge) {
    edge = await chromium.launch({ channel: 'msedge', headless: false, args: ['--window-size=760,520'] });
    chat = await edge.newPage();
  }
  await chat.setContent('<body style="font:22px sans-serif;background:#2b2d31;color:#fff"><p>A chat</p><textarea autofocus rows=3 cols=40></textarea><ol></ol>');
  await chat.evaluate(() => {
    window.got = null;
    document.addEventListener('paste', async (event) => {
      event.preventDefault();
      const files = [...event.clipboardData.files];
      window.got = await Promise.all(files.map(async (file) => ({ name: file.name, type: file.type, size: file.size, read: (await file.arrayBuffer()).byteLength })));
      for (const file of window.got) document.querySelector('ol').append(Object.assign(document.createElement('li'), { textContent: `${file.name} (${file.type}, ${file.size})` }));
    });
  });
  await chat.bringToFront();
  await chat.locator('textarea').click();
  await chat.keyboard.press('Control+V');
  await chat.waitForFunction(() => window.got !== null, null, { timeout: 15_000 });
  return chat.evaluate(() => window.got);
}

const NAMES = { 'pt-BR': 'fugindo dos zumbis', en: 'running from the zombies' };
const folder = path.join(work, 'Videos');
fs.mkdirSync(folder, { recursive: true });
const videos = Object.fromEntries(Object.entries(NAMES).map(([locale, name]) => [locale, path.join(folder, `${name}.mp4`)]));
{
  const r = spawnSync(path.join(BIN, 'ffmpeg.exe'), ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(work, 'clip.mp4'), '-vf', 'scale=1920:1080:flags=lanczos,fps=60', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '31M', '-minrate', '31M', '-maxrate', '31M', '-bufsize', '31M', '-x264-params', 'nal-hrd=cbr', '-pix_fmt', 'yuv420p', '-c:a', 'aac', videos['pt-BR']], { encoding: 'utf8' });
  if (r.status !== 0) { console.log(r.stderr); process.exit(1); }
  fs.copyFileSync(videos['pt-BR'], videos.en);
  console.log(`the video: ${(fs.statSync(videos.en).size / MIB).toFixed(0)} MB`);
}

const WORDS = {
  'pt-BR': { compress: 'Comprimir', ready: 'Pronto', status: 'Já está copiado', sizes: 'Tamanhos', settings: 'Ajustes', history: 'Histórico' },
  en: { compress: 'Compress', ready: 'Ready', status: 'It is already copied', sizes: 'Sizes', settings: 'Settings', history: 'History' },
};

for (const locale of ['pt-BR', 'en']) {
  const w = WORDS[locale];
  const photo = async (page, name) => { await calm(page); await page.screenshot({ path: path.join(PHOTOS, `${locale}-${name}.png`) }); };
  await step(`${locale}: the window`, async () => {
    let s = await open();
    const settings = await invoke(s.page, 'get_settings');
    await invoke(s.page, 'save_settings', { settings: { ...settings, locale } });
    await s.page.evaluate((l) => { localStorage.setItem('dropcut.locale.v1', l); localStorage.setItem('dropcut.onboarding.v1', 'done'); }, locale);
    await close(s);
    await sleep(1500);

    // "Open in the editor", in the right-click menu.
    s = await open(['--edit', videos[locale]]);
    const { page } = s;
    await page.locator('.dock .main').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.shots i[style]').length > 0, null, { timeout: 60_000 });
    await photo(page, '02-edit');
    screen(`${locale}-screen-edit`);
    const plan = await page.locator('.verdict').innerText();
    report(/\d+p/.test(plan), 'the screen says what this size gives', plan.replace(/\s+/g, ' '));

    // Cut a piece with the keyboard.
    const [startGrip, endGrip] = [page.locator('.grip').first(), page.locator('.grip.end')];
    await startGrip.focus();
    for (let i = 0; i < 2; i++) await page.keyboard.press('PageUp');
    await endGrip.focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('PageDown');
    await sleep(1200);
    await photo(page, '03-cut');

    clipboardText('before');
    await page.getByRole('button', { name: w.compress, exact: true }).click();
    // The save window of Windows, with the name already written.
    await sleep(2500);
    screen(`${locale}-screen-save`);
    ps(`[Windows.Forms.SendKeys]::SendWait('{ENTER}')`);
    await page.locator('[role=progressbar]').waitFor();
    await page.waitForFunction(() => Number(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')) >= 35, null, { timeout: 180_000 });
    await page.screenshot({ path: path.join(PHOTOS, `${locale}-04-working.png`) });
    screen(`${locale}-screen-working`);
    await page.locator('.dock.ready').waitFor({ timeout: 300_000 });
    await photo(page, '05-ready');
    screen(`${locale}-screen-ready`);
    const said = (await page.locator('.dock.ready').innerText()).replace(/\s+/g, ' ');
    report(said.includes(w.status), 'it says that the video is copied', said);
    const made = clipboardFiles();
    report(made.length === 1 && fs.existsSync(made[0]), 'the clipboard has the finished file', made.join(' | '));
    const size = fs.statSync(made[0]).size;
    report(size <= 20 * MIB && size > 15 * MIB, 'it is under 20 MB', `${(size / MIB).toFixed(2)} MB`);
    const got = await paste();
    report(got.length === 1 && got[0].size === size && got[0].read === size && got[0].type === 'video/mp4', 'Ctrl+V in Edge gets the whole video', JSON.stringify(got));
    screen(`${locale}-screen-paste`);

    // Something else is copied, and the video is asked for again from the first screen.
    clipboardText('something else');
    await page.locator('.dock.ready .main').click();
    await page.locator('.home').waitFor();
    await page.locator('.latest li').first().waitFor();
    await photo(page, '01-home');
    await page.locator('.latest li button').first().click();
    await sleep(800);
    report(clipboardFiles()[0] === made[0], 'the copy button of the first screen copies it again', clipboardFiles().join(' | '));
    await sleep(1800);

    for (const [at, name] of [['sizes', '06-sizes'], ['settings', '07-settings'], ['history', '08-history']]) {
      await page.locator(`.bar a[href="/${at}"]`).click();
      await page.locator('h1').waitFor();
      await photo(page, name);
      const over = await page.evaluate(() => { const p = document.querySelector('.page'); return p.scrollHeight - p.clientHeight; });
      report(over <= 1, `${name} fits the window`, `${over} px over`);
    }
    report(s.errors.length === 0, 'no error in the console', s.errors.join(' | '));
    await close(s);
  });
}

await step('right-click', async () => {
  const command = ps(`Get-ChildItem 'HKCU:\\Software\\Classes\\SystemFileAssociations\\.mp4\\shell' -Recurse | Where-Object PSChildName -eq 'command' | ForEach-Object { $_.GetValue('') }`);
  console.log(command);
  const main = command.split(/\r?\n/).find((line) => /discord-free-20|dropcut\.exe" "%1"/.test(line));
  report(Boolean(main), 'the menu has the main size', main);
  const rest = main.replace(/^"[^"]+"\s*/, '');
  const run = (files) => files.map((file) => spawn(APP, [rest.replace('%1', file)], { stdio: 'ignore', windowsVerbatimArguments: true }));
  const finished = async (apps) => { for (let i = 0; i < 1200 && apps.some((a) => a.exitCode === null); i++) await sleep(250); };

  clipboardText('before');
  let apps = run([videos.en]);
  await sleep(3500);
  screen('menu-one');
  await finished(apps);
  let files = clipboardFiles();
  report(files.length === 1 && fs.existsSync(files[0]), 'one video: it stays on the clipboard after the small window is gone', files.join(' | '));
  let got = await paste();
  report(got.length === 1 && got[0].read === fs.statSync(files[0]).size, 'one video: Ctrl+V in Edge', JSON.stringify(got));

  const many = [1, 2, 3].map((n) => { const f = path.join(folder, `parte ${n} é.mp4`); spawnSync(path.join(BIN, 'ffmpeg.exe'), ['-loglevel', 'error', '-y', '-ss', String(n * 10), '-t', '7', '-i', videos.en, '-c', 'copy', f]); return f; });
  clipboardText('before');
  apps = run(many);
  await sleep(4000);
  screen('menu-many');
  await finished(apps);
  files = clipboardFiles();
  report(files.length === 3, 'three videos: all of them on the clipboard', files.join(' | '));
  got = await paste();
  report(got.length === 3 && got.every((file) => file.read > 0), 'three videos: Ctrl+V in Edge', JSON.stringify(got));
  screen('menu-many-paste');
});

await edge?.close();
console.log(`${failures} failed`);
process.exit(failures ? 1 : 0);
