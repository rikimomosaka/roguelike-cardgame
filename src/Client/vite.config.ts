import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import { applyStaticCache, guardPrivateApi, fromThisPc } from './previewCache'
import { separateSkins } from './skinBundles'
import { leaveOutDevOnlyPublic } from './devOnlyPublic'
import { makeBuildStamp, readCommit } from './buildStamp'

// 版の印（例 `12-28 a1b2c3d`）。画面は src/buildStamp.ts から読む。決め方は buildStamp.ts。
const buildStamp = makeBuildStamp({ env: process.env.RCG_BUILD_STAMP, commit: () => readCommit(path.dirname(fileURLToPath(import.meta.url))) })

// 開発サーバーが配ってよい場所。作業ツリーの node_modules がリンク（junction）の時、字のファイル（@fontsource）は
// リンク先の実体の場所から配られ、既定の範囲（このプロジェクトの中）の外になって 403 になる（E2E が字の 403 だけで落ちる）。
// 実体の場所を足しておく。リンクでなければ同じ場所なので、何も変わらない（2026-12-30〜）。
const clientRoot = path.dirname(fileURLToPath(import.meta.url))
const servedRoots = [searchForWorkspaceRoot(clientRoot)]
try {
  const modulesHome = fs.realpathSync(path.join(clientRoot, 'node_modules'))
  if (!servedRoots.some(root => modulesHome.startsWith(root))) servedRoots.push(modulesHome)
} catch {
  // node_modules がまだ無い時は、既定のまま。
}

const clientPort = Number(process.env.VITE_DEV_PORT ?? 5173)
const apiTarget = process.env.VITE_API_TARGET ?? 'http://localhost:5114'

// API と、ルームのハブ（SignalR。WebSocket も通す）をサーバーへ中継する。
const proxy = {
  '/api': {
    target: apiTarget,
    changeOrigin: true,
  },
  '/hubs': {
    target: apiTarget,
    changeOrigin: true,
    ws: true,
  },
}

export default defineConfig({
  define: { __RCG_BUILD_STAMP__: JSON.stringify(buildStamp) },
  plugins: [
    react(),
    // 本番ビルドで、従来の画面とドットファンタジーの画面の束を完全に分ける（skinBundles.ts）。
    separateSkins(),
    // 録った声（チュートリアルの台詞）は開発版だけ。本番ビルドには、ファイルを写さない（devOnlyPublic.ts）。
    leaveOutDevOnlyPublic(),
    // 共有の URL から開いた時だけ、絵・音・プログラムを「確認なしで使ってよい」と伝える。
    // 開発用の API は、配信している PC の外からは使えなくする（どちらも previewCache.ts）。
    { name: 'rcg-share-static-cache', configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (!fromThisPc(req.headers.host, req.socket.remoteAddress)) req.headers['x-forwarded-remote'] = 'external'
        next()
      })
    }, configurePreviewServer(server) { server.middlewares.use(guardPrivateApi).use(applyStaticCache) } },
  ],
  // 共有（tools/share.ps1）: ビルドした版を vite preview で出し、Cloudflare のトンネル経由で公開する。
  // トンネルの URL（*.trycloudflare.com）からのアクセスを許可する。API の中継は server.proxy と同じ。
  preview: {
    allowedHosts: ['.trycloudflare.com'],
    proxy,
  },
  server: {
    port: clientPort,
    proxy,
    fs: { allow: servedRoots },
    // E2E 用のサーバーがセーブを書く場所と、テストの出力は見張らない
    // （書いている途中の一時ファイルを見張ろうとして EBUSY で開発サーバーが落ちることがある）。
    watch: { ignored: ['**/.e2e-data/**', '**/test-results/**'] },
  },
})
