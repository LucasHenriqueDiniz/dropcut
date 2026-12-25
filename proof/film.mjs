// A smooth film of the whole way in each direction: the page advances one frame at a time.
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
const out = process.argv[2]; const FPS = 30; const { base, close } = serve('dist-look');
const browser = await chromium.launch({ channel: 'chrome' });
for (const d of [1, 2]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } }); await page.clock.install(); await page.goto(`${base}/look.html?d=${d}&work=5`); await page.waitForTimeout(900); await page.clock.runFor(300); await page.clock.pauseAt(new Date(Date.now() + 5000)).catch(() => {});
  await page.evaluate(() => { const c = document.createElement('div'); c.id = 'cursor'; c.innerHTML = '<svg width="34" height="34" viewBox="0 0 24 24"><path d="M4 2v18l5-4.6 3.2 7 3.6-1.6-3.2-6.9H20z" fill="#fff" stroke="#16101f" stroke-width="1.7" stroke-linejoin="round"/></svg>'; c.style.cssText = 'position:fixed;left:0;top:0;z-index:99;pointer-events:none;view-transition-name:cursor'; document.body.append(c); });
  const dir = `/tmp/film${d}`; await mkdir(dir, { recursive: true }); let i = 0; let mouse = [900, 760];
  const frame = async () => {
    await page.clock.runFor(i % 3 ? 33 : 34);
    await page.evaluate((ms) => { for (const a of document.getAnimations()) { if (a.playState === 'finished') continue; a.pause(); a.currentTime = (a.currentTime ?? 0) + ms; const end = a.effect.getComputedTiming().endTime; if (a.currentTime >= end) a.finish(); } }, 1000 / FPS);
    await page.screenshot({ path: `${dir}/${String(i++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 92 });
  };
  const wait = async (s) => { for (let k = 0; k < s * FPS; k++) await frame(); };
  const go = async (x, y, s) => { const [a, b] = mouse; const n = Math.round(s * FPS); for (let k = 1; k <= n; k++) { const e = k / n; const m = e * e * (3 - 2 * e); mouse = [a + (x - a) * m, b + (y - b) * m]; await page.mouse.move(...mouse); await page.evaluate(([l, t]) => { document.getElementById('cursor').style.transform = `translate(${l - 5}px, ${t - 3}px)`; }, mouse); await frame(); } };
  const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const click = async (l, s) => { await go(...(await middle(l)), s); await wait(0.15); await page.mouse.down(); await wait(0.1); await page.mouse.up(); };
  await go(880, 740, 0.1); await wait(0.9); await click(page.getByRole('button', { name: 'Escolher vídeo' }), 0.8); await wait(1.1);
  const track = await page.locator('.shots').boundingBox();
  for (const [name, to] of [['Fim do trecho', 80], ['Início do trecho', 31]]) { const [x, y] = await middle(page.getByRole('slider', { name })); await go(x, y, 0.6); await page.mouse.down(); await go(track.x + (to / 108) * track.width, y, 1.1); await page.mouse.up(); await wait(0.35); }
  await click(page.getByRole('button', { name: /^Comprimir/ }), 0.7); await go(1010, 420, 0.8); await wait(5.4); await wait(2.8);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/film-${d}.mp4`]); await page.close();
}
await browser.close(); close();
