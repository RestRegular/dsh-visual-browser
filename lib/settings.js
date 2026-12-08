/**
 * The plugin's own settings, behind the panel's Settings tab.
 *
 * Two numbers decide how many pages one workspace may hold:
 *
 * - `pageWarnThreshold` — the reminder line. A workspace holding more pages
 *   than this gets a "close the unimportant ones" reminder on every new page,
 *   but nothing is refused.
 * - `pageMaxLimit` — the hard limit. Opening one page past it fails, and the
 *   error asks the Agent to clean up first.
 *
 * They live in one small JSON file in the plugin's data directory
 * (`~/.dsh/visual-browser/settings.json`, beside the Chrome profile and the
 * visit history) rather than in the panel's localStorage, because the Host is
 * what refuses a page: a value only the browser knew could not stop anything.
 * The file is replaced atomically and written as soon as it changes — settings
 * are rare and tiny, so there is no debounce to lose.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** Layout version of the document; only bumped on a breaking change. */
const SETTINGS_VERSION = 1;

/** The lowest hard limit: two tabs, so "open one more" still has a meaning. */
export const PAGE_LIMIT_MIN = 2;
/** The highest hard limit the settings accept. */
export const PAGE_LIMIT_MAX = 50;

export const DEFAULT_SETTINGS = {
  pageWarnThreshold: 5,
  pageMaxLimit: 10,
};

/** Default location: the plugin's data directory, next to the Chrome profile. */
export function defaultSettingsFile() {
  return path.join(homedir(), '.dsh', 'visual-browser', 'settings.json');
}

function clampInt(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/**
 * One complete settings object.
 *
 * The threshold is clamped below the limit on purpose: a reminder that fires at
 * or after the refusal point would never be seen, so the pair is repaired
 * rather than rejected. `pageWarnThreshold` may therefore come back lower than
 * the number that was asked for.
 */
export function normalizeSettings(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const pageMaxLimit = clampInt(source.pageMaxLimit, PAGE_LIMIT_MIN, PAGE_LIMIT_MAX, DEFAULT_SETTINGS.pageMaxLimit);
  const askedWarn = clampInt(source.pageWarnThreshold, 1, PAGE_LIMIT_MAX - 1, DEFAULT_SETTINGS.pageWarnThreshold);
  return {
    pageWarnThreshold: Math.min(askedWarn, pageMaxLimit - 1),
    pageMaxLimit,
  };
}

/**
 * One JSON file holding the settings. Reads are synchronous (the first tool
 * call may need the limit before anything else has run); writes are atomic.
 */
export class SettingsStore {
  #file;
  #logger;
  #value = null;
  #dirty = false;
  #warned = false;

  constructor({ file = defaultSettingsFile(), logger = null } = {}) {
    const target = typeof file === 'string' ? file.trim() : '';
    this.#file = target === '' ? defaultSettingsFile() : target;
    this.#logger = logger ?? null;
  }

  get file() {
    return this.#file;
  }

  /** The current settings; the first read loads the file. */
  get value() {
    this.#load();
    return { ...this.#value };
  }

  /** Merge a patch, clamp it, persist it, and return the whole result. */
  update(patch = {}) {
    this.#load();
    const source = patch && typeof patch === 'object' ? patch : {};
    const merged = { ...this.#value };
    if (source.pageWarnThreshold !== undefined) merged.pageWarnThreshold = source.pageWarnThreshold;
    if (source.pageMaxLimit !== undefined) merged.pageMaxLimit = source.pageMaxLimit;
    this.#value = normalizeSettings(merged);
    this.#dirty = true;
    this.#write();
    return { ...this.#value };
  }

  /** Write now when anything changed (host unload); never throws. */
  flush() {
    if (this.#dirty) this.#write();
  }

  #load() {
    if (this.#value !== null) return;
    this.#value = { ...DEFAULT_SETTINGS };
    let text;
    try {
      text = readFileSync(this.#file, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') this.#warn(`could not read ${this.#file}: ${error?.message ?? error}`);
      return;
    }
    let document;
    try {
      document = JSON.parse(text);
    } catch (error) {
      this.#warn(`ignoring an unreadable ${this.#file}: ${error?.message ?? error}`);
      try {
        renameSync(this.#file, `${this.#file}.broken`);
      } catch {
        /* the next write replaces it anyway */
      }
      return;
    }
    if (document === null || typeof document !== 'object') return;
    this.#value = normalizeSettings({
      pageWarnThreshold: document.pageWarnThreshold,
      pageMaxLimit: document.pageMaxLimit,
    });
  }

  #write() {
    this.#dirty = false;
    const text = `${JSON.stringify({ version: SETTINGS_VERSION, updatedAt: Date.now(), ...this.#value }, null, 2)}\n`;
    try {
      mkdirSync(path.dirname(this.#file), { recursive: true });
      const temporary = `${this.#file}.${process.pid}.tmp`;
      writeFileSync(temporary, text, 'utf8');
      renameSync(temporary, this.#file);
      this.#warned = false;
    } catch (error) {
      // Keep the value in memory and try again on the next change; settings
      // must never take the browser down.
      this.#dirty = true;
      this.#warn(`could not write ${this.#file}: ${error?.message ?? error}`);
    }
  }

  #warn(message) {
    if (this.#warned) return;
    this.#warned = true;
    try {
      this.#logger?.warn?.(`[visual-browser] ${message}`);
    } catch {
      /* logging cannot fail the browser */
    }
  }
}
