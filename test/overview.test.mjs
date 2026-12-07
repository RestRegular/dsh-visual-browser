import assert from 'node:assert/strict';

import { BrowserManager } from '../lib/browser.js';

// ---------------------------------------------------------------------------
// The aggregate read behind the overview page.
//
// It has to work before Chrome is ever launched (the page is on screen from
// the first paint), it must not include a scope that holds no pages, and its
// payload must stay small: the client polls it, so the console, the browsing
// history and the operation log of each scope stay out of it.
// ---------------------------------------------------------------------------

const manager = new BrowserManager({ config: { historyFile: null } });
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

console.log('overview.test.mjs ok');
