import ts from 'typescript';
import { defineConfig } from 'vitest/config';

/**
 * Transpiles TypeScript files via the repository's TypeScript compiler with
 * `emitDecoratorMetadata: true` so NestJS constructor dependency injection
 * works reliably in Vitest without native SWC binary cache dependencies.
 */
function typescriptDecoratorMetadataPlugin() {
  return {
    name: 'acadhub-ts-decorator-metadata',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const cleanId = id.split('?')[0] ?? id;
      if (!cleanId.endsWith('.ts') || cleanId.endsWith('.d.ts') || cleanId.includes('node_modules')) {
        return null;
      }
      const result = ts.transpileModule(code, {
        fileName: cleanId,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          esModuleInterop: true,
          sourceMap: true
        }
      });
      return {
        code: result.outputText,
        map: result.sourceMapText ? JSON.parse(result.sourceMapText) : null
      };
    }
  };
}

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts']
  },
  plugins: [typescriptDecoratorMetadataPlugin()]
});
