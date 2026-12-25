// Uses the built screens with nothing but a keyboard, in the browser engine
// that Windows gives the app. The Rust side is a stand-in that writes down what
// it was asked for.
//   npm run build && npm run test:keyboard
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { preview, type PreviewServer } from 'vite';

const CLIP = `data:video/webm;base64,${readFileSync(new URL('./clip.webm', import.meta.url)).toString('base64')}`;
const FRAME = 1 / 60;

type Asked = { command: string; args: Record<string, unknown> };
type Options = { locale?: string; intro?: 'done' | 'first'; sizeBytes?: number; playsEverywhere?: boolean };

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
function standIn({ clip, locale, intro, sizeBytes, playsEverywhere }: { clip: string } & Required<Options>) {
  const asked: Asked[] = [];
  const callbacks = new Map<number, (event: unknown) => void>();
  const listeners = new Map<string, number[]>();
  let settings: Record<string, unknown> = {
    default_output: 'same_folder', default_format: 'original', keep_audio_default: true, default_preset_id: 'discord-free-20',
    auto_open_output_folder: false, output_filename_template: '{target}mb_{name}', timeline_thumbnail_count: 12, locale, check_updates: false,
  };
  const answers: Record<string, (args: Record<string, never>) => unknown> = {
    'plugin:app|version': () => '0.2.2',
    'plugin:event|listen': ({ event, handler }) => {
      listeners.set(event, [...(listeners.get(event) ?? []), handler]);
      return handler;
    },
    'plugin:dialog|open': () => 'C:\\Videos\\clip.mp4',
    'plugin:dialog|save': () => 'C:\\Videos\\out.mp4',
    get_settings: () => settings,
    save_settings: (args) => { settings = args.settings; },
    load_presets: () => [
      ['discord-free', '10 MB', 10], ['discord-free-20', '20 MB', 20], ['discord-nitro', '50 MB', 50], ['discord-nitro-max', '500 MB', 500],
    ].map(([id, label, targetMiB]) => ({ id, label, targetMiB, visible: true, description: '' })),
    load_history: () => [],
    check_health: () => ({ ffmpeg: { found: true }, ffprobe: { found: true } }),
    is_background_launch: () => false,
    is_context_menu_installed: () => true,
    set_context_menu: ({ enabled }) => enabled,
    generate_video_thumbnails: () => [],
    suggest_output_path: () => 'C:\\Videos\\20mb_clip.mp4',
    probe_video: ({ inputPath }) => ({
      path: inputPath, file_name: 'clip.mp4', duration_seconds: 20, width: 1920, height: 1080, fps: 60, size_bytes: sizeBytes,
      has_audio: true, video_codec: 'h264', audio_codec: 'aac', video_index: 0, audio_index: 1, is_hdr: false, plays_everywhere: playsEverywhere,
    }),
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
        return answers[command]?.(args) ?? null;
      },
    },
  });
  localStorage.setItem('dropcut.locale.v1', locale);
  if (intro === 'done') localStorage.setItem('dropcut.onboarding.v1', 'done');
}

async function open(path = '/', { locale = 'en', intro = 'done', sizeBytes = 400 * 1024 * 1024, playsEverywhere = false }: Options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.setDefaultTimeout(8000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.addInitScript(standIn, { clip: CLIP, locale, intro, sizeBytes, playsEverywhere });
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

test('opens, trims, picks a size and exports without a mouse', async () => {
  const { page, problems } = await open();
  await openClip(page);

  await tabTo(page, 'combobox', 'Target size');
  await press(page, 'ArrowDown');
  await page.getByRole('option', { name: '20 MB', selected: true }).waitFor();
  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  assert.equal(await page.getByRole('listbox').count(), 0);
  assert.match(await page.getByRole('combobox', { name: 'Target size' }).innerText(), /50 MB/);
  const { nodes } = await (await page.context().newCDPSession(page)).send('Accessibility.getFullAXTree');
  assert.match(String(nodes.find((node) => node.name?.value === 'Target size')?.value?.value), /50 MB/, 'a screen reader does not get the size');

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
  assert.ok(needle!.x + needle!.width <= track!.x + track!.width + 0.5, 'the needle is out of sight at the end');
  await press(page, 'Home');
  await press(page, 'ArrowRight');
  near(await valueOf(page, 'Position in the video'), FRAME);
  await page.waitForFunction((time) => Math.abs(document.querySelector('video')!.currentTime - time) < 0.002, FRAME);

  await tabTo(page, 'button', /^Export\s*50 MB$/);
  await press(page, 'Enter');
  await page.getByRole('dialog').waitFor();
  const [{ request }] = (await askedFor(page, 'start_encode')) as [{ request: Record<string, number> }];
  assert.equal(request.target, 50);
  near(request.startSeconds, 4 + 3 * FRAME, 1e-6);
  near(request.endSeconds, 10 - FRAME, 1e-6);
  assert.deepEqual(problems, []);
  await page.close();
});

test('the focus stays in the export dialog and goes back to the button', async () => {
  const { page } = await open();
  await openClip(page);
  await tabTo(page, 'button', /^Export\s*20 MB$/);
  await press(page, 'Enter');
  await page.getByRole('dialog').waitFor();

  await press(page, 'Tab', 3);
  assert.equal(await focused(page), 'button "Cancel export"');
  await press(page, 'Escape');
  assert.equal(await page.getByRole('dialog').count(), 1, 'Escape must not hide an export that is still running');
  await press(page, 'Enter');
  assert.equal((await askedFor(page, 'cancel_export')).length, 1);

  await progress(page, 'done', { progress: 100, result: { outputPath: 'C:\\Videos\\out.mp4', outputBytes: 19 * 1024 * 1024, targetBytes: 20 * 1024 * 1024 } });
  await page.getByRole('dialog', { name: 'Export complete' }).waitFor();
  const visited = new Set<string>();
  for (let i = 0; i < 5; i += 1) {
    await press(page, 'Tab');
    visited.add(await focused(page));
  }
  assert.deepEqual([...visited], ['button "Close progress"', 'button "Open export folder"']);
  await press(page, 'Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.match(await focused(page), /^button "Export/);
  await page.close();
});

test('a video that goes on playing behind the export dialog does not pull the focus', async () => {
  const { page } = await open();
  await openClip(page);
  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Space');
  await tabTo(page, 'button', /^Export\s*20 MB$/);
  await press(page, 'Enter');
  await page.getByRole('dialog').waitFor();
  await progress(page, 'done', { progress: 100, result: { outputPath: 'C:\\Videos\\out.mp4', outputBytes: 19 * 1024 * 1024, targetBytes: 20 * 1024 * 1024 } });

  await tabTo(page, 'button', 'Open export folder');
  const before = await pictureAt(page);
  await page.waitForFunction((time) => document.querySelector('video')!.currentTime > time + 1, before);
  assert.equal(await focused(page), 'button "Open export folder"');
  await page.close();
});

test('a question before the export can be answered or left with the keyboard', async () => {
  const { page } = await open('/', { sizeBytes: 5 * 1024 * 1024 });
  await openClip(page);
  await tabTo(page, 'button', /^Export\s*20 MB$/);
  await press(page, 'Enter');
  await page.getByRole('dialog', { name: 'This video is already small enough' }).waitFor();
  await press(page, 'Shift+Tab');
  assert.equal(await focused(page), 'button "Export anyway"');
  await press(page, 'Tab');
  assert.equal(await focused(page), 'button "Cancel"');
  await press(page, 'Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.match(await focused(page), /^button "Export/);
  assert.equal((await askedFor(page, 'start_encode')).length, 0);
  await page.close();
});

test('a whole video that already fits goes out without a question', async () => {
  const { page, problems } = await open('/', { sizeBytes: 5 * 1024 * 1024, playsEverywhere: true });
  await openClip(page);
  await tabTo(page, 'button', /^Export\s*20 MB$/);
  await press(page, 'Enter');
  await page.waitForFunction(() => (window as unknown as { asked: Asked[] }).asked.some((item) => item.command === 'start_encode'));
  const megabytes = 1024 * 1024;
  await progress(page, 'done', { progress: 100, result: { outputPath: 'C:\\Videos\\out.mp4', outputBytes: 5 * megabytes, targetBytes: 20 * megabytes, untouched: true } });
  await page.getByText('The video was already under 20.00 MB. It came out the same, with no loss.').waitFor();
  await press(page, 'Escape');

  // A cut is another file, and it has to be encoded.
  await tabTo(page, 'slider', 'Start of the clip');
  await press(page, 'Shift+ArrowRight');
  await tabTo(page, 'button', /^Export\s*20 MB$/);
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

test('the mouse still drags, and the arrows go on from there', async () => {
  const { page } = await open();
  await page.getByRole('button', { name: 'Choose video' }).click();
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2);
  const track = (await page.getByRole('group', { name: 'Video timeline' }).boundingBox())!;
  const x = (seconds: number) => track.x + (seconds / 20) * track.width;
  const y = track.y + track.height * 0.7;

  // A few pixels off: nobody hits a line of three pixels.
  await page.mouse.move(x(0) + 6, y);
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

test('a list closes without choosing, finds what is typed, and still takes a click', async () => {
  const { page } = await open('/settings');
  const list = await tabTo(page, 'combobox', 'Default preset');
  await press(page, 'Enter');
  assert.equal(await list.getAttribute('aria-expanded'), 'true');
  await press(page, 'End');
  await press(page, 'Escape');
  assert.equal(await list.getAttribute('aria-expanded'), 'false');
  assert.match(await list.innerText(), /^20 MB/);

  await press(page, 'ArrowDown');
  await page.keyboard.type('50');
  await press(page, 'Tab');
  assert.equal(await list.getAttribute('aria-expanded'), 'false');
  assert.match(await list.innerText(), /^20 MB/);

  await tabTo(page, 'combobox', 'Default preset');
  await press(page, 'ArrowDown');
  await page.keyboard.type('50');
  await press(page, 'Enter');
  assert.match(await list.innerText(), /^50 MB/);

  await list.click();
  await page.getByRole('option', { name: '10 MB' }).click();
  assert.match(await list.innerText(), /^10 MB/);
  assert.equal(await page.getByRole('listbox').count(), 0);
  await page.close();
});

test('a switch says whether it is on', async () => {
  const { page } = await open('/settings');
  await tabTo(page, 'switch', 'Keep audio by default');
  await page.getByRole('switch', { name: 'Keep audio by default', checked: true }).waitFor();
  await press(page, 'Space');
  await page.getByRole('switch', { name: 'Keep audio by default', checked: false }).waitFor();
  await tabTo(page, 'button', 'Save');
  await press(page, 'Enter');
  await page.getByRole('status').filter({ hasText: 'Settings saved.' }).waitFor();
  const saves = (await askedFor(page, 'save_settings')) as { settings: { keep_audio_default: boolean } }[];
  assert.equal(saves.at(-1)?.settings.keep_audio_default, false);
  await page.close();
});

test('the first tour can be followed and finished with the keyboard', async () => {
  const { page } = await open('/', { intro: 'first' });
  await page.getByRole('dialog', { name: 'It’s this easy' }).waitFor();
  await press(page, 'Tab', 2);
  assert.equal(await focused(page), 'button "Next"');
  await press(page, 'Enter');
  await page.getByRole('dialog', { name: 'Or skip the app entirely' }).waitFor();
  await tabTo(page, 'switch', 'Add DropCut to the right-click menu');
  await press(page, 'Space');
  await tabTo(page, 'button', 'Next');
  await press(page, 'Enter');
  await tabTo(page, 'button', 'Get started');
  await press(page, 'Enter');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await askedFor(page, 'set_context_menu'), [{ enabled: false }]);
  await page.close();
});

for (const locale of ['en', 'pt-BR', 'es']) {
  test(`every control has a name for screen readers (${locale})`, async () => {
    const { page, problems } = await open('/', { locale });
    assert.equal(await page.evaluate(() => document.documentElement.lang), locale);
    const session = await page.context().newCDPSession(page);
    const nameless = async (where: string) => {
      const { nodes } = await session.send('Accessibility.getFullAXTree');
      const controls = nodes.filter((node) => !node.ignored && /^(button|link|slider|switch|checkbox|radio|ComboBox.*|combobox|textbox|spinbutton|dialog)$/i.test(node.role?.value ?? ''));
      assert.ok(controls.length > 5, `${where}: only ${controls.length} controls`);
      return controls.filter((node) => !node.name?.value).map((node) => `${where}: ${node.role?.value}`);
    };

    const missing = await nameless('empty editor');
    await page.locator('main button').first().press('Enter');
    await page.getByRole('slider').first().waitFor();
    missing.push(...(await nameless('editor')));
    for (const [index, where] of ['presets', 'settings', 'history'].entries()) {
      const link = page.locator('header a').nth(index + 1);
      await link.press('Enter');
      await page.locator('h1').waitFor();
      await page.waitForFunction((n) => document.querySelectorAll('header a')[n].getAttribute('aria-current') === 'page', index + 1);
      // The sections of the settings, and a preset that is being edited.
      const sections = where === 'history' ? 1 : 3;
      for (let i = 0; i < sections; i += 1) {
        if (where !== 'history') await page.locator('aside button').nth(i).press('Enter');
        missing.push(...(await nameless(`${where} ${i + 1}`)));
      }
    }
    assert.deepEqual(missing, []);
    assert.deepEqual(problems, []);
    await page.close();
  });
}
