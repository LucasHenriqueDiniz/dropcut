import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { formatBytes, formatExactBytes, formatLength, shortName } from '../src/lib/format.ts';
import { DEFAULT_PRESETS, discordLimit, mainPreset, presetNote, type ClipPreset } from '../src/lib/presets.ts';
import { verdictLevel } from '../src/lib/verdict.ts';
import type { TranslateFn } from '../src/lib/i18n';

const MIB = 1024 * 1024;
const phone = { width: 1920, height: 1080, fps: 60 };

test('sizes are written the way each language writes numbers', () => {
  assert.equal(formatBytes(20 * MIB, 'en'), '20 MB');
  assert.equal(formatBytes(19.44 * MIB, 'pt-BR'), '19,4 MB');
  assert.equal(formatBytes(409.4 * MIB, 'es'), '409 MB');
  assert.equal(formatBytes(1.5 * 1024 * MIB, 'pt-BR'), '1,5 GB');
  assert.equal(formatExactBytes(20.13 * MIB, 'en'), '20.13 MB');
  assert.equal(formatBytes(Number.NaN, 'en'), '-');
});

test('lengths are written the way people say them', () => {
  assert.deepEqual([0.4, 45, 59.7, 80, 120, 1840, 7500].map(formatLength), ['0 s', '45 s', '1 min', '1 min 20 s', '2 min', '31 min', '2 h 5 min']);
  assert.equal(shortName('C:\\Videos\\my.day.mp4'), 'my.day');
});

test('the words about the quality follow what is lost', () => {
  const level = (height: number, fps: number, videoKbps: number, source = phone) => verdictLevel({ height, fps, videoKbps }, source);
  assert.equal(level(1080, 60, 9000), 0);
  assert.equal(level(1080, 60, 2500), 1, 'full size, but too few bits for it');
  assert.equal(level(720, 60, 3000), 1);
  assert.equal(level(432, 30, 1000), 2);
  assert.equal(level(240, 30, 200), 3);
  assert.equal(level(480, 30, 1500, { width: 640, height: 480, fps: 30 }), 0, 'a small video that keeps its size loses nothing');
  assert.equal(level(1080, 60, 9000, { width: 1080, height: 1920, fps: 60 }), 0, 'recorded standing up');
});

test('the menu shows a size that exists, and the notes say who takes the file', () => {
  const hidden = DEFAULT_PRESETS.map((preset) => ({ ...preset, visible: preset.id !== 'discord-free-20' }));
  assert.equal(mainPreset(DEFAULT_PRESETS, 'discord-nitro')?.label, '50 MB');
  assert.equal(mainPreset(hidden, 'discord-free-20')?.label, '10 MB');
  assert.equal(mainPreset([], 'x'), undefined);
  assert.deepEqual([10, 20, 21, 50, 100, 1024, 1500].map(discordLimit), ['any', 'any', 'basic', 'basic', 'nitro', 'nitro', 'nobody']);

  const t = ((key: string) => key) as TranslateFn;
  const own = (targetMiB: number, description: string): ClipPreset => ({ id: 'custom-1', label: 'x', targetMiB, visible: true, description });
  assert.equal(presetNote(DEFAULT_PRESETS[1], t), 'sizes.free');
  assert.equal(presetNote(own(100, 'Preset personalizado'), t), 'sizes.whoNitro');
  assert.equal(presetNote(own(100, 'For the group'), t), 'For the group');
});

test('every word that is translated is used somewhere', async () => {
  const { en } = await import('../src/lib/i18n/en.ts');
  const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file) && !file.includes('i18n/'));
  const code = files.map((file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')).join('\n');
  // Put together from the code of the error, and from the kind of question.
  const isBuilt = (key: string) => /^(errors|alreadyFits|wontFit|audioDropped|noWindow)\./.test(key);
  const keys = Object.entries(en).flatMap(([group, words]) => Object.keys(words).map((word) => `${group}.${word}`));
  assert.deepEqual(keys.filter((key) => !isBuilt(key) && !code.includes(key)), []);
});
