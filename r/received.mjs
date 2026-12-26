// received.mjs before|after: an installed 0.2.3 announces 0.3.0; with the installer of that address on top, everything stays.
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
const { chromium } = createRequire('C:/r/x.js')('playwright-core'); const APP = `${process.env.LOCALAPPDATA}\\DropCut\\dropcut.exe`, phase = process.argv[2];
fs.mkdirSync('photos', { recursive: true }); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0; const report = (ok, name, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${detail}`); };
const app = spawn(APP, [], { stdio: 'ignore', env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9337 --remote-allow-origins=*' } });
let page; for (let i = 0; i < 100 && !page; i++) { try { const b = await chromium.connectOverCDP('http://127.0.0.1:9337'); page = b.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost/.test(p.url())); } catch { /* not yet */ } await sleep(300); }
const invoke = (cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [cmd, args]); await page.waitForLoadState(); await sleep(2500);
const menu = () => execFileSync('powershell', ['-NoProfile', '-Command', "Get-ChildItem 'HKCU:\\Software\\Classes\\SystemFileAssociations\\.mp4\\shell' | ForEach-Object { $_.GetValue('') + $_.GetValue('MUIVerb') }"], { encoding: 'utf8' }).trim().split(/\r?\n/);
if (phase === 'before') {
  await page.evaluate(() => { localStorage.setItem('dropcut.locale.v1', 'pt-BR'); localStorage.setItem('dropcut.onboarding.v1', 'done'); });
  const now = await invoke('get_settings'); await invoke('save_settings', { settings: { ...now, locale: 'pt-BR', timeline_thumbnail_count: 7 } });
  let told = ''; for (let i = 0; i < 6 && !told; i++) { await page.evaluate(() => localStorage.removeItem('dropcut.updates.v2')); await page.reload(); await sleep(6000); told = (await page.locator('aside').filter({ hasText: '0.3.0' }).allInnerTexts()).join(' ').replace(/\s+/g, ' '); if (!told) { console.log('not told yet', await page.evaluate(() => localStorage.getItem('dropcut.updates.v2')?.slice(0, 120))); await sleep(10_000); } }
  report(told !== '', `${await invoke('plugin:app|version')} announces the new version`, told); console.log('menu', menu().join(' | '));
} else {
  const version = await invoke('plugin:app|version'), settings = await invoke('get_settings');
  report(version === '0.3.0', 'the new version is installed', version); report(settings.locale === 'pt-BR' && settings.timeline_thumbnail_count === 7, 'the settings stayed', `${settings.locale} ${settings.timeline_thumbnail_count}`);
  report(menu().length === 2, 'the menu is the new one', menu().join(' | ')); console.log('on top:', (await page.locator('[role=dialog]').allInnerTexts()).join(' ').replace(/\s+/g, ' ').slice(0, 400));
  report(await page.locator('aside').filter({ hasText: '0.3.0' }).count() === 0 || !/nova|new version/i.test(await page.locator('body').innerText()), 'no notice of its own version', 'ok');
}
await page.screenshot({ path: `photos/${phase}.png` }); await invoke('plugin:window|close', { label: 'main' }).catch(() => {}); await sleep(3000); if (app.exitCode === null) app.kill(); process.exit(failed ? 1 : 0);
