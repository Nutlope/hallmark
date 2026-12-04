import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

test('photos avoid recognizes the filenames produced by save', () => {
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-avoid-photo-'));
  try {
    const preload = join(dir, 'photo-response.mjs');
    writeFileSync(preload, `globalThis.fetch = async () => ({ ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }), arrayBuffer: async () => Uint8Array.from([255, 216, 255, 217]).buffer });`);
    const args = [cli, 'photos', 'Seoul street', '--n', '1', '--seed', 'saved-photo-avoid', '--json'];
    const run = (extra = [], imports = []) => {
      const r = spawnSync(process.execPath, [...imports, ...args, ...extra], { cwd: dir, encoding: 'utf8', timeout: 5000 });
      assert.equal(r.error, undefined);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      return JSON.parse(r.stdout).subjects[0].picks;
    };
    const first = run(['--save', join(dir, 'images')], ['--import', pathToFileURL(preload).href])[0];
    assert.ok(first?.saved, 'the fixture must save a photograph through the actual CLI');
    const avoid = join(dir, 'previous.html');
    for (const source of [`<img src="images/${basename(first.saved)}">`, first.id]) {
      writeFileSync(avoid, source);
      const next = run(['--avoid', avoid]);
      assert.ok(next.every((p) => p.id !== first.id), `must avoid ${first.id} from ${source}`);
    }
    writeFileSync(avoid, '<p>No photograph here.</p>');
    assert.equal(run(['--avoid', avoid])[0].id, first.id, 'an unrelated file must not exclude the photograph');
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
