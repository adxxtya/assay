import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // The same .env the server reads, so the port is set in one place.
  const { API_PORT = '4000' } = loadEnv(mode, '..', 'API_PORT');
  return {
    plugins: [react()],
    server: { port: 5173, strictPort: true, proxy: { '/api': `http://127.0.0.1:${API_PORT}` } },
  };
});
