import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Load the shared repo-root .env for ports (all vars, no VITE_ prefix).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '');
  const apiPort = env.API_PORT || '7615';
  const uiPort = parseInt(env.UI_PORT || '7614', 10);
  return {
    plugins: [react()],
    server: {
      port: uiPort,
      proxy: {
        '/drycells': `http://localhost:${apiPort}`,
        '/health': `http://localhost:${apiPort}`,
      },
    },
  };
});
