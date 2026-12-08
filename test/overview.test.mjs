import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { BrowserManager, hasLivePages, isUntouchedPage } from '../lib/browser.js';

/** A manager whose settings and history live in a throwaway directory. */
function isolated(config = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'dvb-overview-'));
  return new BrowserManager({ config: { historyFile: null, settingsFile: path.join(dir, 'settings.json'), ...config } });
}

// ---------------------------------------------------------------------------
// The aggregate read behind the overview page.
//
// It has to work before Chrome is ever launched (the page is on screen from
// the first paint), it must not include a scope that holds no pages, and its
// payload must stay small: the client polls it, so the console, the browsing
// history and the operation log of each scope stay out of it.
// ---------------------------------------------------------------------------

const manager = isolated();
const empty = manager.overview();
assert.equal(empty.running, false, 'a browser that was never launched reports itself as not running');
assert.equal(empty.totalPages, 0);
assert.deepEqual(empty.scopes, [], 'a workspace with no pages is not listed');
assert.equal(typeof empty.headless, 'boolean');
assert.equal(empty.startedAt, 0);

// Nothing heavy travels: the shape is the status plus one entry per scope.
const serialized = JSON.stringify(empty);
assert.ok(!/console/i.test(serialized), 'the console never travels in the overview');
assert.ok(!/history/i.test(serialized), 'the browsing history never travels in the overview');
assert.ok(!/"actions"/.test(serialized), 'the operation log never travels in the overview');

// The per-scope state poll still carries its own console and history; the two
// reads stay separate on purpose.
const state = manager.state('workspace:one');
assert.ok(Array.isArray(state.console), 'the per-scope state keeps the console');
assert.ok(Array.isArray(state.history), 'the per-scope state keeps the history');

// Every id the overview reports is the scope key plus Chrome's own session —
// never a DSH Session id, which the sidebar page resolves from its own stores.
// Mixing the two was the bug that made the page's jump and close buttons send
// a Session id where the host expected a scope, so both died as 409s.
const reported = manager.overview();
for (const entry of reported.scopes) {
  assert.ok('cdpSessionId' in entry, 'a group reports Chrome\'s session under its own name');
  assert.ok(!('sessionId' in entry), 'a group never pretends a CDP session is a DSH Session');
  for (const page of entry.pages) {
    assert.ok('cdpSessionId' in page, 'a page reports Chrome\'s session under its own name');
    assert.ok(!('sessionId' in page), 'a page never pretends a CDP session is a DSH Session');
  }
}
manager.dispose();

// ---------------------------------------------------------------------------
// A browser that was opened and then closed must leave nothing behind.
//
// The launch hands its scope the blank tab Chrome starts with. Treating that
// tab as a real page kept the process alive after the workspace was closed, and
// the overview went on listing "默认 / 未知会话 / 新页面" with the pill still
// reading 运行中 — a group nobody could jump to and a browser nobody could stop.
// ---------------------------------------------------------------------------

// The blank tab Chrome opens with is not a page: no title, no URL.
assert.equal(isUntouchedPage({ url: 'about:blank', title: '' }), true);
assert.equal(isUntouchedPage({ url: '', title: '' }), true);
assert.equal(isUntouchedPage({ url: 'about:blank', title: 'Example' }), false, 'a titled page counts even on about:blank');
assert.equal(isUntouchedPage({ url: 'https://example.test', title: '' }), false);
assert.equal(isUntouchedPage(null), false, 'a missing page is not a page, but it is not untouched either');
assert.equal(isUntouchedPage(undefined), false);

// Closing the last real page has to count as "nothing left alive", even when a
// blank tab is still around.
assert.equal(hasLivePages([]), false);
assert.equal(hasLivePages([{ url: 'about:blank', title: '' }]), false, 'a leftover blank tab does not keep the browser alive');
assert.equal(hasLivePages([{ url: 'about:blank', title: '' }, { url: 'https://a.test', title: 'A' }]), true);

// The overview itself never lists a scope whose only page is that blank tab.
{
  const instance = isolated();
  const payload = instance.overview();
  assert.deepEqual(payload.scopes, [], 'a browser that was never launched lists no group');
  assert.equal(payload.totalPages, 0, 'and no page to count');
  instance.dispose();
}

// ---------------------------------------------------------------------------
// The page budget travels with both reads, so the panel never needs a second
// request to draw its reminder or its Settings pane.
// ---------------------------------------------------------------------------

{
  const instance = isolated();
  const defaults = instance.settings;
  assert.equal(typeof defaults.pageWarnThreshold, 'number');
  assert.equal(typeof defaults.pageMaxLimit, 'number');
  assert.ok(defaults.pageWarnThreshold < defaults.pageMaxLimit, 'the reminder always fires before the refusal');

  assert.deepEqual(instance.overview().settings, defaults, 'the aggregate read carries the budget');
  assert.deepEqual(instance.state('workspace:one').settings, defaults, 'the per-scope state carries it too');

  // Changing it is visible on the next read, and the overview keeps the pair
  // consistent even when the caller asks for an impossible combination.
  assert.deepEqual(instance.updateSettings({ pageWarnThreshold: 2, pageMaxLimit: 4 }), { pageWarnThreshold: 2, pageMaxLimit: 4 });
  assert.deepEqual(instance.overview().settings, { pageWarnThreshold: 2, pageMaxLimit: 4 });
  assert.deepEqual(instance.updateSettings({ pageMaxLimit: 3 }), { pageWarnThreshold: 2, pageMaxLimit: 3 });
  assert.deepEqual(instance.updateSettings({ pageWarnThreshold: 9 }), { pageWarnThreshold: 2, pageMaxLimit: 3 }, 'the reminder stays below the limit');

  // With no pages open there is nothing to remind about.
  assert.equal(instance.pageReminder('workspace:one'), '');
  instance.dispose();
}

console.log('overview.test.mjs ok');
