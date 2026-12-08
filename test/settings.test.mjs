/**
 * Settings tests: the page budget behind the panel's Settings tab, plus the
 * guard that refuses one page too many. Everything runs against a temp file, so
 * no user data is touched.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  DEFAULT_SETTINGS,
  PAGE_LIMIT_MAX,
  PAGE_LIMIT_MIN,
  normalizeSettings,
  SettingsStore,
} from '../lib/settings.js';

function tempFile(name = 'settings.json') {
  return path.join(mkdtempSync(path.join(tmpdir(), 'dvb-settings-')), name);
}

// defaults are sane and inside the accepted window
{
  assert.equal(DEFAULT_SETTINGS.pageWarnThreshold < DEFAULT_SETTINGS.pageMaxLimit, true);
  assert.equal(DEFAULT_SETTINGS.pageMaxLimit <= PAGE_LIMIT_MAX, true);
  assert.equal(DEFAULT_SETTINGS.pageMaxLimit >= PAGE_LIMIT_MIN, true);
}

// a missing file answers with the defaults instead of throwing
{
  const store = new SettingsStore({ file: tempFile('nope.json') });
  assert.deepEqual(store.value, { ...DEFAULT_SETTINGS });
}

// a save lands on disk and the next store reads it back
{
  const file = tempFile();
  const first = new SettingsStore({ file });
  assert.deepEqual(first.update({ pageWarnThreshold: 3, pageMaxLimit: 6 }), { pageWarnThreshold: 3, pageMaxLimit: 6 });
  const document = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(document.pageWarnThreshold, 3);
  assert.equal(document.pageMaxLimit, 6);
  assert.equal(typeof document.updatedAt, 'number');
  assert.deepEqual(new SettingsStore({ file }).value, { pageWarnThreshold: 3, pageMaxLimit: 6 });
}

// one field at a time keeps the other
{
  const file = tempFile();
  const store = new SettingsStore({ file });
  store.update({ pageWarnThreshold: 4, pageMaxLimit: 8 });
  assert.deepEqual(store.update({ pageMaxLimit: 9 }), { pageWarnThreshold: 4, pageMaxLimit: 9 });
  assert.deepEqual(store.update({ pageWarnThreshold: 2 }), { pageWarnThreshold: 2, pageMaxLimit: 9 });
}

// out-of-range numbers are clamped, not accepted as-is
{
  assert.equal(normalizeSettings({ pageMaxLimit: 999 }).pageMaxLimit, PAGE_LIMIT_MAX);
  assert.equal(normalizeSettings({ pageMaxLimit: 0 }).pageMaxLimit, PAGE_LIMIT_MIN);
  assert.equal(normalizeSettings({ pageMaxLimit: '8' }).pageMaxLimit, 8);
  assert.equal(normalizeSettings({ pageMaxLimit: 7.6 }).pageMaxLimit, 8);
  assert.equal(normalizeSettings({ pageMaxLimit: 'abc' }).pageMaxLimit, DEFAULT_SETTINGS.pageMaxLimit);
  assert.equal(normalizeSettings({}).pageWarnThreshold, DEFAULT_SETTINGS.pageWarnThreshold);
  assert.equal(normalizeSettings(null).pageMaxLimit, DEFAULT_SETTINGS.pageMaxLimit);
}

// the reminder always stays below the hard limit: it is repaired, not rejected
{
  assert.deepEqual(normalizeSettings({ pageWarnThreshold: 9, pageMaxLimit: 5 }), { pageWarnThreshold: 4, pageMaxLimit: 5 });
  assert.deepEqual(normalizeSettings({ pageWarnThreshold: 1, pageMaxLimit: 2 }), { pageWarnThreshold: 1, pageMaxLimit: 2 });
  const store = new SettingsStore({ file: tempFile() });
  assert.deepEqual(store.update({ pageWarnThreshold: 20, pageMaxLimit: 4 }), { pageWarnThreshold: 3, pageMaxLimit: 4 });
}

// a corrupt file falls back to the defaults and is moved aside, not deleted
{
  const file = tempFile();
  writeFileSync(file, '{ not json', 'utf8');
  const store = new SettingsStore({ file });
  assert.deepEqual(store.value, { ...DEFAULT_SETTINGS });
  assert.equal(readFileSync(`${file}.broken`, 'utf8'), '{ not json');
}

// a file written by a newer build with extra keys still normalizes
{
  const file = tempFile();
  writeFileSync(file, JSON.stringify({ version: 9, pageWarnThreshold: 2, pageMaxLimit: 7, extra: true }), 'utf8');
  assert.deepEqual(new SettingsStore({ file }).value, { pageWarnThreshold: 2, pageMaxLimit: 7 });
}

// an unwritable path keeps the value in memory instead of throwing
{
  const store = new SettingsStore({ file: path.join(tempFile(), 'settings.json') });
  assert.deepEqual(store.update({ pageWarnThreshold: 2, pageMaxLimit: 3 }), { pageWarnThreshold: 2, pageMaxLimit: 3 });
  assert.deepEqual(store.value, { pageWarnThreshold: 2, pageMaxLimit: 3 });
}

// a returned value is a copy: mutating it cannot rewrite the store
{
  const store = new SettingsStore({ file: tempFile() });
  const value = store.value;
  value.pageMaxLimit = 40;
  assert.equal(store.value.pageMaxLimit, DEFAULT_SETTINGS.pageMaxLimit);
}

console.log('settings.test.mjs ok');
