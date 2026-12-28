// Runs after `next build`: lists the exported static files in out/sw.js so the app opens offline.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../out', import.meta.url));
const files = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(out, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter((file) => file !== 'sw.js' && /\.(js|mjs|css|woff2|webp|png|svg|webmanifest)$/.test(file))
  .sort();

const hash = createHash('sha256');
for (const file of ['index.html', ...files]) hash.update(file).update(readFileSync(join(out, file)));

const swPath = join(out, 'sw.js');
const source = readFileSync(swPath, 'utf8');
const built = source
  .replace("const VERSION = 'dev';", `const VERSION = '${hash.digest('hex').slice(0, 12)}';`)
  .replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(['/', ...files.map((file) => `/${file}`)])};`);
if (built.includes("VERSION = 'dev'") || built.includes('PRECACHE = [];')) {
  throw new Error('sw.js no longer has the VERSION and PRECACHE placeholders.');
}
writeFileSync(swPath, built);
console.log(`Service worker precaches ${files.length + 1} files.`);
