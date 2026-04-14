import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const serverDomain = process.env.VITE_SERVER_DOMAIN || '';
const serverPort = process.env.VITE_SERVER_PORT || '3000';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      },
      '/cover-proxy': {
        target: 'https://p3.music.126.net',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/cover-proxy/, '')
      }
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom']
        }
      }
    }
  },
  define: {
    __VITE_SERVER_DOMAIN__: JSON.stringify(serverDomain),
    __VITE_SERVER_PORT__: JSON.stringify(serverPort)
  }
})
