import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite-plus';

// `vp pack` cannot import a CSS file as a string, so the report's design
// tokens are inlined as a constant instead.
const define = {
  __UI_TOKENS_CSS__: JSON.stringify(
    readFileSync(fileURLToPath(import.meta.resolve('@k8ordo/ui/tokens.css')), 'utf8'),
  ),
};

export default defineConfig({
  define,
  fmt: {
    singleQuote: true,
  },
  staged: {
    '*.{js,ts,cjs,mjs,jsx,tsx,json,jsonc}': 'vp check --fix',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  pack: {
    define,
    dts: true,
    entry: ['src/**/*.ts', '!src/**/*.test.ts'],
    format: 'esm',
    outDir: 'dist',
    unbundle: true,
  },
});
