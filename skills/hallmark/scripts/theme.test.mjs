import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('scaffold detects the stylesheet beside its output and falls back to the project entry', (t) => {
  const cli = fileURLToPath(new URL('./theme.mjs', import.meta.url));
  const project = mkdtempSync(join(tmpdir(), 'hallmark-scaffold-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const app = join('src', 'app');
  mkdirSync(join(project, app), { recursive: true });
  writeFileSync(join(project, 'src', 'index.css'), 'body { margin: 0; }');
  writeFileSync(join(project, app, 'globals.css'), '@import "tailwindcss";');
  writeFileSync(join(project, app, 'index.css'), 'body { margin: 0; }');

  function scaffold(output, ...args) {
    const result = spawnSync(process.execPath, [cli, 'scaffold', 'bloom', '--scope', 'app', ...args], {
      cwd: project, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return { tokens: readFileSync(join(project, output, 'tokens.css'), 'utf8'), instructions: result.stdout };
  }

  const target = scaffold(app, '--dir', app);
  assert.equal(target.tokens.split('\n')[0], '@theme static {');
  assert.match(target.instructions, /@import "\.\/base\.css" layer\(base\);/);

  const automatic = scaffold('src');
  assert.ok(automatic.tokens.startsWith(':root {'));
  writeFileSync(join(project, 'src', 'index.css'), '@tailwind utilities;');
  const fallback = scaffold('generated', '--dir', 'generated');
  assert.equal(fallback.tokens, automatic.tokens);
  assert.match(fallback.instructions, /Tailwind 3:/);

  const standalone = join('packages', 'dashboard');
  mkdirSync(join(project, standalone), { recursive: true });
  writeFileSync(join(project, standalone, 'main.css'), 'body { margin: 0; }');
  const plain = scaffold(standalone, '--dir', standalone);
  assert.match(plain.instructions, /@import url\("\.\/base\.css"\);/);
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
