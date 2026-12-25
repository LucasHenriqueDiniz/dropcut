/**
 * Tells the user when there is a newer DropCut. It only reads the public
 * release page of the project: nothing is sent, downloaded or installed.
 */
export const LATEST_RELEASE = 'https://api.github.com/repos/LucasHenriqueDiniz/dropcut/releases/latest';

const STORE_KEY = 'dropcut.updates.v2';
const ONE_DAY = 24 * 60 * 60 * 1000;
const MAX_CHANGES = 3;
const MAX_CHANGE_LENGTH = 160;

export type Update = { version: string; changes: string[] };

type Release = { version: string; notes: string };
type Memory = { askedAt: number; latest: Release | null; dismissed: string | null };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Parses "1.2.3" or "v1.2.3" into comparable numbers. Invalid parts become 0. */
function parseVersion(version: string): number[] {
  return version
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
}

/** Returns a negative number when `a` is older than `b`, 0 when equal. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Only a published, final version counts. Anything unexpected is no release. */
export function readRelease(data: unknown): Release | null {
  if (typeof data !== 'object' || data === null) return null;
  const { tag_name: tag, body, draft, prerelease } = data as Record<string, unknown>;
  if (draft !== false || prerelease !== false) return null;
  if (typeof tag !== 'string' || !/^v?\d+\.\d+\.\d+$/.test(tag)) return null;
  return { version: tag.replace(/^v/, ''), notes: typeof body === 'string' ? body.slice(0, 8000) : '' };
}

const LANGUAGE_HEADINGS: Record<string, string> = { 'pt-BR': 'português', es: 'español', en: 'english' };

/** The release notes have one list per language, each under its own heading. */
export function changesFor(notes: string, locale: string): string[] {
  const lists = new Map<string, string[]>();
  let heading = '';
  for (const line of notes.split(/\r?\n/)) {
    const title = /^#+\s*(.+?)\s*$/.exec(line);
    if (title) heading = title[1].toLowerCase();
    const item = /^\s*[-*]\s+(.+?)\s*$/.exec(line);
    if (item) lists.set(heading, [...(lists.get(heading) ?? []), item[1].replace(/[*_`]/g, '')]);
  }
  const wanted = lists.get(LANGUAGE_HEADINGS[locale] ?? '') ?? lists.get(LANGUAGE_HEADINGS.en) ?? [];
  return wanted.slice(0, MAX_CHANGES).map((change) => change.length > MAX_CHANGE_LENGTH ? `${change.slice(0, MAX_CHANGE_LENGTH - 1)}…` : change);
}

function recall(store: Store): Memory {
  const empty: Memory = { askedAt: 0, latest: null, dismissed: null };
  try {
    const saved = JSON.parse(store.getItem(STORE_KEY) ?? 'null') as Partial<Memory> | null;
    return typeof saved?.askedAt === 'number' ? { ...empty, ...saved } : empty;
  } catch {
    return empty;
  }
}

function remember(store: Store, memory: Memory) {
  try {
    store.setItem(STORE_KEY, JSON.stringify(memory));
  } catch {
    // Nowhere to write: it asks again on the next launch.
  }
}

/** Asks at most once a day. Being offline does not count as having asked. */
async function latestRelease(store: Store, request: typeof fetch, now: number): Promise<Release | null> {
  const memory = recall(store);
  const age = now - memory.askedAt;
  if (age >= 0 && age < ONE_DAY) return memory.latest;

  const response = await request(LATEST_RELEASE, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(10_000),
  });
  const latest = response.ok ? readRelease(await response.json().catch(() => null)) : null;
  remember(store, { ...recall(store), askedAt: now, latest });
  return latest;
}

export async function checkForUpdate(options: {
  currentVersion: string;
  locale: string;
  store: Store;
  request?: typeof fetch;
  now?: number;
}): Promise<Update | null> {
  const { currentVersion, locale, store, request = fetch, now = Date.now() } = options;
  const latest = await latestRelease(store, request, now).catch(() => null);
  if (!latest || compareVersions(latest.version, currentVersion) <= 0) return null;
  if (recall(store).dismissed === latest.version) return null;
  return { version: latest.version, changes: changesFor(latest.notes, locale) };
}

/** Closing the notice silences that version. The next one shows up again. */
export function dismissUpdate(store: Store, version: string) {
  remember(store, { ...recall(store), dismissed: version });
}
