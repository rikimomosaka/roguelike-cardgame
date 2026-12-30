import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * 友達に URL で遊んでもらう時（tools/share.ps1 = 本番ビルドを vite preview で出す）の、絵・音・フォント・プログラムの持たせ方（2026-12-12）。
 *
 * vite preview はどのファイルにも「使う前に毎回サーバーへ確認する」（no-cache）を付ける。回線の遠い友達だと、
 * 一度落とした絵でも開き直すたびに 1 枚ずつ確認の通信が走り、その往復の分だけ表示が遅れる。
 * 共有の URL は起動するたびに変わるので、古い絵が残る心配は無い。1 年・確認なしで使ってよいと伝える。
 *
 * この PC の中から開いた時（localhost / 127.0.0.1）は付けない。こちらは起動しても同じ番地なので、
 * 絵を差し替えた後に古い絵が出続けてしまう。
 * スマホなどから決まった番地（Tailscale・家の LAN）で開いた時は、ビルドした物（中身が変われば名前も変わる）にだけ付ける（2026-12-24〜）。
 */
export const STATIC_CACHE_CONTROL = 'public, max-age=31536000, immutable'

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i
/** 起動するたびに番地が変わる、共有の URL（Cloudflare のトンネル）。 */
const SHARED_HOST = /\.trycloudflare\.com(:\d+)?$/i
/** ビルドした物。名前の終わりの 8 文字は、中身から作った印。 */
const BUILT_FILE = /^\/assets\/[^/]+-[\w-]{8}\.(js|css|woff2?)$/

/**
 * このリクエストの返事に付ける Cache-Control。付けない時は null。
 * mode = 'always' は、この PC の中から開いた時にも付ける（通信の量を測る E2E 用。環境変数 RCG_PREVIEW_CACHE）。
 */
export function staticCacheControl(host: string | undefined, url: string | undefined, mode?: string): string | null {
  const path = (url ?? '').split(/[?#]/)[0]
  if (path.startsWith('/api/') || path.startsWith('/hubs/')) return null
  // ページそのもの（index.html と、拡張子の無い画面の番地）は今までどおり毎回確かめる。
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase()
  if (!extension || extension === 'html') return null
  if (mode !== 'always' && !(host && (SHARED_HOST.test(host) || (!LOCAL_HOST.test(host) && BUILT_FILE.test(path))))) return null
  return STATIC_CACHE_CONTROL
}

/**
 * 開発用・デバッグ用の API（ゲームデータの書き換え・HP を減らす など）か。大文字小文字・% の形・「..」で書いた番地も見分ける。
 * 読み取れない番地は、開発用とみなす。
 */
export function isPrivateApi(url: string | undefined): boolean {
  try {
    const path = decodeURIComponent(new URL(url ?? '/', 'http://preview').pathname).replace(/\/{2,}/g, '/')
    return /^\/api\/(dev|v1\/(debug|admin))(\/|$)/i.test(path)
  } catch {
    return true
  }
}

/**
 * この PC の中のブラウザーから来たか。来た所（remote）と、開いた番地（host）の両方を見る:
 * スマホは host を偽れても来た所が違い、トンネルは来た所がこの PC でも開いた番地が違う。
 */
export const fromThisPc = (host: string | undefined, remote: string | undefined): boolean =>
  LOCAL_HOST.test(host ?? '') && /^(::1$|127\.|::ffff:127\.)/i.test(remote ?? '')

/** 配布版はローカルからも管理・デバッグ API を中継しない。 */
export function guardPrivateApi(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  if (!isPrivateApi(req.url)) return next()
  // スマホ確認用に声を有効にして preview を起動した時は、地図の開発ボタンの POST だけを通す。
  if (process.env.VITE_RCG_TUTORIAL_VOICE === '1' && !SHARED_HOST.test(req.headers.host ?? '')
    && req.method === 'POST' && req.url === '/api/v1/debug/skip-act') return next()
  res.statusCode = 404
  res.end()
}

/**
 * vite preview に挟む処理。ファイルを返す時（200・206・304）にだけ Cache-Control を付ける。
 * 先に付けておけば、ファイルを返す側（sirv）は自分の no-cache で上書きしない。見つからなかった時（404 など）は外す。
 */
export function applyStaticCache(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const value = staticCacheControl(req.headers.host, req.url, process.env.RCG_PREVIEW_CACHE)
  if (value) {
    res.setHeader('Cache-Control', value)
    const writeHead = res.writeHead
    res.writeHead = function patchedWriteHead(this: ServerResponse, statusCode: number, ...rest: unknown[]) {
      if (statusCode !== 200 && statusCode !== 206 && statusCode !== 304 && this.getHeader('Cache-Control') === value) {
        this.removeHeader('Cache-Control')
      }
      return (writeHead as (...args: unknown[]) => ServerResponse).call(this, statusCode, ...rest)
    } as typeof res.writeHead
  }
  next()
}
