import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The local server that collects posts and publishes editions.
  // The local server's port; keep in step with server/config.ts.
  server: { proxy: { '/api': `http://127.0.0.1:${process.env.BUZZ_BOARD_PORT ?? 8791}` } },
})
