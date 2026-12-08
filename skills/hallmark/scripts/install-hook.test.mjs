import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./install-hook.mjs", import.meta.url));

test("reports invalid hooks settings without writing to them", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "hallmark-hook-test-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, ".claude"));
  const settings = join(folder, ".claude", "settings.json");
  for (const hooks of [[], "invalid"]) {
    const original = JSON.stringify({ hooks });
    writeFileSync(settings, original);
    const run = spawnSync(process.execPath, [script], { cwd: folder, encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /hooks is not a JSON object/);
    assert.equal(readFileSync(settings, "utf8"), original);
  }
});
