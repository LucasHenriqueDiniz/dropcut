import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatPreciseSeconds } from '../src/lib/format.ts';
import { frameLength, rangeAfterKey, timeAfterKey } from '../src/lib/timelineKeys.ts';

const at = (value: number, extra: object = {}) => ({ value, min: 0, max: 20, frame: 1 / 60, ...extra });
const close = (actual: number | null, expected: number) => assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('an arrow moves one frame, and with Shift one second', () => {
  close(timeAfterKey('ArrowRight', false, at(5)), 5 + 1 / 60);
  close(timeAfterKey('ArrowUp', false, at(5)), 5 + 1 / 60);
  close(timeAfterKey('ArrowLeft', false, at(5)), 5 - 1 / 60);
  close(timeAfterKey('ArrowDown', false, at(5)), 5 - 1 / 60);
  close(timeAfterKey('ArrowRight', true, at(5)), 6);
  close(timeAfterKey('ArrowLeft', true, at(5)), 4);
});

test('Page Up and Page Down leap, Home and End go to the limits', () => {
  close(timeAfterKey('PageUp', false, at(5)), 15);
  close(timeAfterKey('PageDown', false, at(15)), 5);
  assert.equal(timeAfterKey('Home', false, at(5, { min: 2 })), 2);
  assert.equal(timeAfterKey('End', false, at(5, { max: 9 })), 9);
});

test('a handle never passes its limits', () => {
  assert.equal(timeAfterKey('ArrowLeft', false, at(0)), 0);
  assert.equal(timeAfterKey('ArrowRight', true, at(8.7, { max: 9 })), 9);
  assert.equal(timeAfterKey('PageDown', false, at(5, { min: 2 })), 2);
});

test('a long run of arrows ends on a whole frame', () => {
  let value = 0;
  for (let i = 0; i < 1000; i += 1) value = timeAfterKey('ArrowRight', false, at(value))!;
  close(value, 1000 / 60);
});

test('an arrow always moves, also from a time between two frames', () => {
  for (const value of [10.013, 10.004, 9.999]) {
    assert.ok(timeAfterKey('ArrowRight', false, at(value))! > value);
    assert.ok(timeAfterKey('ArrowLeft', false, at(value))! < value);
  }
});

test('other keys are left alone', () => {
  for (const key of ['Tab', 'Enter', 'a', 'Escape', 'F5']) assert.equal(timeAfterKey(key, false, at(5)), null);
});

test('a video without a usable frame rate counts as 30 frames per second', () => {
  for (const fps of [0, Number.NaN, Number.POSITIVE_INFINITY, 0.2]) assert.equal(frameLength(fps), 1 / 30);
  assert.equal(frameLength(60), 1 / 60);
});

test('the time of a handle shows hundredths, and rounds without inventing a second 60', () => {
  assert.equal(formatPreciseSeconds(0), '0:00.00');
  assert.equal(formatPreciseSeconds(12.4), '0:12.40');
  assert.equal(formatPreciseSeconds(59.999), '1:00.00');
  assert.equal(formatPreciseSeconds(725.05), '12:05.05');
});

test('I and O put the ends of the piece at the needle', () => {
  const mark = (key: string, time: number, start = 5, end = 10) => rangeAfterKey(key, { time, start, end, duration: 20, minGap: 0.5 });
  assert.deepEqual(mark('i', 7), { start: 7, end: 10 });
  assert.deepEqual(mark('O', 7), { start: 5, end: 7 });
  // Past the other end, or too close to it, the piece goes on to the edge of the video.
  assert.deepEqual(mark('i', 12), { start: 12, end: 20 });
  assert.deepEqual(mark('i', 9.8), { start: 9.8, end: 20 });
  assert.deepEqual(mark('o', 3), { start: 0, end: 3 });
  // Never shorter than what can be exported.
  assert.deepEqual(mark('i', 20), { start: 19.5, end: 20 });
  assert.deepEqual(mark('o', 0), { start: 0, end: 0.5 });
  assert.equal(mark('p', 7), null);
  assert.deepEqual(rangeAfterKey('i', { time: 0.1, start: 0, end: 0.3, duration: 0.3, minGap: 0.3 }), { start: 0, end: 0.3 });
});
