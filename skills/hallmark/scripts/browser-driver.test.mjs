import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadDriver } from './browser-driver.mjs';

test('only an explicit absolute installation root supplies the driver', async () => {
  const root = mkdtempSync(join(tmpdir(), 'driver-'));
  try {
    const pkg = join(root, 'node_modules', 'puppeteer-core');
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, 'index.cjs'), 'module.exports = { fixture: true };');
    writeFileSync(join(pkg, 'package.json'), '{"main":"index.cjs"}');
    mkdirSync(join(root, 'child'));
    assert.equal(await loadDriver(''), null);
    assert.equal(await loadDriver('.'), null);
    assert.equal(await loadDriver(join(root, 'child')), null);
    assert.equal((await loadDriver(root)).fixture, true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
