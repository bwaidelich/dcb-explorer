import { mergeConfig } from 'vite';
import page from './vite.config.ts';

/** The explorer as an element for other applications. `dcb-explorer.js` keeps its name, so that they can refer to it. */
export default mergeConfig(page, {
  build: {
    outDir: 'dist-element',
    copyPublicDir: false,
    rolldownOptions: {
      input: { 'dcb-explorer': 'src/element.svelte.ts' },
      output: {
        entryFileNames: '[name].js',
        assetFileNames: ({ names }: { names: string[] }) => (names[0] === 'dcb-explorer.css' ? '[name][extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
});
