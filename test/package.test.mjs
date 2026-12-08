import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const readJson = async (name) => JSON.parse(await readFile(join(root, name), 'utf8'));

const rawPackage = await readFile(join(root, 'package.json'));
assert.notEqual(rawPackage[0], 0xef, 'package.json must not start with a UTF-8 BOM: JSON.parse rejects it and the host rolls the install back');
assert.equal(rawPackage[0], 0x7b, 'package.json starts with its opening brace');

const pkg = await readJson('package.json');
assert.equal(pkg.name, '@restregular/dsh-visual-browser');
assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
assert.equal(pkg.type, 'module');
assert.ok(pkg.description.length > 80, 'description explains the capability');
assert.equal(pkg.icon, './icon.svg');
assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
assert.equal(pkg.dsh.client.platform, 'web');
assert.ok(Array.isArray(pkg.dsh.client.inject) && pkg.dsh.client.inject.length > 0);
assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar-right'), 'the right Sidebar must load first');
assert.deepEqual(pkg.exports['./client'], './client.js');
assert.ok(pkg.files.includes('client.js'));
assert.ok(pkg.files.includes('index.js'));
assert.ok(pkg.files.includes('lib/'));
assert.ok(pkg.files.includes('cordis.patch.yml'));
assert.ok(pkg.files.includes('icon.svg'));
assert.ok(pkg.files.includes('locale/*.json'));

const patch = await readFile(join(root, 'cordis.patch.yml'), 'utf8');
assert.ok(patch.includes(`name: '${pkg.name}'`), 'patch row name must equal the package name');
assert.ok(patch.includes('- insert:'));
assert.ok(patch.includes('id: dsh-visual-browser'));

for (const locale of ['en', 'zh']) {
  const dict = await readJson(`locale/${locale}.json`);
  assert.ok(dict.meta && dict.meta.title, `${locale} meta title`);
  assert.ok(dict.meta.description && dict.meta.description.length > 40, `${locale} meta description`);
}
assert.notEqual((await readJson('locale/en.json')).meta.title, (await readJson('locale/zh.json')).meta.title);

const icon = await readFile(join(root, 'icon.svg'), 'utf8');
assert.ok(icon.startsWith('<svg'), 'icon is an SVG');
assert.ok(icon.includes('viewBox="0 0 256 256"'));
assert.ok(icon.includes('</svg>'));

// The Host half must be importable and expose the Loader surface.
const host = await import(pathToFileURL(join(root, 'index.js')).href);
assert.equal(host.name, 'dsh-visual-browser');
assert.equal(typeof host.apply, 'function');

// The client bundle is not a module: it registers through the module loader.
const client = await readFile(join(root, 'client.js'), 'utf8');
assert.ok(client.includes('__ModuleLoader__.load'), 'client registers with the module loader');
assert.ok(client.includes(`id: MODULE_ID`));
assert.ok(client.includes(`'sidebar.right.pane.tab'`), 'right-sidebar tab body');
assert.ok(client.includes(`'sidebar.right.pane.tab.title'`), 'right-sidebar tab title');
assert.ok(client.includes(`'sidebar.right.tab.guide.entry'`), 'guide card seat');
assert.ok(client.includes('@deepseek-ai/dsh-client-ui-sidebar-browser'), 'extends the built-in browser guide card');
assert.ok(client.includes(`'sidebar.panellist'`), 'the left sidebar carries one panel row');
assert.ok(/\bregister\(\s*'main',/.test(client), 'the panel row selects a main page');
assert.ok(client.includes('key: MODULE_ID'), 'the panel row and the page share the package id as their key');
assert.ok(!client.includes(`'sidebar.footer.action'`), 'nothing is registered in the sidebar foot any more');
assert.ok(client.includes(`ctx.inject(['sidebarRightTabs']`), 'the tab registry is waited for, not sampled');
assert.ok(!client.includes('data-ds-dark-theme'), 'theme switching comes from --dsw-alias-* tokens alone');
assert.ok(client.includes('createImageBitmap'), 'frames decode off the main thread');
assert.ok(client.includes('/stream?r='), 'the panel reads the binary frame stream');
assert.ok(!client.includes('previewSeq'), 'no frame replay is left in the panel');
assert.ok(client.includes("'dvb-log-body'"), 'the page console is a scroll container');
assert.ok(client.includes("role: 'separator'"), 'the console height has a drag handle');
assert.ok(client.includes('LOG_HEIGHT_KEY') && client.includes('localStorage'), 'the chosen split is remembered');
assert.ok(client.includes("'dvb-console-row'") && client.includes("'dvb-console-input-row'"), 'the console lists output and runs scripts');
assert.ok(!client.includes("className: 'dvb-hint'"), 'the bottom hint row is gone');
assert.ok(client.includes('cursor:none'), 'the native pointer hides over the picture');
assert.ok(client.includes("className: 'dvb-cursor'"), 'the panel draws its own pointer');
assert.ok(client.includes('--dvb-scale'), 'the drawn pointer and action graphics scale with the picture');
assert.ok(client.includes("className: 'dvb-cursor-hand'"), 'a drag swaps the pointer for a grabbing hand');
assert.ok(client.includes("className: 'dvb-scroll'"), 'scroll operations get their own arrows');
assert.ok(client.includes("className: 'dvb-lock'") && client.includes('data-on'), 'the Agent lock veil covers the picture');
assert.ok(client.includes("className: 'dvb-key'"), 'key presses and selects show a keycap');
assert.ok(client.includes('/events?r='), 'Agent operation cues arrive on their own stream');
assert.ok(client.includes('/ack') && client.includes('ackActivity'), 'the pointer animation tells the host when to click');
assert.ok(client.includes('console.clearTitle'), 'the page console can be cleared');
assert.ok(client.includes('/console'), 'clearing and evaluating go through the host console API');
assert.ok(client.includes("className: 'dvb-tab'") && client.includes('data-dragging'), 'tabs can be dragged');
assert.ok(client.includes('The click target is the whole rounded chip'), 'the whole tab chip is the selection hit area');
assert.ok(client.includes('suppressClickRef.current') && client.includes("action: 'select', id: page.id"), 'a settled drag suppresses the chip click');
assert.ok(client.includes('onContextMenu') && client.includes('tab.reference'), 'tabs have a right-click menu with reference');
assert.ok(client.includes("'tab.copyLink'") && client.includes("'tab.openExternal'"), 'the tab menu copies the link and opens the default browser');
assert.ok(client.includes("action: 'copy-link'") && client.includes("action: 'open-external'"), 'both new rows reach a handler');
assert.ok(client.includes('navigator.clipboard') && client.includes("execCommand('copy')"), 'the link copies with a fallback for the Electron shell');
// The toolbar mirrors the built-in Browser's external-open button instead of
// carrying a second new-page button, and Follow is icon-only there.
assert.ok(client.includes("t('action.external')"), 'the toolbar hands the active page to the system browser');
assert.ok(!/key: 'tools'[\s\S]{0,1400}?onClick: openNewPage/.test(client), 'the toolbar dropped its own new-page button');
assert.ok(!/icon\('follow', 15\),\s*t\('follow\.label'\)/.test(client), 'the Follow switch renders its icon without a text label');
assert.match(await readFile(join(root, 'lib/routes.js'), 'utf8'), /openInDefaultBrowser/, 'the host hands the URL to the OS default browser');
assert.ok(!client.includes('window.open('), 'opening the user browser never reuses the DSH window');
assert.ok(client.includes('insertComposerText'), 'a tab can be referenced into the chat composer');
assert.ok(client.includes("LOG_OPEN_KEY = 'dsh.visual-browser.log-open.v1'"), 'the console fold is remembered per browser');
assert.ok(client.includes('useState(readStoredLogOpen)'), 'the console starts folded until the user opens it');
assert.ok(client.includes('storeLogOpen(next)'), 'folding the console writes the choice');
assert.ok(client.includes("var CHIP_SOURCE = 'browser-page'"), 'tab references share one chip source name');
assert.ok(client.includes("'[' + CHIP_SOURCE + '>' + id + ']'"), 'the model reads [browser-page>id]');
assert.ok(client.includes('conversation.input.shell'), 'the chip is inserted by the same input machine as file references');
assert.ok(client.includes('shell.addFiles('), 'the conversation shell inserts the chip as one atomic node');
assert.ok(client.includes("id: CHIP_SOURCE") && client.includes('serialize: function (ref)'), 'the chip has an owner codec so a send can serialize it');
assert.ok(client.includes('conversation.user.text.node') && client.includes('PAGE_REFERENCE_RULE'), 'sent text parses page references into bubbles');
assert.ok(client.includes('data-composer-chip="browser-page"'), 'the composer chip is styled as the browser bubble');
assert.ok(client.includes('--dvb-page-chip-icon'), 'the bubble draws a browser line icon');
// The left sidebar carries the overview as a real page, like every other
// self-made plugin: one `sidebar.panellist` row plus the `main` page it selects.
assert.ok(client.includes("'sidebar.panellist'"), 'the overview lives in the left sidebar panel list');
assert.ok(client.includes('bindOverviewDeps'), 'its stores are captured through inject callbacks, not sampled in apply');
assert.ok(client.includes("requestJson('/overview'"), 'the page reads one aggregate payload, not every scope state');
assert.ok(!client.includes("'dvb-overview'"), 'the overview is a page, not a portal popover');
assert.ok(client.includes("className: 'dvb-pg'"), 'the page has its own layout root');
assert.ok(client.includes("className: 'dvb-pg-group'") && client.includes("className: 'dvb-pg-row'"), 'pages are grouped by scope and listed as rows');
assert.ok(client.includes("{ action: 'close-all' }"), 'the page can close a whole workspace from one place');
// Two buttons with two jobs, side by side on a group header: the bin closes the
// pages, the ■ closes that place's browser. Without the second one a workspace
// could only be emptied, never shut down, from this page.
assert.ok(client.includes("className: 'dvb-pg-stop'"), 'a group header carries a stop-the-browser button');
assert.ok(client.includes("requestJson(path") || client.includes('runScopeAction'), 'the stop button reuses the scope-scoped action path');
assert.ok(client.includes("runScopeAction('/stop'"), 'the stop button really posts /stop for its own scope');
assert.ok(client.includes("translateCurrent('ov.stopScope')"), 'the stop button explains itself on hover');
// The overview page carries the page-budget Settings tab: one row in the left
// sidebar, two panes, and both numbers edited through the host.
assert.ok(client.includes("'ov.tab.settings'"), 'the overview page has a second pane');
assert.ok(client.includes('BrowserSettingsPane'), 'the Settings pane is its own component');
assert.ok(client.includes("requestJson('/settings'"), 'the pane reads the budget from the host');
assert.ok(client.includes("method: 'POST', body: patch"), 'saving posts the budget back to the host');
assert.ok(client.includes("translateCurrent('set.invalid')"), 'a half-typed number is refused in the pane');
assert.match(await readFile(join(root, 'lib/routes.js'), 'utf8'), /route === '\/settings'/, 'the host answers the budget read and write');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /#refusePageBeyondLimit/, 'every page creation spends the budget in one place');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /PAGE_LIMIT_REACHED/, 'the hard limit is a real refusal with a cleanup instruction');
assert.match(await readFile(join(root, 'lib/tools.js'), 'utf8'), /pageReminder/, 'the reminder rides along with the open result');
assert.ok(!client.includes("openTabIn(sessionId, KIND, { replaceTab: true })"), 'replaceTab is a tab id, never a boolean');
assert.ok(client.includes('openTabWhenMounted'), 'the tab open waits for the session store instead of retrying on timers');
assert.ok(client.includes('scopeAddress'), 'a scope without a session is never addressed as the default scope');
assert.ok(client.includes("'scope=' + encodeURIComponent(scope)"), 'a page action names the scope key the overview reported, not a CDP session');
assert.ok(client.includes('jumpSessionId'), 'a row jumps by its DSH Session, never by Chrome\'s flattened session id');
assert.ok(client.includes('seqRef'), 'a stale poll cannot overwrite a list an action already refreshed');
assert.ok(client.includes('pendingRef'), 'the poll stands still while an action owns the list');
assert.ok(client.includes('describeFailure'), 'an aborted read reads as a timeout, not as browser jargon');
assert.ok(client.includes("translateCurrent('ov.panel')"), 'the panel row and the page share one label, not the tab title');
assert.match(await readFile(join(root, 'lib/routes.js'), 'utf8'), /route === '\/overview'/, 'the host answers the aggregate read');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /^ {2}overview\(\)/m, 'the manager can summarise every scope at once');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /#trimActions/, 'the operation log is bounded per workspace, not globally');
assert.ok(client.includes('span[title]'), 'the composer chip is styled through its label-bearing span');
assert.ok(client.includes('drag.startLeft + (releaseX - drag.startClientX)'), 'the drop settle starts from the synchronous pointer position');
assert.ok(client.includes("node.style.transition = 'none'"), 'drag preview transforms are cancelled before the settle is measured');
assert.ok(client.includes('lockedRef.current'), 'user input is refused while the Agent lock is up');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /subscribeActivity|#beginActivity/, 'the host emits Agent operation cues');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /Runtime\.consoleAPICalled/, 'the host captures the page console');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /evaluateConsole/, 'the host can run scripts in the active page');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /clearActions/, 'the host can still clear its internal action list');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /agentBusy/, 'the host reports that an Agent operation is running');
assert.ok(!client.includes('requestJson(') || client.includes('AbortController'), 'requests can time out');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /heldButton/, 'a held button is reported on moves so drags work');
assert.ok(client.includes("'dvb-tabs'") && client.includes("'dvb-tab-close'"), 'pages are tabs in the panel');
assert.match(await readFile(join(root, 'lib/browser.js'), 'utf8'), /async newPage/, 'the host can hold more than one page');
const browserSource = await readFile(join(root, 'lib/browser.js'), 'utf8');
assert.match(browserSource, /Target\.setDiscoverTargets/, 'tabs the page opens itself are discovered');
assert.match(browserSource, /#adoptTarget|Target\.targetCreated/, 'a new page target is adopted instead of left hidden');
assert.match(browserSource, /#forgetTarget|Target\.targetDestroyed/, 'a closed page target leaves the page list');
assert.match(browserSource, /navigationGraceMs/, 'a never-finishing navigation is bounded');
assert.match(browserSource, /Page\.bringToFront/, 'switching pages activates the Chrome tab so input is not queued');
assert.match(browserSource, /return this\.#ensureScreencast\(key\)/, 'a screencast pending for the old page retries for the new one');
assert.ok(client.includes("key: 'stage'") && client.includes("key: 'log'"), 'root children keep stable keys so a tab change never remounts them');
assert.ok(client.includes('--dsw-alias-interactive-bg-hover'), 'hover uses the interactive token, not a surface token');
assert.ok(!/(^|\n)\s*(const|let)\s+[A-Za-z_$][\w$]*\s*=/.test(client.replace(/^\s*\/\/.*$/gm, '')) || client.trimStart().startsWith('(function'), 'client file is wrapped in an IIFE');

console.log('package.test.mjs ok');
