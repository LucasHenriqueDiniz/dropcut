// capture.mjs <work> <out>: the real app at twice its size, for the site: a film in frames, all screens and the small window.
import { createRequire } from 'node:module';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [work, OUT] = process.argv.slice(2);
const { chromium } = createRequire(path.join(work, 'x.js'))('playwright-core');
const BIN = path.join(process.env.LOCALAPPDATA, 'DropCut'), APP = path.join(BIN, 'dropcut.exe'), FF = path.join(BIN, 'ffmpeg.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-STA', '-Command', `Add-Type -A System.Windows.Forms; Add-Type -AssemblyName Microsoft.VisualBasic; ${code}`], { encoding: 'utf8' }).trim();
const invoke = (page, cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [cmd, args]);
async function open(args, [width, height]) {
  const app = spawn(APP, args, { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
      const page = browser.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost/.test(p.url()));
      if (page) {
        page.setDefaultTimeout(30_000); await page.waitForLoadState();
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
        page.on('pageerror', (e) => console.log('ERROR', String(e).slice(0, 300)));
        const snap = async (file) => { const { data } = await cdp.send('Page.captureScreenshot', { format: file.endsWith('png') ? 'png' : 'jpeg', ...(file.endsWith('png') ? {} : { quality: 92 }) }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(data, 'base64')); };
        return { app, browser, page, snap };
      }
      await browser.close();
    } catch { /* not yet */ }
    await sleep(300);
  }
  app.kill(); throw new Error('no window');
}
const gone = async (app, seconds = 20) => { for (let i = 0; i < seconds * 10 && app.exitCode === null; i++) await sleep(100); if (app.exitCode === null) { console.log('had to stop it'); app.kill(); } };
const make = (input, from, seconds, rate, file) => { const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(from), '-i', path.join(work, input), ...(input === 'capy.mp4' ? ['-f', 'lavfi', '-i', 'sine=f=330:d=69', '-map', '0:v', '-map', '1:a'] : []), '-t', String(seconds), '-vf', 'scale=1920:1080:flags=lanczos,fps=60', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', rate, '-minrate', rate, '-maxrate', rate, '-bufsize', rate, '-x264-params', 'nal-hrd=cbr', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file], { encoding: 'utf8' }); if (r.status) console.log(r.stderr); console.log(path.basename(file), (fs.statSync(file).size / 1048576).toFixed(0), 'MB'); };
const calm = async (page) => { await page.waitForFunction(() => !document.documentElement.matches(':active-view-transition')); await sleep(1000); };

for (const [locale, names] of Object.entries({ 'pt-BR': ['capivara no skate', 'fugindo dos zumbis', 'capivara na praia'], en: ['capybara skating', 'running from zombies', 'capybara at the beach'] })) {
  const tag = locale.slice(0, 2), dir = path.join(OUT, tag), folder = `C:\\Videos\\${tag}`; fs.mkdirSync(folder, { recursive: true });
  const [capy, zombie, beach] = names.map((n) => path.join(folder, `${n}.mp4`));
  try {
    make('capy.mp4', 0, 69, '49M', capy); make('zombie.mp4', 0, 26, '40M', zombie); make('capy.mp4', 40, 20, '38M', beach);
    // The language, and a history with nothing in it.
    let s = await open([], [1280, 860]);
    await s.page.waitForTimeout(2000);
    await invoke(s.page, 'save_settings', { settings: { ...(await invoke(s.page, 'get_settings')), locale } });
    await invoke(s.page, 'clear_history').catch((e) => console.log(String(e).slice(0, 120)));
    await s.page.evaluate((l) => { localStorage.setItem('dropcut.locale.v1', l); localStorage.setItem('dropcut.onboarding.v1', 'done'); }, locale);
    await s.page.reload(); await s.page.waitForTimeout(1500);
    await s.page.locator('.bar a[href="/history"]').click(); await calm(s.page); await sleep(2500); await s.snap(`${dir}/09-history-empty.png`);
    s.app.kill(); await sleep(1500);

    // The small window, from the right-click to the end, one picture after the other.
    s = await open([zombie], [480, 180]); let n = 0; const began = Date.now(), at = [];
    while (s.app.exitCode === null && n < 1500) { try { await s.snap(`${dir}/small/${String(n).padStart(4, '0')}.jpg`); at.push(Date.now() - began); n++; } catch { break; } }
    fs.writeFileSync(`${dir}/small.json`, JSON.stringify(at)); console.log(locale, 'small window:', n, 'pictures in', at.at(-1), 'ms'); await gone(s.app); await sleep(1000);
    const second = spawn(APP, [beach], { stdio: 'ignore' }); await gone(second, 240); await sleep(1000);

    // The film: cut, compress, ready.
    s = await open(['--edit', capy], [1280, 860]); const { page, snap } = s;
    await page.locator('.dock .main').waitFor(); await page.waitForFunction(() => document.querySelectorAll('.shots i[style]').length > 8, null, { timeout: 90_000 });
    await page.evaluate(() => { document.querySelector('video').muted = true; }); await sleep(1500); await snap(`${dir}/02-edit.png`);
    n = 0; const frame = (part) => snap(`${dir}/film/${part}-${String(n++).padStart(4, '0')}.jpg`);
    await frame('a');
    const track = await page.locator('.track').boundingBox(); const X = (t) => track.x + (t / 69) * track.width, y = track.y + track.height / 2, ease = (u) => u * u * (3 - 2 * u);
    for (const [from, to] of [[0, 27.5], [69, 39.5]]) {
      const grip = await page.locator(from ? '.grip.end' : '.grip:not(.end)').boundingBox(), off = grip.x + grip.width / 2 - X(from) + (from ? 2 : -2);
      await page.mouse.move(X(from) + off, y); await page.mouse.down();
      for (let i = 1; i <= 34; i++) { await page.mouse.move(X(from + (to - from) * ease(i / 34)) + off, y); await sleep(150); await frame('b'); }
      await page.mouse.up();
    }
    await page.evaluate(() => { document.querySelector('video').currentTime = 32.4; }); await page.mouse.move(600, 300); await sleep(1500); await frame('c'); await snap(`${dir}/03-cut.png`); console.log(locale, 'cut:', (await page.locator('.times').innerText()).replace(/\s+/g, ' '));
    await page.locator('.dock .main').click(); await sleep(3000); ps(`[Microsoft.VisualBasic.Interaction]::AppActivate(${s.app.pid}); Start-Sleep -Milliseconds 400; [Windows.Forms.SendKeys]::SendWait('{ENTER}')`);
    await page.locator('[role=progressbar]').waitFor(); n = 0; let half = false;
    while (!(await page.locator('.dock.ready').count())) { await frame('d'); if (!half && Number(await page.locator('[role=progressbar]').getAttribute('aria-valuenow').catch(() => 0)) > 45) { half = true; await snap(`${dir}/04-working.png`); } }
    for (let i = 0; i < 30; i++) await frame('e');
    await calm(page); await frame('f'); await snap(`${dir}/05-ready.png`); console.log(locale, 'film done');
    await page.locator('.dock.ready .main').click(); await page.locator('.home').waitFor(); await calm(page); await sleep(2500); await snap(`${dir}/01-home.png`);
    for (const [route, name] of [['sizes', '06-sizes'], ['settings', '07-settings'], ['history', '08-history']]) { await page.locator(`.bar a[href="/${route}"]`).click(); await calm(page); await sleep(2500); await snap(`${dir}/${name}.png`); }
    await invoke(page, 'plugin:window|close', { label: 'main' }).catch(() => {}); await gone(s.app);
    // Several videos and a problem, for the other faces of the small window.
    s = await open([zombie, beach, capy], [480, 180]); n = 0;
    while (s.app.exitCode === null && n < 1500) { try { await s.snap(`${dir}/many/${String(n++).padStart(4, '0')}.jpg`); await sleep(120); } catch { break; } }
    await gone(s.app);
  } catch (e) { console.log(locale, 'STOPPED', String(e.stack ?? e).slice(0, 700)); process.exitCode = 1; spawnSync('taskkill', ['/IM', 'dropcut.exe', '/F']); await sleep(1500); }
}
process.exit();
