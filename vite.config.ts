import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  server: {
    hmr: false,
  },
  build: {
    sourcemap: false,
    minify: 'esbuild',
    cssMinify: true,
    target: 'es2020',
    rollupOptions: {
      input: {
        main: 'index.html',
        howToPlay: 'how-to-play-mafia.html',
      },
    },
  },
  esbuild:
    mode === 'production'
      ? {
          drop: ['debugger'],
          pure: ['console.log', 'console.debug', 'console.info'],
        }
      : undefined,
}));
