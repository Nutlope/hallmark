import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('sloplint gives a human-readable install hint only when Puppeteer is missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-install-hint-'));
  try {
    for (const name of ['sloplint.mjs', 'sloplint-render.mjs']) {
      copyFileSync(new URL(name, import.meta.url), join(dir, name));
    }
    writeFileSync(join(dir, 'example.html'), '<!doctype html><html lang="en"><title>Example</title><main><h1>A simple page</h1></main></html>');
    writeFileSync(join(dir, 'example.css'), 'body { color: black; }');
    const env = { ...process.env, npm_config_prefix: dir };
    delete env.HALLMARK_PUPPETEER;
    delete env.NODE_PATH;
    const run = (...args) => spawnSync(process.execPath, ['sloplint.mjs', ...args], { cwd: dir, env, encoding: 'utf8' });
    const plain = run('example.html', '--render');
    const json = run('example.html', '--render', '--json');
    assert.equal(plain.status, json.status);
    assert.equal(JSON.parse(json.stdout).summary.render, 'not run: no puppeteer-core found locally, globally or via HALLMARK_PUPPETEER');
    assert.match(plain.stdout, /npm i -g puppeteer-core/);
    const noPage = run('example.css', '--render');
    assert.match(noPage.stdout, /no HTML page to render/);
    assert.doesNotMatch(noPage.stdout, /npm i -g puppeteer-core/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
