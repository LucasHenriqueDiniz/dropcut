// The screens of version 0.2.2 with the same video the two directions show.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
const out = process.argv[2]; await mkdir(out, { recursive: true });
const { base, close } = serve('old/dist', 'proof', 'public');
const browser = await chromium.launch({ channel: 'chrome' }); const notes = [];
function standIn({ history }) {
  const callbacks = new Map(); const listeners = new Map();
  let settings = { default_output: 'same_folder', default_format: 'original', keep_audio_default: true, default_preset_id: 'discord-free-20', auto_open_output_folder: false, output_filename_template: '{target}mb_{name}', timeline_thumbnail_count: 12, locale: 'pt-BR', check_updates: false };
  const answers = {
    'plugin:app|version': () => '0.2.2',
    'plugin:event|listen': ({ event, handler }) => { listeners.set(event, [...(listeners.get(event) ?? []), handler]); return handler; },
    'plugin:dialog|open': () => 'C:\\Videos\\fugindo dos zumbis.mp4',
    'plugin:dialog|save': () => 'C:\\Videos\\20mb_fugindo dos zumbis.mp4',
    get_settings: () => settings, save_settings: (a) => { settings = a.settings; },
    load_presets: () => [['discord-free', '10 MB', 10, 'Bem leve'], ['discord-free-20', '20 MB', 20, 'Discord grátis'], ['discord-nitro', '50 MB', 50, 'Nitro Basic'], ['discord-nitro-max', '500 MB', 500, 'Nitro']].map(([id, label, targetMiB, description]) => ({ id, label, targetMiB, visible: true, description: '' })),
    load_history: () => history, check_health: () => ({ ffmpeg: { found: true }, ffprobe: { found: true } }), is_background_launch: () => false, is_context_menu_installed: () => true, set_context_menu: ({ enabled }) => enabled,
    generate_video_thumbnails: () => Array.from({ length: 12 }, (_, i) => `frames/f${i}.jpg`),
    suggest_output_path: () => 'C:\\Videos\\20mb_fugindo dos zumbis.mp4',
    probe_video: ({ inputPath }) => ({ path: inputPath, file_name: 'fugindo dos zumbis.mp4', duration_seconds: 108, width: 1920, height: 1080, fps: 30, size_bytes: 409e6, has_audio: true, video_codec: 'h264', audio_codec: 'aac', video_index: 0, audio_index: 1, is_hdr: false }),
    estimate_export: ({ durationSeconds }) => ({ fits: true, videoKbps: durationSeconds > 79 ? 1400 : 3200, audioKbps: 128, height: durationSeconds > 79 ? 900 : 1080, fps: 30, smallestBytes: 1, audioNeedsMib: 1 }),
  };
  Object.assign(window, {
    send: (event, payload) => listeners.get(event)?.forEach((id) => callbacks.get(id)?.({ event, id, payload })),
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
    __TAURI_INTERNALS__: {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      convertFileSrc: (path) => (path.endsWith('.jpg') ? `/${path}` : '/look/clip.mp4'),
      transformCallback: (callback) => { const id = callbacks.size + 1; callbacks.set(id, callback); return id; },
      invoke: async (command, args = {}) => answers[command]?.(args) ?? null,
    },
  });
  localStorage.setItem('dropcut.locale.v1', 'pt-BR'); localStorage.setItem('dropcut.onboarding.v1', 'done'); localStorage.setItem('dropcut.lastVersion.v1', '0.2.2');
}
async function open(path, viewport = { width: 1280, height: 860 }, mini = false) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: mini ? 2 : 1 }); page.on('pageerror', (e) => notes.push(`${path} ${e}`)); page.setDefaultTimeout(9000);
  await page.addInitScript(standIn, { history: [] }); if (mini) await page.addInitScript(() => { window.__DROPCUT_MODE__ = 'progress'; });
  await page.goto(base + path); await page.waitForTimeout(2500); return page;
}
const shot = (page, name) => page.screenshot({ path: `${out}/0-${name}.jpg`, type: 'jpeg', quality: 86 });
const send = (page, payload) => page.evaluate((p) => window.send('encode-progress', p), { state: 'encoding', progress: 0, result: null, error: null, ...payload });
const DONE = { state: 'done', progress: 100, result: { outputPath: 'C:\\Videos\\20mb_fugindo dos zumbis.mp4', outputBytes: 19.4e6, targetBytes: 20971520 } };
try {
  const page = await open('/'); await shot(page, 'home');
  await page.getByRole('button', { name: 'Escolher vídeo' }).first().click(); await page.waitForTimeout(2500); await shot(page, 'edit');
  const track = await page.getByRole('slider', { name: /linha do tempo|timeline/i }).first().boundingBox();
  const drag = async (from, to) => { await page.mouse.move(track.x + from * track.width, track.y + 55); await page.mouse.down(); await page.mouse.move(track.x + to * track.width, track.y + 55, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300); };
  await drag(0.9985, 80 / 108); await drag(0.0015, 31 / 108); await page.waitForTimeout(900); await shot(page, 'trimmed');
  await page.getByRole('button', { name: /^Exportar/ }).last().click(); await page.waitForTimeout(400); await send(page, { progress: 46 }); await page.waitForTimeout(700); await shot(page, 'work');
  await send(page, DONE); await page.waitForTimeout(900); await shot(page, 'done'); await page.close();
} catch (e) { notes.push(`way: ${e.message.slice(0, 300)}`); }
for (const [path, name] of [['/presets', 'sizes'], ['/settings', 'settings']]) { const page = await open(path); await shot(page, name); await page.close(); }
{ const page = await open('/', { width: 520, height: 320 }, true); await send(page, { progress: 46 }); await page.waitForTimeout(700); await shot(page, 'mini'); await send(page, DONE); await page.waitForTimeout(500); await shot(page, 'mini-done'); await page.close(); }
await writeFile(`${out}/notes.txt`, `today: ${notes.join('\n') || 'fine'}\n`); await browser.close(); close();
