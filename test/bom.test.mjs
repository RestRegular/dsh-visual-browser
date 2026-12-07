/**
 * No shipped text file may carry a UTF-8 BOM.
 *
 * A BOM on package.json makes `JSON.parse` throw "Unexpected token '﻿'" and the
 * host installer rejects the whole tarball and rolls the plugin back (seen on
 * 0.16.2). The bytes are invisible in every editor and diff, so this test reads
 * the raw files instead of their decoded text.
 */
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const TEXT = new Set(['.js', '.mjs', '.cjs', '.json', '.yml', '.yaml', '.md', '.svg', '.css', '.html']);
const SKIP = new Set(['node_modules', '.git', '.dsh', '.dsh-probe', '.dsh-trash']);

const files = [];
const walk = async (dir) => {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP.has(entry.name)) continue;
      await walk(join(dir, entry.name));
      continue;
    }
    if (!entry.isFile()) continue;
    if (!TEXT.has(extname(entry.name))) continue;
    files.push(join(dir, entry.name));
  }
};
await walk(root);

assert.ok(files.length > 20, 'the scan found the repository text files');

const offenders = [];
for (const file of files) {
  const bytes = await readFile(file);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) offenders.push(relative(root, file));
}
assert.deepEqual(offenders, [], `these files start with a UTF-8 BOM: ${offenders.join(', ')}`);

const pkgBytes = await readFile(join(root, 'package.json'));
assert.equal(pkgBytes[0], 0x7b, 'package.json begins with "{", not with a BOM');

console.log(`bom.test.mjs ok (${files.length} files)`);
