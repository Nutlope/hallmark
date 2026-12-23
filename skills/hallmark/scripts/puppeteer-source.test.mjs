import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const SCRIPTS = fileURLToPath(new URL('.', import.meta.url));
const windows = process.platform === 'win32';
const globalModules = (prefix) => (windows ? join(prefix, 'node_modules') : join(prefix, 'lib', 'node_modules'));
function plant(modules, says) {
  for (const name of ['puppeteer-core', 'puppeteer']) {
    mkdirSync(join(modules, name), { recursive: true });
    writeFileSync(join(modules, name, 'package.json'), JSON.stringify({ name, main: 'index.js' }));
    writeFileSync(join(modules, name, 'index.js'), `console.error(${JSON.stringify(says)}); module.exports = { launch() { throw new Error('stub'); } };`);
  }
}

// Each script runs from a project that plants its own Puppeteer. The scripts are copied out so no node_modules above this checkout can answer first.
const COMMANDS = {
  'capture.mjs': ['page.html'],
  'picture.mjs': ['stub', 'page.html'],
  'sloplint.mjs': ['page.html', '--render'],
};
function run(script, setUp) {
  const dir = mkdtempSync(join(tmpdir(), 'hallmark-puppeteer-'));
  try {
    const skill = join(dir, 'skill'), project = join(dir, 'project'), trusted = join(dir, 'trusted');
    cpSync(SCRIPTS, join(skill, 'scripts'), { recursive: true, filter: (f) => basename(f) !== 'fixtures' });
    mkdirSync(join(skill, 'references', 'themes'), { recursive: true });
    writeFileSync(join(skill, 'references', 'themes', 'stub.md'), '');
    mkdirSync(project);
    writeFileSync(join(project, 'package.json'), '{"name":"project"}');
    writeFileSync(join(project, 'page.html'), '<!doctype html><html lang="en"><title>Page</title><h1>Page</h1></html>');
    plant(globalModules(trusted), 'trusted puppeteer loaded');
    writeFileSync(join(dir, 'user.npmrc'), `prefix=${trusted.replaceAll('\\', '/')}\n`);
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(npm_config_.*|prefix|node_path|hallmark_puppeteer)$/i.test(k)));
    env.npm_config_userconfig = join(dir, 'user.npmrc');
    setUp({ project, env });
    const r = spawnSync(process.execPath, [join(skill, 'scripts', script), ...COMMANDS[script]], { cwd: project, env, encoding: 'utf8', timeout: 60000 });
    return r.stdout + r.stderr;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

for (const script of Object.keys(COMMANDS)) {
  test(`${script} does not load Puppeteer from the project's node_modules`, () => {
    const said = run(script, ({ project }) => plant(join(project, 'node_modules'), 'project code ran'));
    assert.doesNotMatch(said, /project code ran/);
    assert.match(said, /trusted puppeteer loaded/);
  });
  test(`${script} does not run an npm.cmd from the project`, { skip: windows ? false : 'only cmd.exe looks in the current folder first' }, () => {
    const said = run(script, ({ project, env }) => {
      for (const k of Object.keys(env)) if (/^NoDefaultCurrentDirectoryInExePath$/i.test(k)) delete env[k];
      plant(globalModules(join(project, 'planted')), 'project code ran');
      writeFileSync(join(project, 'npm.cmd'), '@echo %~dp0planted\\node_modules\r\n');
    });
    assert.doesNotMatch(said, /project code ran/);
    assert.match(said, /trusted puppeteer loaded/);
  });
  test(`${script} still loads the project's Puppeteer when HALLMARK_PUPPETEER names it`, () => {
    const said = run(script, ({ project, env }) => { plant(join(project, 'node_modules'), 'chosen puppeteer loaded'); env.HALLMARK_PUPPETEER = project; });
    assert.match(said, /chosen puppeteer loaded/);
  });
}
