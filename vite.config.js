import { defineConfig } from 'vite';
import { localLibrary } from './server/songhaven.js';

export default defineConfig({
  plugins: [{ name: 'local-songhaven', configureServer: localLibrary, configurePreviewServer: localLibrary }],
  server: { host: '127.0.0.1', port: 4321, strictPort: true, cors: false, fs: { strict: true } },
  preview: { host: '127.0.0.1', port: 4321, strictPort: true, cors: false }
});
