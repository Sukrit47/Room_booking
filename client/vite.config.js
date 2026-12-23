import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { PORT = '3001' } = loadEnv(mode, '..', 'PORT');
  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: { '/api': `http://localhost:${PORT}` } },
  };
});
