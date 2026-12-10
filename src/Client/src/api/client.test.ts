import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, UNAUTHORIZED_EVENT, apiRequest } from './client'

describe('apiRequest', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('prefixes /api/v1 and returns parsed JSON', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ hello: 'world' }), { status: 200 }))
    const result = await apiRequest<{ hello: string }>('GET', '/ping')
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/ping', expect.objectContaining({ method: 'GET' }))
    expect(result).toEqual({ hello: 'world' })
  })

  it('adds X-Account-Id header when provided', async () => {
    fetchMock.mockResolvedValue(new Response('null', { status: 200 }))
    await apiRequest('GET', '/whatever', { accountId: 'alice' })
    const init = fetchMock.mock.calls[0][1] as RequestInit
    const headers = new Headers(init.headers)
    expect(headers.get('X-Account-Id')).toBe('alice')
  })

  it('sends a Japanese account ID in a form a header can carry', async () => {
    // ヘッダーには日本語をそのまま入れられない（ブラウザが送る前に断る）。% の形にして送り、サーバーが元に戻す。
    fetchMock.mockResolvedValue(new Response('null', { status: 200 }))
    await apiRequest('GET', '/whatever', { accountId: 'たろう 100%' })
    const init = fetchMock.mock.calls[0][1] as RequestInit
    const sent = new Headers(init.headers).get('X-Account-Id')!
    expect(decodeURIComponent(sent)).toBe('たろう 100%')
    expect(sent).toMatch(/^[\x21-\x7e]+$/)
  })

  it('adds the stored login token next to X-Account-Id', async () => {
    localStorage.setItem('rcg.accountToken', 'tok-alice')
    try {
      fetchMock.mockImplementation(async () => new Response('null', { status: 200 }))
      await apiRequest('GET', '/whatever', { accountId: 'alice' })
      await apiRequest('GET', '/catalog/cards')
      const withAccount = new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers)
      const withoutAccount = new Headers((fetchMock.mock.calls[1][1] as RequestInit).headers)
      expect(withAccount.get('X-Account-Token')).toBe('tok-alice')
      // アカウントに関係しない呼び出しにはトークンを付けない。
      expect(withoutAccount.get('X-Account-Token')).toBeNull()
    } finally {
      localStorage.removeItem('rcg.accountToken')
    }
  })

  it('announces a rejected login token so the app can return to the login screen', async () => {
    const onUnauthorized = vi.fn()
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    try {
      fetchMock.mockImplementation(async () => new Response('{}', { status: 401 }))
      await expect(apiRequest('GET', '/runs/current', { accountId: 'alice' }))
        .rejects.toMatchObject({ status: 401 })
      expect(onUnauthorized).toHaveBeenCalledTimes(1)

      // ログイン画面でのパスワードまちがい（アカウント ID ヘッダなし）は対象外。
      await expect(apiRequest('POST', '/accounts/login', { body: { accountId: 'alice' } }))
        .rejects.toMatchObject({ status: 401 })
      expect(onUnauthorized).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    }
  })

  it('omits X-Account-Id when not provided', async () => {
    fetchMock.mockResolvedValue(new Response('null', { status: 200 }))
    await apiRequest('GET', '/whatever')
    const init = fetchMock.mock.calls[0][1] as RequestInit
    const headers = new Headers(init.headers)
    expect(headers.get('X-Account-Id')).toBeNull()
  })

  it('serializes body as JSON with Content-Type', async () => {
    fetchMock.mockResolvedValue(new Response('null', { status: 200 }))
    await apiRequest('POST', '/create', { body: { accountId: 'x' } })
    const init = fetchMock.mock.calls[0][1] as RequestInit
    const headers = new Headers(init.headers)
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(init.body).toBe(JSON.stringify({ accountId: 'x' }))
  })

  it('returns undefined on 204 No Content', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    const result = await apiRequest('PUT', '/void')
    expect(result).toBeUndefined()
  })

  it('throws ApiError carrying status and body on non-2xx', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 409 }))
    await expect(apiRequest('POST', '/dup')).rejects.toMatchObject({
      status: 409,
      body: 'boom',
    })
  })

  it('uses a 4xx ProblemDetails title as the Error message while preserving body', async () => {
    const body = JSON.stringify({
      type: 'https://example.test/problems/skill',
      title: '奥義を使えません。',
      status: 400,
    })
    fetchMock.mockResolvedValue(new Response(body, {
      status: 400,
      headers: { 'Content-Type': 'application/problem+json' },
    }))

    await expect(apiRequest('POST', '/skill')).rejects.toMatchObject({
      message: '奥義を使えません。',
      status: 400,
      body,
    })
  })

  it('combines distinct ProblemDetails title and detail after normalizing control whitespace', async () => {
    const body = JSON.stringify({
      title: '入力エラー',
      detail: '  ゲージが\n不足しています。  ',
    })
    fetchMock.mockResolvedValue(new Response(body, { status: 422 }))

    await expect(apiRequest('POST', '/skill')).rejects.toMatchObject({
      message: '入力エラー：ゲージが 不足しています。',
    })
  })

  it.each([
    { name: 'empty body', status: 400, body: '' },
    { name: 'non-JSON body', status: 400, body: '<html>bad request</html>' },
    { name: 'JSON primitive', status: 400, body: '"bad request"' },
    { name: 'wrong field types', status: 400, body: '{"title":42,"detail":true}' },
    { name: 'server ProblemDetails', status: 500, body: '{"title":"内部パス C:/secret"}' },
  ])('falls back to HTTP status for $name', async ({ status, body }) => {
    fetchMock.mockResolvedValue(new Response(body, { status }))

    await expect(apiRequest('GET', '/failure')).rejects.toMatchObject({
      message: `HTTP ${status}`,
      status,
      body,
    })
  })

  it('ApiError is instance of Error', async () => {
    fetchMock.mockResolvedValue(new Response('x', { status: 500 }))
    try {
      await apiRequest('GET', '/')
      expect.fail('should have thrown')
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError)
      expect(e).toBeInstanceOf(Error)
    }
  })
})
