import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readFile } from 'node:fs/promises';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Events come from anywhere, so the built page may run only its own scripts.
 * The development server needs inline scripts and is left alone.
 */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; connect-src http: https:; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
};

/** The playground has no build step, its files are classic scripts that share one scope. */
const playground: Plugin = {
  name: 'playground',
  resolveId: (id) => (id === 'virtual:playground' ? '\0playground' : undefined),
  async load(id) {
    if (id !== '\0playground') return;
    const files = ['model.js', 'evaluate.js', 'dsl.js'].map((name) => new URL(`playground/app/${name}`, import.meta.url));
    const sources = await Promise.all(files.map((file) => readFile(file, 'utf8')));
    const names = 'EvaluationError, SOURCE_KEYWORDS, parseModelSource, projectionTagParams, projectionsOf, resumableFold';
    return `const module = undefined;\n${sources.join('\n')}\nexport { ${names} };`;
  },
};

export default defineConfig({
  // Relative, so that the build works below any path.
  base: './',
  plugins: [svelte(), playground, contentSecurityPolicy],
  server: { port: 5173, strictPort: true },
  test: { include: ['tests/**/*.test.ts'] },
});
