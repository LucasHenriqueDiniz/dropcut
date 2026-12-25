import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LATEST_RELEASE, changesFor, checkForUpdate, compareVersions, dismissUpdate, readRelease } from '../src/lib/updates.ts';

const NOTES = '## Português\n- Corta **melhor**.\n- Dois.\n- Três.\n- Quatro.\n\n## English\n* Trims better.\n\n## Español\n- Corta mejor.\n';
const release = (tag: unknown, extra: object = {}) => ({ tag_name: tag, draft: false, prerelease: false, body: NOTES, ...extra });

function setup(answer: () => Response | Promise<Response>) {
  const saved = new Map<string, string>();
  const state = { asked: [] as string[], saved };
  const store = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) };
  const request = (async (url: string) => {
    state.asked.push(url);
    return answer();
  }) as unknown as typeof fetch;
  const check = (now = 1_000_000_000_000, currentVersion = '0.2.0', locale = 'pt-BR') => checkForUpdate({ currentVersion, locale, store, request, now });
  return { state, store, check };
}
const HOUR = 60 * 60 * 1000;
const T0 = 1_000_000_000_000;

test('a newer version is announced, with what changed in the language of the app', async () => {
  const { state, check } = setup(() => Response.json(release('v0.3.0')));
  assert.deepEqual(await check(), { version: '0.3.0', changes: ['Corta melhor.', 'Dois.', 'Três.'] });
  assert.deepEqual(state.asked, [LATEST_RELEASE]);
});

test('the same version and an older one say nothing', async () => {
  for (const tag of ['v0.2.0', '0.2.0', 'v0.1.9', 'v0.1.10']) {
    assert.equal(await setup(() => Response.json(release(tag))).check(), null, tag);
  }
  assert.ok(compareVersions('0.10.0', '0.9.9') > 0);
});

test('drafts and previews say nothing', async () => {
  for (const data of [release('v9.0.0', { draft: true }), release('v9.0.0', { prerelease: true }), release('v9.0.0-beta.1')]) {
    assert.equal(await setup(() => Response.json(data)).check(), null, JSON.stringify(data).slice(0, 60));
  }
});

test('a broken answer says nothing and is not asked again the same day', async () => {
  const answers = [
    () => new Response('<html>oops</html>'),
    () => new Response('', { status: 500 }),
    () => new Response('rate limited', { status: 403 }),
    () => Response.json(null),
    () => Response.json([]),
    () => Response.json({}),
    () => Response.json(release(42)),
    () => Response.json(release('latest')),
    () => Response.json(release('v1.0.0; rm -rf')),
  ];
  for (const answer of answers) {
    const { state, check } = setup(answer);
    assert.equal(await check(), null);
    assert.equal(await check(T0 + HOUR), null);
    assert.equal(state.asked.length, 1);
  }
});

test('without a network it says nothing, and tries on the next launch', async () => {
  let online = false;
  const { state, check } = setup(() => {
    if (!online) throw new TypeError('Failed to fetch');
    return Response.json(release('v0.3.0'));
  });
  assert.equal(await check(), null);
  online = true;
  assert.equal((await check(T0 + 1000))?.version, '0.3.0');
  assert.equal(state.asked.length, 2);
});

test('it asks once a day and remembers the answer in between', async () => {
  const { state, check } = setup(() => Response.json(release('v0.3.0')));
  await check();
  assert.equal((await check(T0 + 23 * HOUR))?.version, '0.3.0');
  assert.equal(state.asked.length, 1);
  await check(T0 + 25 * HOUR);
  assert.equal(state.asked.length, 2);
  // A clock that went back must not silence it for years.
  await check(T0 - 1000 * HOUR);
  assert.equal(state.asked.length, 3);
  // After the update there is nothing left to say.
  assert.equal(await check(T0 - 999 * HOUR, '0.3.0'), null);
});

test('closing the notice silences that version only', async () => {
  let tag = 'v0.3.0';
  const { store, check } = setup(() => Response.json(release(tag)));
  await check();
  dismissUpdate(store, '0.3.0');
  assert.equal(await check(T0 + HOUR), null);
  assert.equal(await check(T0 + 25 * HOUR), null);
  tag = 'v0.4.0';
  assert.equal((await check(T0 + 50 * HOUR))?.version, '0.4.0');
});

test('damaged or missing storage does not matter', async () => {
  const { state, store, check } = setup(() => Response.json(release('v0.3.0')));
  store.setItem('dropcut.updates.v2', '{not json');
  assert.equal((await check())?.version, '0.3.0');
  assert.equal(state.asked.length, 1);
  const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  const update = await checkForUpdate({ currentVersion: '0.2.0', locale: 'en', store: broken, request: (async () => Response.json(release('v0.3.0'))) as unknown as typeof fetch });
  assert.deepEqual(update, { version: '0.3.0', changes: ['Trims better.'] });
});

test('notes in an unknown shape never break the notice', () => {
  assert.deepEqual(changesFor('', 'pt-BR'), []);
  assert.deepEqual(changesFor('just a sentence', 'pt-BR'), []);
  assert.deepEqual(changesFor(NOTES, 'fr'), ['Trims better.']);
  assert.equal(changesFor(`## English\n- ${'a'.repeat(900)}`, 'en')[0].length, 160);
  assert.equal(readRelease(release('v1.0.0', { body: null }))?.notes, '');
});

test('the app may talk to this address and to no other', () => {
  const { app } = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  const allowed = /connect-src ([^;]+)/.exec(app.security.csp)?.[1].split(' ').filter((source) => source.startsWith('https:'));
  assert.deepEqual(allowed, [LATEST_RELEASE]);
});

test('this version has release notes in the three languages', () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const notes = readFileSync(new URL(`../docs/releases/${version}.md`, import.meta.url), 'utf8');
  const lists = ['pt-BR', 'en', 'es'].map((locale) => changesFor(notes, locale));
  for (const list of lists) assert.ok(list.length > 0);
  assert.equal(new Set(lists.map((list) => list[0])).size, 3);
  assert.equal(readFileSync(new URL('../src/lib/releaseNotes.ts', import.meta.url), 'utf8').includes(`version: '${version}'`), true);
});
