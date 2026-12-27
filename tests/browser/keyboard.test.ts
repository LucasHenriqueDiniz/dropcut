// Uses the built screens with nothing but a keyboard, in the browser engine
// that Windows gives the app. The Rust side is a stand-in that writes down what
// it was asked for.
//   npm run build && npm run test:browser
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { preview, type PreviewServer } from 'vite';

const CLIP = `data:video/webm;base64,${readFileSync(new URL('./clip.webm', import.meta.url)).toString('base64')}`;
const FRAME = 1 / 60;

type Asked = { command: string; args: Record<string, unknown> };
type Options = { locale?: string; intro?: 'done' | 'first'; sizeBytes?: number; playsEverywhere?: boolean; busy?: boolean; broken?: string };

let server: PreviewServer;
let browser: Browser;

before(async () => {
  server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' });
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

/** Runs inside the page, before the app does. */
function standIn({ clip, locale, intro, sizeBytes, playsEverywhere, busy, broken }: { clip: string } & Required<Options>) {
  const asked: Asked[] = [];
  const callbacks = new Map<number, (event: unknown) => void>();
  const listeners = new Map<string, number[]>();
  let settings: Record<string, unknown> = {
    default_output: 'same_folder', default_format: 'original', keep_audio_default: true, default_preset_id: 'discord-free-20',
    auto_open_output_folder: false, output_filename_template: '{target}mb_{name}', timeline_thumbnail_count: 12, locale, check_updates: busy,
    copy_when_done: true, menu_preset_id: 'discord-free-20',
  };
  const answers: Record<string, (args: Record<string, never>) => unknown> = {
    'plugin:app|version': () => '0.2.2',
    'plugin:event|listen': ({ event, handler }) => {
      listeners.set(event, [...(listeners.get(event) ?? []), handler]);
      return handler;
    },
    ask_for_video: () => 'C:\\Videos\\clip.mp4',
    ask_where_to_save: () => 'C:\\Videos\\out.mp4',
    get_settings: () => settings,
    save_settings: (args) => { settings = args.settings; },
    load_presets: () => [
      ['discord-free', '10 MB', 10], ['discord-free-20', '20 MB', 20], ['discord-nitro', '50 MB', 50], ['discord-nitro-max', '500 MB', 500],
    ].map(([id, label, targetMiB]) => ({ id, label, targetMiB, visible: true, description: '' })),
    load_history: () => (busy ? ['cat', 'zombie'] : []).map((name) => ({
      id: name, createdAt: new Date().toISOString(), inputPath: `C:\\Videos\\${name}.mp4`, outputPath: `C:\\Videos\\20mb_${name}.mp4`,
      inputSizeBytes: 4e8, outputSizeBytes: 2e7, compressionRatio: 0.95, durationSeconds: 20,
    })),
    check_health: () => ({ ffmpeg: { found: true }, ffprobe: { found: true } }),
    is_context_menu_installed: () => !busy,
    set_context_menu: ({ enabled }) => enabled,
    generate_video_thumbnails: () => [],
    suggest_output_path: () => 'C:\\Videos\\20mb_clip.mp4',
    probe_video: ({ inputPath }) => ({
      path: inputPath, file_name: 'clip.mp4', duration_seconds: 20, width: 1920, height: 1080, fps: 60, size_bytes: sizeBytes,
      has_audio: true, video_codec: 'h264', audio_codec: 'aac', video_index: 0, audio_index: 1, is_hdr: false, plays_everywhere: playsEverywhere,
    }),
    longest_clips: ({ heights }) => (heights as number[]).map((_, index) => 30 * (index + 1)),
    take_opened_video: () => null,
    estimate_export: () => ({ fits: true, videoKbps: 9000, audioKbps: 128, height: 1080, fps: 60, smallestBytes: 1, audioNeedsMib: 1 }),
  };

  Object.assign(window, {
    asked,
    send: (event: string, payload: unknown) => listeners.get(event)?.forEach((id) => callbacks.get(id)?.({ event, id, payload })),
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
    __TAURI_INTERNALS__: {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      convertFileSrc: () => clip,
      transformCallback: (callback: (event: unknown) => void) => {
        const id = callbacks.size + 1;
        callbacks.set(id, callback);
        return id;
      },
      invoke: async (command: string, args: Record<string, never> = {}) => {
        asked.push({ command, args });
        if (command === broken) throw { code: 'fileWindow', message: 'Class not registered' };
        return answers[command]?.(args) ?? null;
      },
    },
  });
  localStorage.setItem('dropcut.locale.v1', locale);
  if (intro === 'done') localStorage.setItem('dropcut.onboarding.v1', 'done');
}

async function open(path = '/', { locale = 'en', intro = 'done', sizeBytes = 400 * 1024 * 1024, playsEverywhere = false, busy = false, broken = '' }: Options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.setDefaultTimeout(8000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.addInitScript(standIn, { clip: CLIP, locale, intro, sizeBytes, playsEverywhere, busy, broken });
  await page.route('https://api.github.com/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { tag_name: 'v9.9.9', draft: false, prerelease: false, body: '## English\n\n- Something new.' } }));
  await page.goto(new URL(path, server.resolvedUrls!.local[0]).href);
  await page.locator('#boot-splash').waitFor({ state: 'detached' });
  return { page, problems };
}

type Role = Parameters<Page['getByRole']>[0];
const focused = (page: Page) => page.evaluate(() => {
  const node = document.activeElement;
  return `${node?.getAttribute('role') ?? node?.tagName.toLowerCase()} "${node?.getAttribute('aria-label') ?? node?.textContent?.trim()}"`;
});

/** Presses Tab until the control has the focus, the way a person would look for it. */
async function tabTo(page: Page, role: Role, name: string | RegExp) {
  const wanted = page.getByRole(role, { name, exact: typeof name === 'string' });
  await wanted.waitFor();
  for (let i = 0; i < 40; i += 1) {
    if (await wanted.evaluate((node) => node === document.activeElement)) return wanted;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${role} ${name}, it is on ${await focused(page)}`);
}

async function press(page: Page, key: string, times = 1) {
  for (let i = 0; i < times; i += 1) await page.keyboard.press(key);
}

const valueOf = async (page: Page, name: string) => Number(await page.getByRole('slider', { name, exact: true }).getAttribute('aria-valuenow'));
const pictureAt = (page: Page) => page.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime);
const near = (actual: number, expected: number, allowed = 0.006) => assert.ok(Math.abs(actual - expected) <= allowed, `${actual} is not ${expected}`);
const askedFor = (page: Page, command: string) => page.evaluate((name) => (window as unknown as { asked: Asked[] }).asked.filter((item) => item.command === name).map((item) => item.args), command);
const progress = (page: Page, state: string, extra: object = {}) => page.evaluate((payload) => (window as unknown as { send: (event: string, payload: unknown) => void }).send('encode-progress', payload), { state, progress: 40, result: null, error: null, ...extra });

async function openClip(page: Page) {
  await tabTo(page, 'button', 'Choose video');
  await press(page, 'Enter');
  await page.getByRole('slider', { name: 'Start of the clip' }).waitFor();
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
}

const MEGABYTE = 1024 * 1024;
const finish = (page: Page, result: object = {}) => progress(page, 'done', {
  progress: 100,
  result: { outputPath: 'C:\\Videos\\out.mp4', outputBytes: 19 * MEGABYTE, targetBytes: 20 * MEGABYTE, untouched: false, copied: true, ...result },
});

test('opens, trims, picks a size and exports without a mouse', async () => {
  const { page, problems } = await open();
  await openClip(page);

  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Shift+ArrowRight', 4);
  await press(page, 'ArrowRight', 3);
  near(await valueOf(page, 'Start of the clip'), 4 + 3 * FRAME);
  await page.waitForFunction((time) => Math.abs(document.querySelector('video')!.currentTime - time) < 0.002, 4 + 3 * FRAME);
  assert.equal(await page.getByRole('slider', { name: 'Start of the clip' }).getAttribute('aria-valuetext'), '0:04.05');

  await tabTo(page, 'slider', 'End of the clip');
  await press(page, 'PageDown');
  await press(page, 'ArrowLeft');
  near(await valueOf(page, 'End of the clip'), 10 - FRAME);

  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(page), 'slider "Position in the video"');
  await press(page, 'End');
  const [needle, track] = await Promise.all([page.getByRole('slider', { name: 'Position in the video' }).boundingBox(), page.getByRole('group', { name: 'Video timeline' }).boundingBox()]);
  assert.ok(needle!.x + needle!.width <= track!.x + track!.width + 14, 'the needle is out of sight at the end');
  await press(page, 'Home');
  await press(page, 'ArrowRight');
  near(await valueOf(page, 'Position in the video'), FRAME);
  await page.waitForFunction((time) => Math.abs(document.querySelector('video')!.currentTime - time) < 0.002, FRAME);

  await tabTo(page, 'radio', /^20 MB/);
  await press(page, 'ArrowRight');
  await page.getByRole('radio', { name: /^50 MB/, checked: true }).waitFor();
  assert.match(await focused(page), /^radio "50 MB/);
  await press(page, 'Tab');
  assert.equal(await focused(page), 'a "Another size"', 'Tab goes through every size');

  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('progressbar', { name: 'Compressing to 50 MB' }).waitFor();
  const [{ request }] = (await askedFor(page, 'start_encode')) as [{ request: Record<string, number> }];
  assert.equal(request.target, 50);
  near(request.startSeconds, 4 + 3 * FRAME, 1e-6);
  near(request.endSeconds, 10 - FRAME, 1e-6);
  const saves = (await askedFor(page, 'save_settings')) as { settings: { default_preset_id: string } }[];
  assert.equal(saves.at(-1)?.settings.default_preset_id, 'discord-nitro', 'the size is not remembered');
  assert.deepEqual(problems, []);
  await page.close();
});

test('an export is followed, stopped and left with the keyboard', async () => {
  const { page, problems } = await open();
  await openClip(page);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  assert.equal(await focused(page), 'button "Cancel export"');

  await progress(page, 'encoding');
  await page.waitForFunction(() => document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') === '40');
  await press(page, 'Escape');
  assert.equal(await page.getByRole('progressbar').count(), 1, 'Escape must not hide an export that is still running');
  await press(page, 'Enter');
  assert.equal((await askedFor(page, 'cancel_export')).length, 1);
  await progress(page, 'cancelled');
  await page.getByRole('alert').filter({ hasText: 'Nothing was saved' }).waitFor();
  assert.equal(await focused(page), 'button "Compress"');

  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  await finish(page);
  await page.getByRole('group', { name: 'Ready: 19 MB' }).waitFor();
  assert.equal(await focused(page), 'group "Ready: 19 MB"', 'a screen reader does not hear that it is ready');
  assert.match(await page.evaluate(() => document.getElementById(document.activeElement!.getAttribute('aria-describedby')!)!.textContent!), /already copied/);
  await page.getByRole('status').filter({ hasText: 'It is already copied. Paste it in the chat with Ctrl + V.' }).waitFor();
  const visited: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    await press(page, 'Tab');
    visited.push(await focused(page));
  }
  assert.deepEqual(visited, ['button "Copy"', 'button "Show in the folder"', 'button "Change the cut"', 'button "Another video"']);
  await press(page, 'Shift+Tab', 3);
  await press(page, 'Enter');
  assert.deepEqual(await askedFor(page, 'copy_export'), [{ outputPath: 'C:\\Videos\\out.mp4' }]);
  await press(page, 'Escape');
  await page.getByRole('slider', { name: 'Start of the clip' }).waitFor();
  assert.equal(await focused(page), 'button "Compress"');
  assert.deepEqual(problems, []);
  await page.close();
});

test('an export goes on behind another screen, and says there that it ended', async () => {
  const { page, problems } = await open();
  await openClip(page);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  await page.getByRole('link', { name: 'Settings' }).press('Enter');
  await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
  await progress(page, 'encoding');
  await page.locator('header').getByText('40%').waitFor();
  await finish(page);
  await page.locator('header').getByText('Ready: 19 MB').waitFor();
  await page.getByRole('link', { name: 'Back to clip.mp4' }).press('Enter');
  await page.getByRole('group', { name: 'Ready: 19 MB' }).waitFor();
  assert.deepEqual(problems, []);
  await page.close();
});

test('a file that was not copied, or came out too big, says so', async () => {
  const { page } = await open();
  await openClip(page);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await finish(page, { copied: false });
  await page.getByRole('status').filter({ hasText: 'Copy it and paste it in the chat with Ctrl + V.' }).waitFor();
  await press(page, 'Escape');
  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  await finish(page, { outputBytes: 21.13 * MEGABYTE, copied: false });
  await page.getByRole('group', { name: 'Over the limit' }).getByText('21.13 MB').waitFor();
  await page.close();
});

test('an export that failed can be tried again', async () => {
  const { page } = await open();
  await openClip(page);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await progress(page, 'error', { progress: 0, error: { code: 'diskFull', message: 'no space' } });
  await page.getByRole('alert').filter({ hasText: 'The disk is full' }).waitFor();
  await tabTo(page, 'button', 'Try again');
  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  const [first, second] = await askedFor(page, 'start_encode');
  assert.deepEqual(second, first);
  await page.close();
});

test('a video that is playing stops when the export starts', async () => {
  const { page } = await open();
  await openClip(page);
  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Space');
  await page.waitForFunction(() => !document.querySelector('video')!.paused);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  assert.equal(await page.evaluate(() => document.querySelector('video')!.paused), true);
  await page.close();
});

test('a question before the export can be answered or left with the keyboard', async () => {
  const { page } = await open('/', { sizeBytes: 5 * MEGABYTE });
  await openClip(page);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('dialog', { name: 'This video is already small enough' }).waitFor();
  await press(page, 'Shift+Tab');
  assert.equal(await focused(page), 'button "Compress anyway"');
  await press(page, 'Tab');
  assert.equal(await focused(page), 'button "Cancel"');
  await press(page, 'Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await focused(page), 'button "Compress"');
  assert.equal((await askedFor(page, 'start_encode')).length, 0);
  await page.close();
});

test('when Windows does not open the save window, the video can go to its own folder', async () => {
  const { page } = await open('/', { broken: 'ask_where_to_save' });
  await openClip(page);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  const why = page.getByRole('dialog', { name: 'The save window did not open' });
  await why.getByText('DropCut can save 20mb_clip.mp4 in the folder of the video.').waitFor();
  assert.equal((await askedFor(page, 'start_encode')).length, 0);
  await press(page, 'Escape');
  await why.waitFor({ state: 'detached' });
  assert.equal(await focused(page), 'button "Compress"');

  await press(page, 'Enter');
  await why.waitFor();
  await tabTo(page, 'button', 'Save in that folder');
  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  const [{ request }] = await askedFor(page, 'start_encode') as { request: { outputPath: string } }[];
  assert.equal(request.outputPath, 'C:\\Videos\\20mb_clip.mp4');
  await page.close();
});

test('when Windows does not open the window to pick a video, the screen says what to do', async () => {
  for (const [path, button] of [['/', 'Choose video'], ['/history', 'Compress another video']] as const) {
    const { page } = await open(path, { broken: 'ask_for_video', busy: path === '/history' });
    await tabTo(page, 'button', button);
    await press(page, 'Enter');
    await page.getByText('Windows did not open the window to pick a file.').waitFor();
    await page.close();
  }
});

test('a whole video that already fits goes out without a question', async () => {
  const { page, problems } = await open('/', { sizeBytes: 5 * MEGABYTE, playsEverywhere: true });
  await openClip(page);
  await tabTo(page, 'button', 'Save as it is');
  await press(page, 'Enter');
  await page.waitForFunction(() => (window as unknown as { asked: Asked[] }).asked.some((item) => item.command === 'start_encode'));
  await finish(page, { outputBytes: 5 * MEGABYTE, untouched: true });
  await page.getByText('It was already under 20 MB, so it came out the same, with no loss.').waitFor();
  await press(page, 'Escape');

  // A cut is another file, and it has to be encoded.
  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Shift+ArrowRight');
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('dialog', { name: 'This video is already small enough' }).waitFor();
  assert.deepEqual(problems, []);
  await page.close();
});

test('Space plays and stops from any handle', async () => {
  const { page } = await open();
  await openClip(page);
  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Space');
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.1);
  await press(page, 'Space');
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor();
  await page.close();
});

test('I and O cut where the needle is, from anywhere in the timeline', async () => {
  const { page, problems } = await open();
  await openClip(page);
  const cut = async () => [await valueOf(page, 'Start of the clip'), await valueOf(page, 'End of the clip')];

  await tabTo(page, 'slider', 'Position in the video');
  await press(page, 'Shift+ArrowRight', 5);
  await press(page, 'i');
  assert.deepEqual(await cut(), [5, 20]);
  await page.getByRole('status').filter({ hasText: 'Start of the clip: 0:05.00' }).waitFor({ state: 'attached' });
  await press(page, 'Shift+ArrowRight', 3);
  await press(page, 'O');
  assert.deepEqual(await cut(), [5, 8]);
  await page.getByRole('status').filter({ hasText: 'End of the clip: 0:08.00' }).waitFor({ state: 'attached' });

  // Past the other end, the piece reaches the edge of the video.
  await tabTo(page, 'button', 'Play');
  await press(page, 'i');
  assert.deepEqual(await cut(), [8, 20]);
  await tabTo(page, 'slider', 'Position in the video');
  await press(page, 'Shift+ArrowLeft', 4);
  await press(page, 'o');
  assert.deepEqual(await cut(), [0, 4]);

  // Other shortcuts with the same letters, and the rest of the screen, are left alone.
  await press(page, 'Shift+ArrowRight', 2);
  await press(page, 'Control+i');
  await tabTo(page, 'button', 'Compress');
  await press(page, 'i');
  assert.deepEqual(await cut(), [0, 4]);
  assert.deepEqual(problems, []);
  await page.close();
});

test('O while it plays ends the piece at that very picture', async () => {
  const { page } = await open();
  await openClip(page);
  await press(page, 'Space');
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.9);
  await press(page, 'o');
  const [end, picture] = [await valueOf(page, 'End of the clip'), await pictureAt(page)];
  assert.ok(end > 0.88 && end <= picture + 0.3, `${end} was not where the video was, near ${picture}`);
  // It stops there and goes back to the start, like at the end of any piece.
  await page.waitForFunction(() => document.querySelector('video')!.paused && document.querySelector('video')!.currentTime < 0.01);
  await page.close();
});

test('the piece that was cut moves whole, and only exists when there is one', async () => {
  const { page, problems } = await open();
  await openClip(page);
  const piece = page.getByRole('slider', { name: 'The whole clip' });
  assert.equal(await piece.count(), 0);
  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Shift+ArrowRight', 5);
  await tabTo(page, 'slider', 'End of the clip');
  await press(page, 'PageDown');
  await press(page, 'Shift+ArrowLeft', 2);

  await tabTo(page, 'slider', 'The whole clip');
  assert.equal(await piece.getAttribute('aria-valuetext'), '0:05.00 to 0:08.00');
  await press(page, 'Shift+ArrowRight');
  await press(page, 'ArrowRight');
  assert.equal(await piece.getAttribute('aria-valuetext'), '0:06.02 to 0:09.02');
  await press(page, 'PageUp');
  assert.equal(await piece.getAttribute('aria-valuetext'), '0:16.02 to 0:19.02');
  await press(page, 'End');
  assert.equal(await piece.getAttribute('aria-valuetext'), '0:17.00 to 0:20.00');
  await page.waitForFunction(() => Math.abs(document.querySelector('video')!.currentTime - 17) < 0.002);
  await press(page, 'Home');
  assert.equal(await piece.getAttribute('aria-valuetext'), '0:00.00 to 0:03.00');
  assert.deepEqual(problems, []);
  await page.close();
});

test('the position is not read aloud over the video, only where it stops', async () => {
  const { page } = await open();
  await openClip(page);
  await tabTo(page, 'slider', 'Position in the video');
  await press(page, 'Space');
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.8);
  assert.equal(await valueOf(page, 'Position in the video'), 0);
  await press(page, 'Space');
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor();
  assert.ok(await valueOf(page, 'Position in the video') > 0.5);
  await page.close();
});

test('the keyboard always goes on from the screen, never from nothing', async () => {
  const { page, problems } = await open('/', { busy: true });
  const isAt = async (wanted: string) => {
    // A screen may still be turning into the other.
    for (let i = 0; i < 30 && (await focused(page)) !== wanted; i += 1) await page.waitForTimeout(100);
    assert.equal(await focused(page), wanted);
  };
  await tabTo(page, 'button', 'Stop telling me about this version');
  await press(page, 'Enter');
  await isAt('h1 "Drop a video here."');
  await tabTo(page, 'button', 'Turn it on');
  await press(page, 'Enter');
  await page.getByText('right-click the video and pick').waitFor();
  assert.match(await focused(page), /^p "Even faster: right-click the video/, 'what it did is not read aloud');

  await openClip(page);
  await isAt('group "clip.mp4 is open"');
  await press(page, 'Space');
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  await press(page, 'Space');

  await tabTo(page, 'link', 'Another size');
  await press(page, 'Enter');
  await isAt('h1 "Sizes"');
  await tabTo(page, 'link', 'Back');
  await press(page, 'Enter');
  await isAt('group "clip.mp4 is open"');

  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('progressbar').waitFor();
  await progress(page, 'cancelled');
  const notice = page.getByRole('alert').filter({ hasText: 'Nothing was saved' });
  await notice.waitFor();
  await tabTo(page, 'button', 'Dismiss');
  await page.waitForTimeout(4500);
  assert.equal(await notice.count(), 1, 'it went away with the keyboard on it');
  await press(page, 'Enter');
  await isAt('group "clip.mp4 is open"');

  await tabTo(page, 'button', 'Close the video');
  await press(page, 'Enter');
  await isAt('h1 "Drop a video here."');

  await tabTo(page, 'link', 'History');
  await press(page, 'Enter');
  await isAt('h1 "History"');
  await tabTo(page, 'button', 'Clear history');
  await press(page, 'Enter');
  await page.getByText('Nothing here yet').waitFor();
  await isAt('h1 "History"');
  assert.deepEqual(problems, []);
  await page.close();
});

test('the keys of the browser inside do not throw the cut away', async () => {
  const { page } = await open();
  await openClip(page);
  await page.evaluate(() => {
    const stopped: string[] = [];
    Object.assign(window, { stopped });
    window.addEventListener('keydown', (event) => { if (event.defaultPrevented) stopped.push(event.key); });
  });
  for (const key of ['F5', 'Control+r', 'Control+p', 'Control+f', 'Control+c', 'r', 'Control+=']) await press(page, key);
  assert.deepEqual(await page.evaluate(() => (window as unknown as { stopped: string[] }).stopped), ['F5', 'r', 'p', 'f']);
  await page.getByRole('slider', { name: 'Start of the clip' }).waitFor();
  await page.close();
});

test('what opens on top is read whole', async () => {
  const words = (page: Page) => page.getByRole('dialog').evaluate((node) => document.getElementById(node.getAttribute('aria-describedby') ?? '')?.textContent ?? '');
  const tour = await open('/', { intro: 'first' });
  await tour.page.getByRole('dialog').waitFor();
  assert.match(await words(tour.page), /It’s this easy/);
  await tour.page.close();

  const { page } = await open('/', { sizeBytes: 5 * MEGABYTE });
  await openClip(page);
  await tabTo(page, 'button', 'Compress');
  await press(page, 'Enter');
  await page.getByRole('dialog').waitFor();
  assert.ok((await words(page)).length > 40);
  await page.close();
});

test('every stop of the keyboard is in sight, with a ring around it', async () => {
  const { page } = await open('/', { busy: true });
  const walk = async (where: string) => {
    await page.evaluate(() => { (window as unknown as { first: unknown }).first = null; });
    const seen = new Set<string>();
    for (let i = 0; i < 80; i += 1) {
      await press(page, 'Tab');
      const stop = await page.evaluate(() => {
        const node = document.activeElement as HTMLElement;
        if (node === document.body) return null;
        const mine = window as unknown as { first: unknown };
        if (mine.first === node) return 'around';
        mine.first ??= node;
        const style = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        const isIn = box.width > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
        return { name: node.getAttribute('aria-label') ?? node.textContent ?? '', ring: style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 3, isIn };
      });
      if (stop === 'around') break;
      if (!stop) continue;
      assert.ok(stop.ring, `${where}: no ring on "${stop.name}"`);
      assert.ok(stop.isIn, `${where}: "${stop.name}" is out of sight`);
      seen.add(stop.name);
    }
    assert.ok(seen.size > 8, `${where}: only ${seen.size} stops`);
  };

  await walk('home');
  await openClip(page);
  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Shift+ArrowRight', 3);
  await walk('editor');
  for (const where of ['sizes', 'history', 'settings']) {
    await page.locator(`header a[href="/${where}"]`).press('Enter');
    await page.locator('h1').waitFor();
    await page.waitForFunction(() => !document.documentElement.matches(':active-view-transition'));
    await walk(where);
  }
  await page.close();
});

test('the mouse still drags, and the arrows go on from there', async () => {
  const { page } = await open();
  await page.getByRole('button', { name: 'Choose video' }).click();
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
  // The engine ignores the mouse while one screen turns into the other.
  await page.waitForFunction(() => !document.documentElement.matches(':active-view-transition'));
  const track = (await page.getByRole('group', { name: 'Video timeline' }).boundingBox())!;
  const x = (seconds: number) => track.x + (seconds / 20) * track.width;
  const y = track.y + track.height * 0.7;

  // With nothing cut yet there is no piece to move, so a drag looks through the video.
  await page.mouse.move(x(8), y);
  await page.mouse.down();
  await page.mouse.move(x(9), y);
  await page.mouse.move(x(10), y);
  await page.mouse.up();
  await page.waitForFunction(() => Math.abs(document.querySelector('video')!.currentTime - 10) < 0.05);
  assert.equal(await focused(page), 'slider "Position in the video"');

  // The handle is drawn just outside the piece it holds, and a few pixels off still count.
  await page.mouse.move(x(0) - 26, y);
  await page.mouse.down();
  await page.mouse.move(x(3), y);
  await page.mouse.move(x(5), y);
  await page.mouse.up();
  const dragged = await valueOf(page, 'Start of the clip');
  near(dragged, 5, 0.1);
  assert.equal(await focused(page), 'slider "Start of the clip"');
  const marked = () => page.getByRole('slider', { name: 'Start of the clip' }).evaluate((node) => node.matches(':focus-visible'));
  assert.equal(await marked(), false, 'the mark of the keyboard is not for the mouse');
  await press(page, 'Shift+ArrowRight');
  near(await valueOf(page, 'Start of the clip'), dragged + 1, 0.02);

  await page.mouse.click(x(12), y);
  await page.waitForFunction(() => Math.abs(document.querySelector('video')!.currentTime - 12) < 0.05);
  const clicked = await pictureAt(page);
  await press(page, 'ArrowRight');
  await page.waitForFunction((time) => document.querySelector('video')!.currentTime > time, clicked);
  near(await pictureAt(page), clicked + FRAME, FRAME);
  await page.close();
});

test('the settings are kept as they change', async () => {
  const { page, problems } = await open('/settings');
  await tabTo(page, 'switch', 'Keep the sound');
  await page.getByRole('switch', { name: 'Keep the sound', checked: true }).waitFor();
  await press(page, 'Space');
  await page.getByRole('switch', { name: 'Keep the sound', checked: false }).waitFor();
  await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor();
  const saved = async () => ((await askedFor(page, 'save_settings')) as { settings: Record<string, unknown> }[]).at(-1)?.settings;
  assert.equal((await saved())?.keep_audio_default, false);

  await page.getByRole('radiogroup', { name: 'Main size' }).getByRole('radio', { name: '20 MB' }).focus();
  await press(page, 'ArrowRight');
  assert.equal((await saved())?.menu_preset_id, 'discord-nitro');
  await page.getByRole('img', { name: 'Windows menu with “Compress for Discord (50 MB)”' }).waitFor();

  const template = page.getByRole('textbox', { name: 'Name template' });
  await template.fill('{name}-{target}');
  await page.getByText('running from the zombies-50.mp4').waitFor();
  await page.waitForFunction(() => (window as unknown as { asked: Asked[] }).asked.some((item) => item.command === 'save_settings' && (item.args.settings as Record<string, unknown>).output_filename_template === '{name}-{target}'));
  assert.deepEqual(problems, []);
  await page.close();
});

test('a new size is made, chosen for the menu and deleted with the keyboard', async () => {
  const { page, problems } = await open('/sizes');
  await tabTo(page, 'spinbutton', 'Size in MB');
  await page.keyboard.type('8');
  await press(page, 'Enter');
  const made = page.getByRole('button', { name: /^8\s*MB/ });
  await made.waitFor();
  assert.equal(await made.getAttribute('aria-pressed'), 'true');
  assert.match(await focused(page), /^button "8\s*MB/, 'the new size does not have the keyboard');

  await page.getByRole('button', { name: 'Edit 8 MB' }).press('Enter');
  assert.equal(await focused(page), 'input "Size in MB"');
  await tabTo(page, 'button', 'Cancel');
  await press(page, 'Enter');
  assert.equal(await focused(page), 'button "Edit 8 MB"');

  await page.getByRole('button', { name: 'Make 8 MB the main one' }).press('Enter');
  await page.getByRole('button', { name: /^Main\s*8\s*MB/ }).waitFor();
  assert.match(await focused(page), /^button "Main\s*8\s*MB/);
  const saves = (await askedFor(page, 'save_settings')) as { settings: { menu_preset_id: string } }[];
  assert.match(saves.at(-1)!.settings.menu_preset_id, /^custom-/);

  await page.getByRole('button', { name: 'Delete 8 MB' }).press('Enter');
  await page.getByRole('button', { name: /^Main\s*10\s*MB/ }).waitFor();
  assert.match(await focused(page), /^button "Main\s*10\s*MB/, 'the keyboard went away with the size');
  assert.equal(await page.getByRole('button', { name: 'Delete 10 MB' }).isDisabled(), true, 'a size of DropCut can be hidden, not deleted');
  assert.deepEqual(problems, []);
  await page.close();
});

test('the first tour can be followed and finished with the keyboard', async () => {
  const { page } = await open('/', { intro: 'first' });
  await page.getByRole('dialog', { name: 'It’s this easy' }).waitFor();
  await tabTo(page, 'button', 'Next');
  await press(page, 'Enter');
  await page.getByRole('dialog', { name: 'Or skip the app entirely' }).waitFor();
  await tabTo(page, 'switch', 'Add DropCut to the right-click menu');
  await press(page, 'Space');
  await tabTo(page, 'button', 'Next');
  await press(page, 'Enter');
  await tabTo(page, 'button', 'Get started');
  await press(page, 'Enter');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await focused(page), 'h1 "Drop a video here."');
  assert.deepEqual(await askedFor(page, 'set_context_menu'), [{ enabled: false }]);
  await page.close();
});

for (const locale of ['en', 'pt-BR', 'es']) {
  test(`every control has a name for screen readers (${locale})`, async () => {
    const { page, problems } = await open('/', { locale });
    assert.equal(await page.evaluate(() => document.documentElement.lang), locale);
    const session = await page.context().newCDPSession(page);
    const nameless = async (where: string) => {
      const read = async () => (await session.send('Accessibility.getFullAXTree')).nodes
        .filter((node) => !node.ignored && /^(button|link|slider|switch|checkbox|radio|radiogroup|textbox|spinbutton|dialog|progressbar)$/i.test(node.role?.value ?? ''));
      let controls = await read();
      // On a busy machine the screen can be there before the browser has listed it.
      for (let i = 0; i < 20 && controls.length <= 5; i += 1) { await page.waitForTimeout(100); controls = await read(); }
      assert.ok(controls.length > 5, `${where}: only ${controls.length} controls`);
      return controls.filter((node) => !node.name?.value).map((node) => `${where}: ${node.role?.value}`);
    };

    const missing = await nameless('empty editor');
    await page.locator('main button').first().press('Enter');
    await page.getByRole('slider').first().waitFor();
    missing.push(...(await nameless('editor')));
    for (const where of ['sizes', 'history', 'settings']) {
      await page.locator(`header a[href="/${where}"]`).press('Enter');
      await page.locator('h1').waitFor();
      await page.waitForFunction((path) => document.querySelector(`header a[href="/${path}"]`)?.getAttribute('aria-current') === 'page', where);
      missing.push(...(await nameless(where)));
    }
    assert.deepEqual(missing, []);
    assert.deepEqual(problems, []);
    await page.close();
  });
}
