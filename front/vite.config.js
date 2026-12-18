import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Requests to /api go to the server in ../server.
  server: { proxy: { '/api': 'http://127.0.0.1:3001' } },
});
