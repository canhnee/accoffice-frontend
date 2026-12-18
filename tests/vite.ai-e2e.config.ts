import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = process.env.ACC_AI_E2E_API_TARGET ?? 'http://127.0.0.1:18142';

if (!target.startsWith('http://127.0.0.1:') && !target.startsWith('http://localhost:')) {
  throw new Error('AI E2E proxy must target a loopback backend.');
}

export default defineConfig({
  root,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.join(root, 'src') } },
  server: {
    host: '127.0.0.1',
    port: 15142,
    strictPort: true,
    proxy: { '/api': { target, changeOrigin: true, xfwd: true } },
  },
});
