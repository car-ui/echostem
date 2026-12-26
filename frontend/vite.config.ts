import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function precacheManifestPlugin(): Plugin {
  return {
    name: 'echostem-precache-manifest',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const assetsDir = path.join(distDir, 'assets');
      if (!fs.existsSync(assetsDir)) return;
      const files = fs
        .readdirSync(assetsDir)
        .filter((f) => /\.(js|css|woff2?|svg)$/.test(f) && !/^sre-.*\.js$/.test(f))
        .map((f) => `/assets/${f}`);
      fs.writeFileSync(path.join(distDir, 'precache-manifest.json'), JSON.stringify(files, null, 2));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), precacheManifestPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'mathml': ['temml'],
          'icons': ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/audio': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
