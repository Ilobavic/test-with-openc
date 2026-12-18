import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const r = (p) => path.resolve(__dirname, p)

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@hookform/resolvers/zod': r('node_modules/@hookform/resolvers/zod/dist/zod.module.js'),
      '@hookform/resolvers': r('node_modules/@hookform/resolvers/dist/resolvers.module.js'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: true,
    fileParallelism: false,
    environmentMatchGlobs: [['server/**/*.test.js', 'node']],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
