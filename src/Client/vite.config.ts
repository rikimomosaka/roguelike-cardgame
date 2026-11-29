import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const clientPort = Number(process.env.VITE_DEV_PORT ?? 5173)
const apiTarget = process.env.VITE_API_TARGET ?? 'http://localhost:5114'

export default defineConfig({
  plugins: [react()],
  // 共有（tools/share.ps1）: ビルドした版を vite preview で出し、Cloudflare のトンネル経由で公開する。
  // トンネルの URL（*.trycloudflare.com）からのアクセスを許可する。API の中継は server.proxy と同じ。
  preview: {
    allowedHosts: ['.trycloudflare.com'],
  },
  server: {
    port: clientPort,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
})
