import assert from 'node:assert/strict';
import { test } from 'node:test';
import { optionAfterKey, optionStartingWith } from '../src/lib/listKeys.ts';

const SIZES = ['10 MB', '20 MB', '50 MB', '500 MB'];

test('the arrows stop at both ends of the list', () => {
  assert.equal(optionAfterKey('ArrowDown', 0, 4), 1);
  assert.equal(optionAfterKey('ArrowDown', 3, 4), 3);
  assert.equal(optionAfterKey('ArrowUp', 1, 4), 0);
  assert.equal(optionAfterKey('ArrowUp', 0, 4), 0);
  assert.equal(optionAfterKey('Home', 2, 4), 0);
  assert.equal(optionAfterKey('End', 0, 4), 3);
  assert.equal(optionAfterKey('x', 0, 4), null);
});

test('typing finds an option, and more letters narrow it down', () => {
  assert.equal(optionStartingWith(SIZES, '5', 1), 2);
  assert.equal(optionStartingWith(SIZES, '50', 2), 2);
  assert.equal(optionStartingWith(SIZES, '500', 2), 3);
  assert.equal(optionStartingWith(SIZES, '7', 0), null);
  assert.equal(optionStartingWith([], '1', 0), null);
});

test('the same letter again goes on to the next match and around the list', () => {
  const languages = ['English', 'Español', 'Português'];
  assert.equal(optionStartingWith(languages, 'e', 0), 1);
  assert.equal(optionStartingWith(languages, 'e', 1), 0);
  assert.equal(optionStartingWith(languages, 'P', 0), 2);
  assert.equal(optionStartingWith(languages, 'ee', 0), 1);
  assert.equal(optionStartingWith(languages, 'eee', 1), 0);
  assert.equal(optionStartingWith(['11 MB', '100 MB'], '11', 0), 0, 'a whole match comes first');
});
