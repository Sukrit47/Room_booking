import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { PORT = '3001', VITE_API_URL = '' } = loadEnv(mode, '..', '');
  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: VITE_API_URL ? undefined : { '/api': `http://localhost:${PORT}` } },
  };
});
