import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const pkgDir = resolve(scriptDir, '..');
const distDir = resolve(pkgDir, 'dist');
const require = createRequire(import.meta.url);
const tscBin = require.resolve('typescript/bin/tsc');

rmSync(distDir, { recursive: true, force: true });

execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.build.esm.json'], {
  cwd: pkgDir,
  stdio: 'inherit'
});

execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.build.cjs.json'], {
  cwd: pkgDir,
  stdio: 'inherit'
});

mkdirSync(resolve(distDir, 'esm'), { recursive: true });
mkdirSync(resolve(distDir, 'cjs'), { recursive: true });

writeFileSync(
  resolve(distDir, 'esm', 'package.json'),
  `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
  'utf8'
);

writeFileSync(
  resolve(distDir, 'cjs', 'package.json'),
  `${JSON.stringify({ type: 'commonjs' }, null, 2)}\n`,
  'utf8'
);

for (const relPath of ['esm/index.js', 'esm/index.d.ts', 'cjs/index.js', 'cjs/index.d.ts']) {
  const fullPath = resolve(distDir, relPath);
  if (!existsSync(fullPath)) {
    throw new Error(`Expected @acadhub/shared build artifact missing: ${fullPath}`);
  }
}
