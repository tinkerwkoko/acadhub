import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { normalize, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(process.cwd(), '..', '..');
const sharedPkgPath = resolve(repoRoot, 'packages', 'shared', 'package.json');

describe('Shared package compiled-runtime resolution & deployment safety', () => {
  it('points @acadhub/shared package exports exclusively to compiled dist/ artifacts, never src/*.ts', () => {
    const pkg = JSON.parse(readFileSync(sharedPkgPath, 'utf8')) as {
      main?: string;
      module?: string;
      types?: string;
      exports?: {
        '.'?: string | { types?: string; import?: string; require?: string };
      };
      scripts?: Record<string, string>;
    };

    expect(pkg.main).toBe('./dist/cjs/index.js');
    expect(pkg.module).toBe('./dist/esm/index.js');
    expect(pkg.types).toBe('./dist/esm/index.d.ts');
    expect(pkg.exports?.['.']).toEqual({
      types: './dist/esm/index.d.ts',
      import: './dist/esm/index.js',
      require: './dist/cjs/index.js'
    });

    // Build script must emit JS, never just `tsc --noEmit`
    expect(pkg.scripts?.build).not.toContain('--noEmit');
  });

  it('resolves @acadhub/shared via Node CommonJS to compiled dist/cjs/index.js with valid exports', () => {
    const apiMainLike = resolve(process.cwd(), 'dist', 'main.js');
    const cjsRequire = createRequire(apiMainLike);
    const resolvedPath = normalize(cjsRequire.resolve('@acadhub/shared')).replace(/\\/g, '/');

    expect(resolvedPath.endsWith('/packages/shared/dist/cjs/index.js')).toBe(true);
    expect(resolvedPath.endsWith('.ts')).toBe(false);
    expect(resolvedPath).not.toContain('/packages/shared/src/');

    const esmEntry = resolve(repoRoot, 'packages', 'shared', 'dist', 'esm', 'index.js');
    expect(existsSync(esmEntry)).toBe(true);

    const shared = cjsRequire('@acadhub/shared') as {
      ACADHUB_CONFIG?: { maxAllocatedCourseTimers?: number };
      calculateStudyTier?: unknown;
    };
    expect(shared.ACADHUB_CONFIG?.maxAllocatedCourseTimers).toBe(5);
    expect(typeof shared.calculateStudyTier).toBe('function');
  });
});
