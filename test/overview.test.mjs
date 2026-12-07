import assert from 'node:assert/strict';

import { BrowserManager } from '../lib/browser.js';

// ---------------------------------------------------------------------------
// The aggregate read behind the sidebar foot list.
//
// It has to work before Chrome is ever launched (the entry is on screen from the
// first paint), it must not include a scope that holds no pages, and its payload
// must stay small: the client polls it, so the console, the browsing history and
// the operation log of each scope stay out of it.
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
manager.dispose();

console.log('overview.test.mjs ok');
