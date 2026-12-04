import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('scaffold slot replacements remove failed images so their fallback returns', () => {
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-slots-'));
  try {
    const result = spawnSync(process.execPath, [cli, 'scaffold', 'hum', '--dir', dir], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const script = /<script>([\s\S]*?)<\/script>/.exec(result.stdout)?.[1];
    assert.ok(script, 'scaffold must print its slot script');
    for (const value of ['missing.png', { src: 'missing.png', alt: 'Replacement' }]) {
      const images = [];
      class SlotImage extends EventTarget {
        remove() { const at = images.indexOf(this); if (at >= 0) images.splice(at, 1); }
      }
      const slot = { dataset: { alt: 'Fallback' }, querySelectorAll: () => [...images], prepend: (im) => images.unshift(im) };
      const window = {};
      const document = { querySelector: () => slot, querySelectorAll: () => [] };
      runInNewContext(script, { window, document, Image: SlotImage });
      window.hallmarkSlots({ hero: value });
      assert.equal(images.length, 1, 'the replacement remains while it loads');
      assert.equal(images[0].src, 'missing.png');
      assert.equal(images[0].alt, typeof value === 'string' ? 'Fallback' : 'Replacement');
      images[0].dispatchEvent(new Event('error'));
      assert.equal(images.length, 0, 'a failed replacement must release the slot fallback');
    }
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
