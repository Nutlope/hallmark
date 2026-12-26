import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// Only search an explicitly trusted installation. Bare specifiers can walk
// up to unrelated ancestor packages or consult NODE_PATH.
export async function loadDriver(root = process.env.HALLMARK_PUPPETEER) {
  if (!root || !isAbsolute(root)) return null;
  const req = createRequire(import.meta.url);
  for (const name of ['puppeteer-core', 'puppeteer']) {
    try {
      const base = realpathSync(root);
      const pkg = realpathSync(join(base, 'node_modules', name));
      if (!pkg.startsWith(base + sep)) continue;
      const entry = realpathSync(req.resolve(pkg));
      if (!entry.startsWith(pkg + sep)) continue;
      return (await import(pathToFileURL(entry).href)).default;
    } catch { /* try the other package */ }
  }
  return null;
}
