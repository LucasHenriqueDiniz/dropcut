import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
const out = process.argv[2]; const root = path.resolve('dist-look');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  try { const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); const b = await readFile(f); r.setHeader('content-type', types[path.extname(f)] ?? 'application/octet-stream'); r.setHeader('accept-ranges', 'bytes');
    const range = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ''); if (range) { const from = +range[1]; const to = range[2] ? +range[2] : b.length - 1; r.statusCode = 206; r.setHeader('content-range', `bytes ${from}-${to}/${b.length}`); r.end(b.subarray(from, to + 1)); } else r.end(b);
  } catch { r.statusCode = 404; r.end('x'); }
}).listen(0);
const base = `http://localhost:${server.address().port}/look.html`;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const notes = [];
const shots = { home: 's=home', edit: 's=edit&t=2.6', trimmed: 's=edit&t=33&a=31&b=80', work: 's=work&p=46', done: 's=done&p=100', sizes: 's=sizes', settings: 's=settings' };
for (const d of [1, 2]) {
  for (const [size, viewport] of Object.entries({ '': { width: 1280, height: 860 }, '-p': { width: 1000, height: 680 }, '-g': { width: 1920, height: 1040 } })) for (const [name, query] of Object.entries(shots)) {
    if (size === '-g' && !['home', 'edit', 'work'].includes(name)) continue;
    const page = await browser.newPage({ viewport }); page.on('pageerror', (e) => notes.push(`${d} ${name} ${e.stack}`)); page.on('console', (m) => m.type() === 'error' && notes.push(`${d} ${name} ${m.text()}`));
    await page.goto(`${base}?d=${d}&${query}`); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(name === 'done' ? 1500 : 1100);
    await page.screenshot({ path: `${out}/${d}-${name}${size}.jpg`, type: 'jpeg', quality: 86 });
    if (!size || size === '-p') { const bad = await page.evaluate(() => { const cut = []; const low = []; const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      for (const n of document.querySelectorAll('#look *')) { const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()); if (!own) continue; const b = n.getBoundingClientRect(); if (!b.width) continue; const s = getComputedStyle(n);
        if (b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.left < -1) cut.push(n.textContent.trim().slice(0, 24)); if (parseFloat(s.fontSize) < 14) low.push(`${s.fontSize} ${n.textContent.trim().slice(0, 20)}`); }
      return { cut: [...new Set(cut)].slice(0, 8), small: [...new Set(low)].slice(0, 8) }; }); if (bad.cut.length || bad.small.length) notes.push(`${d}-${name}${size} ${JSON.stringify(bad)}`); }
    await page.close();
  }
  for (const [name, query] of Object.entries({ mini: 'p=46', 'mini-many': 'p=46&many', 'mini-done': 'p=100', ...(d === 1 && { small: 'small&p=46', 'small-many': 'small&many&p=71', 'small-done': 'small&p=100' }) })) { const page = await browser.newPage({ viewport: d === 1 && !name.startsWith('small') ? { width: 520, height: 320 } : { width: 460, height: 160 }, deviceScaleFactor: 2 }); await page.goto(`${base}?d=${d}&w=mini&${query}`); await page.waitForTimeout(1300); await page.screenshot({ path: `${out}/${d}-${name}.jpg`, type: 'jpeg', quality: 88 }); await page.close(); }
  // The whole way, with the mouse and with keys.
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } }); page.on('pageerror', (e) => notes.push(`${d} way ${e.stack}`));
  await page.goto(`${base}?d=${d}`); await page.getByRole('button', { name: 'Escolher vídeo' }).click(); await page.waitForTimeout(900);
  await page.getByRole('slider', { name: 'Fim do trecho' }).focus(); for (let i = 0; i < 4; i++) await page.keyboard.press('PageDown'); const end = await page.getByRole('slider', { name: 'Fim do trecho' }).getAttribute('aria-valuetext');
  const s = await page.getByRole('slider', { name: 'Início do trecho' }).boundingBox(); await page.mouse.move(s.x + s.width / 2, s.y + 30); await page.mouse.down(); await page.mouse.move(s.x + 200, s.y + 30, { steps: 6 }); await page.mouse.up(); const start = await page.getByRole('slider', { name: 'Início do trecho' }).getAttribute('aria-valuetext');
  await page.getByRole('button', { name: /^Comprimir/ }).click(); await page.waitForTimeout(4500); await page.screenshot({ path: `${out}/${d}-way-work.jpg`, type: 'jpeg', quality: 80 });
  await page.getByRole('button', { name: 'Outro vídeo' }).waitFor({ timeout: 25000 }); await page.waitForTimeout(400); await page.getByRole('button', { name: 'Outro vídeo' }).click(); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/${d}-way-home.jpg`, type: 'jpeg', quality: 80 });
  notes.push(`${d} way: ${start} to ${end}, back home`); await page.close();
}
await writeFile(`${out}/notes.txt`, notes.join('\n')); console.log(notes.join('\n')); await browser.close(); server.close();
