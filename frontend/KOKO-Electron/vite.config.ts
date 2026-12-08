import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Multi-window Electron build: every window gets its own local file:// React entry.
export default defineConfig({
  root: resolve(__dirname, 'renderer'),
  base: './',
  publicDir: false,
  appType: 'mpa',
  build: {
    target: 'chrome120',
    outDir: resolve(__dirname, 'renderer/react-dist'),
    emptyOutDir: true,
    assetsDir: 'assets',
    rollupOptions: {
      input: {
        workspace: resolve(__dirname, 'renderer/workspace-react.html'),
        auth: resolve(__dirname, 'renderer/auth-react.html'),
        pet: resolve(__dirname, 'renderer/pet-react.html'),
      },
    },
  },
});
