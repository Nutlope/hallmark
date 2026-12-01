import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INSTALL = path.join(HERE, "install.mjs");

test("install --antigravity --dry-run targets ~/.gemini/config/skills/hallmark", () => {
  const out = execFileSync(process.execPath, [INSTALL, "--antigravity", "--dry-run"], {
    encoding: "utf8",
  });
  assert.match(out, /Google Antigravity:/);
  const expectedSuffix = path.join(".gemini", "config", "skills", "hallmark");
  assert.ok(out.includes(expectedSuffix), `expected output to include ${expectedSuffix}, got:\n${out}`);
});

test("install --help lists --antigravity", () => {
  const out = execFileSync(process.execPath, [INSTALL, "--help"], {
    encoding: "utf8",
  });
  assert.match(out, /--antigravity/);
});
