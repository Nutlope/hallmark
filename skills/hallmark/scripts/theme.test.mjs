import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('validate rejects missing, nonfinite and out-of-range header color numbers', () => {
  const source = readFileSync(new URL('../references/themes/hum.md', import.meta.url), 'utf8');
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-header-'));
  const cases = [
    ['paper', 'light nope 70'], ['paper', 'light Infinity 70'],
    ['paper', 'light -1 70'], ['paper', 'light 101 70'],
    ['paper', 'light 98 nope'], ['paper', 'light 98 Infinity'], ['paper', 'light 98'],
    ['accent', 'warm nope'], ['accent', 'warm Infinity'], ['accent', 'warm'],
  ];
  try {
    const file = join(dir, 'theme.md');
    for (const [key, value] of cases) {
      writeFileSync(file, source.replace(new RegExp(`^${key}:.*$`, 'm'), `${key}: ${value}`));
      const result = spawnSync(process.execPath, [cli, 'validate', file], { encoding: 'utf8' });
      assert.equal(result.status, 1, `${key}: ${value}: ${result.stdout}${result.stderr}`);
      assert.match(result.stdout, /paper lightness|paper hue|accent hue/);
    }
    for (const hue of [-30, 0, 360]) {
      writeFileSync(file, source.replace(/^accent:.*$/m, `accent: warm ${hue}`));
      const result = spawnSync(process.execPath, [cli, 'validate', file], { encoding: 'utf8' });
      assert.equal(result.status, 0, `finite hue ${hue}: ${result.stdout}${result.stderr}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('index leaves the previous index intact when a header color number is invalid', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-header-index-'));
  try {
    const scripts = join(dir, 'scripts');
    const themes = join(dir, 'references', 'themes');
    mkdirSync(scripts, { recursive: true });
    mkdirSync(themes, { recursive: true });
    const cli = join(scripts, 'theme.mjs');
    writeFileSync(cli, readFileSync(new URL('./theme.mjs', import.meta.url)));
    const source = readFileSync(new URL('../references/themes/hum.md', import.meta.url), 'utf8');
    writeFileSync(join(themes, 'hum.md'), source.replace(/^paper:.*$/m, 'paper: light nope 70'));
    const index = join(themes, 'index.json');
    const previous = '{"themes":[]}\n';
    writeFileSync(index, previous);
    const result = spawnSync(process.execPath, [cli, 'index'], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /paper lightness/);
    assert.equal(readFileSync(index, 'utf8'), previous);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('validate accepts a theme with either LF or CRLF line endings', () => {
  const source = readFileSync(new URL('../references/themes/hum.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-theme-'));
  try {
    for (const [name, text] of [['lf', source], ['crlf', source.replace(/\n/g, '\r\n')]]) {
      assert.ok(Buffer.byteLength(text) < 8000, 'fixture must stay below the independent size limit');
      const file = join(dir, `${name}.md`);
      writeFileSync(file, text);
      const result = spawnSync(process.execPath, [cli, 'validate', file], { encoding: 'utf8' });
      assert.equal(result.status, 0, `${name}: ${result.stdout}${result.stderr}`);
      assert.match(result.stdout, /: ok \(Hum,/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('validate rejects an invalid Build hint in a CRLF file, like it does in LF', () => {
  const source = readFileSync(new URL('../references/themes/hum.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = source.indexOf('```css', source.indexOf('## Build hint')) + '```css\n'.length;
  const bad = `${source.slice(0, at)}  color: black;\n${source.slice(at)}`;
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-theme-crlf-'));
  try {
    for (const [name, text] of [['lf', bad], ['crlf', bad.replace(/\n/g, '\r\n')]]) {
      const file = join(dir, `${name}.md`);
      writeFileSync(file, text);
      const result = spawnSync(process.execPath, [cli, 'validate', file], { encoding: 'utf8' });
      assert.equal(result.status, 1, `${name}: ${result.stdout}${result.stderr}`);
      assert.match(result.stdout, /named colour black in the build hint/, `${name}: ${result.stdout}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
