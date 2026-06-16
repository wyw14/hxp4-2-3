import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 42004,
    proxy: {
      '/api': {
        target: 'http://localhost:42005',
        changeOrigin: true,
      },
    },
  },
});
