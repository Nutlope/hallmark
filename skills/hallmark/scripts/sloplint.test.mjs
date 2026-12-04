import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('reports standalone preprocessor styles that it does not read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-scss-'));
  try {
    writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
    writeFileSync(join(dir, 'style.scss'), '$accent: rebeccapurple;\nbody { color: $accent; }\n');
    const cli = fileURLToPath(new URL('./sloplint.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [cli, dir], { encoding: 'utf8' });
    assert.match(result.stderr, /1 \.scss file\(s\) not read; CSS gates cover only \.css/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
