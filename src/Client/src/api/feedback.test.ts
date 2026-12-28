// 「感想を送る」の接続点: 送る中身と、受け取った・断られたの見分け方が、サーバーとの約束のとおりか。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILD_STAMP } from '../buildStamp'
import { fetchFeedbackLink, isFeedbackTooSoon, sendFeedback } from './feedback'

const { state } = vi.hoisted(() => ({ state: { publicPlay: false } }))
vi.mock('../publicPlay', () => ({ publicPlay: () => state.publicPlay }))

const fetchMock = vi.fn()
const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' } })
const note = { text: '  盾の数字が見やすい。  ', screen: 'battle', room: true }

beforeEach(() => {
  state.publicPlay = false
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('「感想を送る」の接続点', () => {
  it('合図（feedbackEnabled）があれば送れる。無ければ、開発サーバーでは画面だけ、配る版では出さない', async () => {
    fetchMock.mockImplementation(async () => reply(200, { maxMembers: 1, feedbackEnabled: true }))
    expect(await fetchFeedbackLink()).toBe('connected')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/catalog/party')
    fetchMock.mockImplementation(async () => reply(200, { maxMembers: 1 }))
    expect(await fetchFeedbackLink()).toBe('preview')
    state.publicPlay = true
    expect(await fetchFeedbackLink()).toBe('hidden')
    fetchMock.mockRejectedValue(new Error('届かない'))
    expect(await fetchFeedbackLink()).toBe('hidden')
  })

  it('POST /feedback へ、前後の空白を除いた文・版の印・画面・ルームかを送る。{ ok: true } が返れば、受け取られた', async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: true }))
    await expect(sendFeedback('aki', note)).resolves.toBeUndefined()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/feedback')
    expect(init.method).toBe('POST')
    expect(init.headers['X-Account-Id']).toBe('aki')
    expect(JSON.parse(init.body)).toEqual({ text: '盾の数字が見やすい。', build: BUILD_STAMP, screen: 'battle', room: true })
  })

  it('200 でも { ok: true } でなければ、受け取られたことにしない', async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: false }))
    await expect(sendFeedback('aki', note)).rejects.toThrow('サーバーが受け取ったと答えませんでした。')
    fetchMock.mockResolvedValue(reply(204))
    await expect(sendFeedback('aki', note)).rejects.toThrow('サーバーが受け取ったと答えませんでした。')
  })

  it('断られた時（400・429）は、ProblemDetails の title が、そのまま訳になる。続けて送りすぎ（429）は見分けられる', async () => {
    fetchMock.mockResolvedValue(reply(400, { title: '感想は1000字までです。', status: 400 }))
    const invalid = await sendFeedback('aki', note).catch((error: unknown) => error)
    expect(invalid).toBeInstanceOf(Error)
    expect((invalid as Error).message).toBe('感想は1000字までです。')
    expect(isFeedbackTooSoon(invalid)).toBe(false)

    fetchMock.mockResolvedValue(reply(429, { title: '続けて送れるのは、1分に1回までです。', status: 429 }))
    const tooSoon = await sendFeedback('aki', note).catch((error: unknown) => error)
    expect((tooSoon as Error).message).toBe('続けて送れるのは、1分に1回までです。')
    expect(isFeedbackTooSoon(tooSoon)).toBe(true)
  })

  it('サーバーの中の失敗（5xx）は、中の事情を出さない', async () => {
    fetchMock.mockResolvedValue(reply(500, { title: 'NullReferenceException at …', status: 500 }))
    const failed = await sendFeedback('aki', note).catch((error: unknown) => error)
    expect((failed as Error).message).toBe('HTTP 500')
    expect(isFeedbackTooSoon(failed)).toBe(false)
  })
})
