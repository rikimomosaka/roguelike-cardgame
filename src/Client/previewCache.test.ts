// @vitest-environment node
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { STATIC_CACHE_CONTROL, applyStaticCache, staticCacheControl } from './previewCache'

describe('staticCacheControl', () => {
  const shared = 'abc-def.trycloudflare.com'

  it('lets a browser keep pictures, sounds, fonts and built scripts without asking again when the game is opened through the share URL', () => {
    for (const url of [
      '/assets/standing_hd/default.webp',
      '/assets/cards/art/strike.png',
      '/audio/bgm/map.ogg',
      '/assets/index-9M20PJBN.js',
      '/assets/index-rpW20rTI.css',
      '/assets/dotgothic16-japanese-400-normal-DqORjlTR.woff2',
      '/assets/ui/title/logo.webp?x=1',
    ]) {
      expect(staticCacheControl(shared, url), url).toBe(STATIC_CACHE_CONTROL)
    }
    expect(STATIC_CACHE_CONTROL).toContain('immutable')
    expect(STATIC_CACHE_CONTROL).toMatch(/max-age=\d{6,}/)
  })

  it('leaves the page itself alone so a new build is picked up', () => {
    expect(staticCacheControl(shared, '/')).toBeNull()
    expect(staticCacheControl(shared, '/index.html')).toBeNull()
    expect(staticCacheControl(shared, '/some/route')).toBeNull()
  })

  it('never touches the API or the room hub', () => {
    expect(staticCacheControl(shared, '/api/v1/catalog/cards')).toBeNull()
    expect(staticCacheControl(shared, '/api/v1/files/report.json')).toBeNull()
    expect(staticCacheControl(shared, '/hubs/room/negotiate.js')).toBeNull()
  })

  it('does not ask a browser on this PC to keep files, because the local address is the same on every launch', () => {
    for (const host of ['localhost:5451', '127.0.0.1:5451', 'localhost', '[::1]:5451', undefined]) {
      expect(staticCacheControl(host, '/assets/ui/title/logo.webp'), String(host)).toBeNull()
    }
  })

  it('can be forced on for local measurements', () => {
    expect(staticCacheControl('127.0.0.1:5174', '/assets/ui/title/logo.webp', 'always')).toBe(STATIC_CACHE_CONTROL)
    expect(staticCacheControl('127.0.0.1:5174', '/index.html', 'always')).toBeNull()
    expect(staticCacheControl('127.0.0.1:5174', '/api/v1/x.json', 'always')).toBeNull()
  })
})

describe('applyStaticCache', () => {
  // ファイルを返す側（vite preview の中の sirv）と同じ返し方をする小さなサーバー:
  // 先に付いている Cache-Control があればそれを使い、無ければ自分の no-cache を付けて writeHead に渡す。
  let server: http.Server
  beforeAll(async () => {
    server = http.createServer((req, res) => applyStaticCache(req, res, () => {
      if (req.url?.includes('missing')) { res.statusCode = 404; res.end(); return }
      if (req.headers['if-none-match']) { res.writeHead(304); res.end(); return }
      res.writeHead(200, { 'Cache-Control': res.getHeader('Cache-Control') ?? 'no-cache', ETag: 'W/"1"' })
      res.end('ok')
    }))
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  })
  afterAll(async () => { await new Promise(resolve => server.close(resolve)) })

  const get = (path: string, headers: Record<string, string>) => new Promise<http.IncomingMessage>((resolve, reject) => {
    const request = http.get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path, headers }, (response) => {
      response.resume()
      resolve(response)
    })
    request.on('error', reject)
  })
  const shared = { host: 'abc-def.trycloudflare.com' }

  it('marks a served file as reusable without asking, also when the browser only asked whether it changed', async () => {
    const fresh = await get('/assets/ui/title/logo.webp', shared)
    expect(fresh.statusCode).toBe(200)
    expect(fresh.headers['cache-control']).toBe(STATIC_CACHE_CONTROL)

    const unchanged = await get('/assets/ui/title/logo.webp', { ...shared, 'if-none-match': 'W/"1"' })
    expect(unchanged.statusCode).toBe(304)
    expect(unchanged.headers['cache-control']).toBe(STATIC_CACHE_CONTROL)
  })

  it('does not tell a browser to remember that a file was missing', async () => {
    const missing = await get('/assets/missing.png', shared)
    expect(missing.statusCode).toBe(404)
    expect(missing.headers['cache-control']).toBeUndefined()
  })

  it('keeps the usual answer for the page and for a browser on this PC', async () => {
    expect((await get('/index.html', shared)).headers['cache-control']).toBe('no-cache')
    expect((await get('/assets/ui/title/logo.webp', { host: 'localhost:5451' })).headers['cache-control']).toBe('no-cache')
  })
})
