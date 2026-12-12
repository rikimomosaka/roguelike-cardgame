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
 */
export const STATIC_CACHE_CONTROL = 'public, max-age=31536000, immutable'

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i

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
  if (mode !== 'always' && (!host || LOCAL_HOST.test(host))) return null
  return STATIC_CACHE_CONTROL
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
