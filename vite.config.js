import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // 같은 Wi-Fi의 스마트폰에서 접속 가능
    proxy: {
      '/socket.io': { target: 'http://localhost:3001', ws: true },
      '/healthz': 'http://localhost:3001',
      '/avatar': 'http://localhost:3001',
    },
  },
});
