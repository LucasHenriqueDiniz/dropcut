// The small window of the right-click menu, in the browser engine that Windows
// gives the app. The Rust side is a stand-in that writes down what it was asked for.
//   npm run build && npm run test:browser
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { preview, type PreviewServer } from 'vite';

const MIB = 1024 * 1024;
type Item = { name: string; inputBytes: number; targetBytes: number | null; progress: { state: string; progress: number; result: unknown; error: unknown } };

let server: PreviewServer;
let browser: Browser;

before(async () => {
  server = await preview({ preview: { port: 4180, strictPort: true }, logLevel: 'error' });
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

/** Runs inside the page, before the app does. */
function standIn({ items, locale }: { items: Item[]; locale: string }) {
  const asked: string[] = [];
  const callbacks = new Map<number, (event: unknown) => void>();
  const listeners: number[] = [];
  let now = items;
  let revision = 0;
  const answers: Record<string, (args: Record<string, never>) => unknown> = {
    'plugin:event|listen': ({ event, handler }) => { if (event === 'batch') listeners.push(handler); return handler; },
    get_batch: () => ({ revision: ++revision, items: now }),
    get_settings: () => ({ locale }),
    close_batch: () => true,
    drag_batch: () => true,
    retry_batch: () => true,
    batch_picture: () => 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
  };
  Object.assign(window, {
    asked,
    __DROPCUT_MODE__: 'progress',
    batch: (list: Item[], late = 0) => { now = list; revision += 1; listeners.forEach((id) => callbacks.get(id)?.({ event: 'batch', id, payload: { revision: revision - late, items: list } })); },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
    __TAURI_INTERNALS__: {
      metadata: { currentWindow: { label: 'progress' }, currentWebview: { windowLabel: 'progress', label: 'progress' } },
      convertFileSrc: (path: string) => path,
      transformCallback: (callback: (event: unknown) => void) => { callbacks.set(callbacks.size + 1, callback); return callbacks.size; },
      invoke: async (command: string, args: Record<string, never> = {}) => { asked.push(command); return answers[command]?.(args) ?? null; },
    },
  });
  localStorage.setItem('dropcut.locale.v1', locale);
}

const item = (name: string, state: string, progress = 0, result: unknown = null, error: unknown = null): Item => ({
  name: `${name}.mp4`, inputBytes: 400 * MIB, targetBytes: state === 'queued' ? null : 20 * MIB, progress: { state, progress, result, error },
});
const done = (name: string, sizeMiB = 19.4) => item(name, 'done', 100, {
  outputPath: `C:\\v\\20mb_${name}.mp4`, outputBytes: sizeMiB * MIB, targetBytes: 20 * MIB, copied: true, untouched: false,
});
const failed = (name: string) => item(name, 'error', 0, null, { code: 'diskFull', message: '' });

async function open(items: Item[], locale = 'en') {
  const page = await browser.newPage({ viewport: { width: 480, height: 180 } });
  page.setDefaultTimeout(8000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.clock.install();
  await page.addInitScript(standIn, { items, locale });
  await page.goto(server.resolvedUrls!.local[0]);
  await page.locator('.corner nav button').first().waitFor();
  const wasAsked = (command: string) => page.evaluate((name) => (window as unknown as { asked: string[] }).asked.filter((one) => one === name).length, command);
  return { page, problems, wasAsked };
}

const tell = async (page: Page, items: Item[]) => {
  await page.evaluate((list) => (window as unknown as { batch: (items: Item[]) => void }).batch(list), items);
  await page.clock.runFor(1500);
};

test('it shows itself, tells how far it is and can be stopped', async () => {
  const { page, problems, wasAsked } = await open([item('zombie', 'encoding', 40)]);
  await page.clock.runFor(1500);
  assert.equal(await wasAsked('show_small_window'), 1);
  const bar = page.getByRole('progressbar', { name: 'zombie.mp4' });
  assert.ok(Number(await bar.getAttribute('aria-valuenow')) > 10);
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await wasAsked('cancel_batch'), 1);
  assert.equal(await page.getByRole('button', { name: 'Cancel' }).isDisabled(), true);
  // The mouse is still on the button, and that does not hold the window.
  await tell(page, [item('zombie', 'cancelled')]);
  await page.mouse.move(452, 30);
  await page.clock.runFor(2000);
  assert.equal(await wasAsked('plugin:window|close'), 1);
  assert.deepEqual(problems, []);
});

test('it says that the video is copied and leaves on its own', async () => {
  const { page, problems, wasAsked } = await open([item('zombie', 'encoding', 90)]);
  await tell(page, [done('zombie')]);
  assert.match(await page.getByRole('status').innerText(), /19\.4 MB[\s\S]*Ready and copied\.[\s\S]*Ctrl/);
  assert.equal(await wasAsked('plugin:window|close'), 0);
  await page.clock.runFor(7000);
  assert.equal(await wasAsked('close_batch'), 1);
  assert.equal(await wasAsked('plugin:window|close'), 1);
  assert.deepEqual(problems, []);
});

test('it waits while the mouse is on it, but not for a mouse that nobody moves', async () => {
  const { page, wasAsked } = await open([item('zombie', 'encoding', 90)]);
  await page.mouse.move(300, 60);
  await tell(page, [done('zombie')]);
  await page.mouse.move(310, 70);
  await page.clock.runFor(20_000);
  assert.equal(await wasAsked('plugin:window|close'), 0);
  await page.locator('.corner').dispatchEvent('pointerout', { bubbles: true, relatedTarget: null });
  await page.clock.runFor(7500);
  assert.equal(await wasAsked('plugin:window|close'), 1);

  const resting = await open([item('zombie', 'encoding', 90)]);
  await resting.page.mouse.move(300, 60);
  await tell(resting.page, [done('zombie')]);
  await resting.page.clock.runFor(7500);
  assert.equal(await resting.wasAsked('plugin:window|close'), 1);
});

test('it waits while the keyboard is on one of its buttons', async () => {
  const { page, wasAsked } = await open([item('zombie', 'encoding', 90)]);
  await tell(page, [done('zombie')]);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Show in the folder');
  await page.clock.runFor(20_000);
  assert.equal(await wasAsked('plugin:window|close'), 0);
  await page.keyboard.press('Enter');
  assert.equal(await wasAsked('open_export_folder'), 1);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.clock.runFor(7500);
  assert.equal(await wasAsked('plugin:window|close'), 1);
});

test('the finished video can be dragged out, once per drag', async () => {
  const { page, wasAsked } = await open([item('zombie', 'encoding', 90)]);
  await tell(page, [done('zombie')]);
  const handle = page.getByTitle('Drag it to the chat');
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 42, box.y + 41);
  assert.equal(await wasAsked('drag_batch'), 0, 'a shaky click is not a drag');
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.move(box.x + 90, box.y + 80);
  assert.equal(await wasAsked('drag_batch'), 1);
});

test('a problem stays open, with what happened and a way to try again', async () => {
  const { page, wasAsked } = await open([item('zombie', 'encoding', 45)]);
  await tell(page, [failed('zombie')]);
  assert.match(await page.getByRole('alert').innerText(), /disk|space/i);
  await page.clock.runFor(60_000);
  assert.equal(await wasAsked('plugin:window|close'), 0);
  await page.getByRole('button', { name: 'Try again' }).click();
  assert.equal(await wasAsked('retry_batch'), 1);
});

test('one bad video among good ones is told too, and keeps the window open', async () => {
  const { page, wasAsked } = await open([done('one'), item('two', 'encoding', 45)]);
  await tell(page, [done('one'), failed('two')]);
  assert.match(await page.getByRole('status').innerText(), /Failed: 1/);
  assert.match(await page.getByRole('alert').innerText(), /two\.mp4/);
  await page.clock.runFor(60_000);
  assert.equal(await wasAsked('plugin:window|close'), 0);
  await page.getByRole('button', { name: 'Close' }).click();
  assert.equal(await wasAsked('plugin:window|close'), 1);
});

test('a video that is still too big can be opened in the editor', async () => {
  const { page, wasAsked } = await open([item('zombie', 'encoding', 90)]);
  await tell(page, [done('zombie', 21.13)]);
  assert.match(await page.getByRole('alert').innerText(), /21\.13 MB/);
  await page.getByRole('button', { name: 'Cut it in the app' }).click();
  assert.equal(await wasAsked('open_in_editor'), 1);
});

test('news that arrive out of order do not take it back', async () => {
  const { page } = await open([item('zombie', 'encoding', 90)]);
  await tell(page, [done('zombie')]);
  await page.evaluate((list) => (window as unknown as { batch: (items: Item[], late: number) => void }).batch(list, 2), [item('zombie', 'encoding', 95)]);
  await page.clock.runFor(1500);
  assert.match(await page.getByRole('status').innerText(), /Ready and copied/);
});

const ERRORS = ['fileNotFound', 'ffmpegMissing', 'probeTimeout', 'unsupportedFile', 'noVideoStream', 'unknownDuration', 'replacesSource', 'diskFull', 'folderMissing', 'writeDenied'];
const LONG = 'um nome de vídeo bem comprido que alguém deu sem pensar';

/** What is cut, leaves the window or runs into a button. A long problem may be cut on the road, where a hint has all of it. */
function misplaced() {
  const buttons = [...document.querySelectorAll('nav button')].map((one) => one.getBoundingClientRect());
  return [...document.querySelectorAll<HTMLElement>('.corner h1, .corner p')].flatMap((one) => {
    const range = document.createRange();
    range.selectNodeContents(one);
    const text = one.innerText;
    const isCut = !one.matches('.road') && (one.scrollHeight > one.clientHeight + 2 || one.scrollWidth > one.clientWidth + 1);
    const boxes = one.matches('.road') ? [] : [...range.getClientRects()];
    return [
      ...(isCut ? [`cut: ${text}`] : []),
      ...(boxes.some((box) => box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) ? [`outside: ${text}`] : []),
      ...(boxes.some((box) => buttons.some((button) => box.right > button.left && box.left < button.right && box.bottom > button.top + 6 && box.top < button.bottom)) ? [`under a button: ${text}`] : []),
    ];
  });
}

for (const locale of ['en', 'pt-BR', 'es']) {
  test(`every word fits, in ${locale}`, async () => {
    const working = item('zombie', 'encoding', 45);
    const same = done('zombie', 19.4);
    const moments: Record<string, Item[]> = {
      reading: [item('zombie', 'encoding')],
      waiting: [item('zombie', 'queued')],
      left: [item('zombie', 'encoding', 12)],
      adjusting: [item('zombie', 'adjusting', 97)],
      position: [...Array.from({ length: 11 }, () => done('zombie')), working, ...Array.from({ length: 12 }, () => item('zombie', 'queued'))],
      ready: [done('zombie', 16.3)],
      'ready-big': [{ ...same, progress: { ...same.progress, result: { ...(same.progress.result as object), outputBytes: 488.8 * MIB, targetBytes: 500 * MIB } } }],
      'not-copied': [{ ...same, progress: { ...same.progress, result: { ...(same.progress.result as object), copied: false } } }],
      fits: [{ ...same, progress: { ...same.progress, result: { ...(same.progress.result as object), untouched: true } } }],
      many: Array.from({ length: 24 }, () => done('zombie')),
      'many-mixed': [...Array.from({ length: 12 }, () => done('zombie')), failed('zombie')],
      mixed: [done('one'), done('two'), failed(LONG)],
      over: [done('zombie', 21.13)],
      cancelled: [item('zombie', 'cancelled')],
      ...Object.fromEntries(ERRORS.map((code) => [`error-${code}`, [item('zombie', 'error', 0, null, { code, message: '' })]])),
    };
    const wrong: string[] = [];
    for (const [name, items] of Object.entries(moments)) {
      const { page } = await open([name === 'left' ? item('zombie', 'encoding', 8) : working], locale);
      await page.clock.runFor(4000);
      if (name === 'left') { await tell(page, [item('zombie', 'encoding', 8)]); await page.clock.fastForward(90_000); }
      await tell(page, items);
      await page.clock.runFor(name === 'cancelled' ? 0 : 1000);
      // The words come in with an animation, which the clock of the test does not move.
      await page.evaluate(() => document.getAnimations().forEach((one) => one.finish()));
      wrong.push(...(await page.evaluate(misplaced)).map((what) => `${name}, ${what}`));
      if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/${locale}-${name}.png` });
      await page.close();
    }
    assert.deepEqual(wrong, []);
  });
}
