// 画面が落ちた時の 1 行の知らせ: 入れた時だけ・ログイン中だけ・受け付けるサーバーにだけ、同じ物は 1 回、1 ページ 5 件まで。決して投げない。
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { CrashNote, FeedbackLink } from './api/feedback'
import { CRASH_REPORTS_PER_PAGE, crashHead, installCrashReporter, reportCrash, setCrashScreen } from './crashReport'

type Send = Mock<(accountId: string, note: CrashNote) => Promise<void>>

let stop: (() => void) | null = null
const flush = () => new Promise(resolve => setTimeout(resolve, 0))
/** 聞く人がいない時に流した例外を、Vitest が「捕まえていない例外」として数えないようにする。 */
function dispatchQuietly(event: Event) {
  const quiet = (seen: Event) => seen.preventDefault()
  window.addEventListener('error', quiet)
  try { window.dispatchEvent(event) } finally { window.removeEventListener('error', quiet) }
}

function install(over: { account?: string | null; link?: FeedbackLink; send?: Send } = {}) {
  const send: Send = over.send ?? vi.fn<(accountId: string, note: CrashNote) => Promise<void>>().mockResolvedValue(undefined)
  const link = vi.fn<() => Promise<FeedbackLink>>().mockResolvedValue(over.link ?? 'connected')
  stop = installCrashReporter({ readAccountId: () => over.account === undefined ? 'aki' : over.account, send, link })
  return { send, link }
}

afterEach(() => {
  stop?.()
  stop = null
  setCrashScreen(null)
  vi.restoreAllMocks()
})

describe('例外の頭の 1 行', () => {
  it('名前と文と、いちばん上の関数の名前だけ。呼び出しの並びの残り・URL は入れない', () => {
    const error = new TypeError('cards is undefined\n  at https://example.com/a.js?token=secret')
    error.stack = 'TypeError: cards is undefined\n    at HandRow (https://example.com/assets/v2.js?v=1:10:20)\n    at renderWithHooks (https://example.com/react.js:1:1)'
    const head = crashHead(error)
    expect(head).toBe('TypeError: cards is undefined at (URL) @HandRow')
    expect(head).not.toMatch(/token|example|renderWithHooks|\n/)
    const firefox = new Error('x')
    firefox.stack = 'useHand@http://localhost/a.js:1:2\n@http://localhost/b.js:3:4'
    expect(crashHead(firefox)).toBe('Error: x @useHand')
    expect(crashHead('文字だけ\tの例外')).toBe('文字だけ の例外')
    const long = crashHead(new Error('y'.repeat(500)))
    expect(long).toHaveLength(161)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('落ちた知らせ', () => {
  it('入れていない時（テストの既定）は、何もしない（送る道も問い合わせも使わない）', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    reportCrash(new Error('入れていない'))
    dispatchQuietly(new ErrorEvent('error', { error: new Error('入れていない'), message: '入れていない', cancelable: true }))
    await flush()
    expect(fetchMock).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('受け皿や window の例外を、版の印の付く送り口へ、今の画面と一緒に 1 行送る', async () => {
    const { send } = install()
    setCrashScreen('battle')
    reportCrash(new RangeError('bad index'))
    await flush()
    expect(send).toHaveBeenCalledExactlyOnceWith('aki', { text: expect.stringMatching(/^RangeError: bad index/), screen: 'battle' })

    window.dispatchEvent(new ErrorEvent('error', { error: new Error('押した時に落ちた'), message: '押した時に落ちた' }))
    const rejection = new Event('unhandledrejection') as PromiseRejectionEvent
    Object.defineProperty(rejection, 'reason', { value: new Error('通信の中で落ちた') })
    window.dispatchEvent(rejection)
    await flush()
    expect(send.mock.calls.map(call => call[1].text)).toEqual([
      expect.stringMatching(/^RangeError: bad index/), expect.stringMatching(/^Error: 押した時に落ちた/), expect.stringMatching(/^Error: 通信の中で落ちた/),
    ])
  })

  it('画面の呼び名が分からない・形が合わない時は unknown', async () => {
    const { send } = install()
    setCrashScreen('<script>')
    reportCrash(new Error('a'))
    await flush()
    expect(send.mock.calls[0][1].screen).toBe('unknown')
  })

  it('同じ頭の例外は 1 回だけ。1 ページで送るのは 5 件まで', async () => {
    const { send } = install()
    const same = () => { const error = new Error('同じ'); error.stack = ''; return error }
    for (let i = 0; i < 3; i++) reportCrash(same())
    for (let i = 0; i < 10; i++) reportCrash(new Error(`違う ${i}`))
    await flush()
    expect(send).toHaveBeenCalledTimes(CRASH_REPORTS_PER_PAGE)
    expect(send.mock.calls.filter(call => call[1].text === 'Error: 同じ')).toHaveLength(1)
  })

  it('ログインしていない時・サーバーが受け付けない時は送らない（問い合わせも 1 回だけ）', async () => {
    const first = install({ account: null })
    reportCrash(new Error('ログイン前'))
    await flush()
    expect(first.send).not.toHaveBeenCalled()
    expect(first.link).not.toHaveBeenCalled()
    stop?.()

    for (const link of ['preview', 'hidden'] as const) {
      const next = install({ link })
      reportCrash(new Error('一つ目'))
      reportCrash(new Error('二つ目'))
      await flush()
      expect(next.send).not.toHaveBeenCalled()
      expect(next.link).toHaveBeenCalledTimes(1)
      stop?.()
    }
  })

  it('ブラウザーの手がかりの無い知らせ（別のサイトの例外・ResizeObserver）は送らない', async () => {
    const { send } = install()
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }))
    await flush()
    expect(send).not.toHaveBeenCalled()
  })

  it('送れなくても・アカウントを読めなくても・例外が変な物でも、投げない。送り直さない', async () => {
    const send: Send = vi.fn<(accountId: string, note: CrashNote) => Promise<void>>().mockRejectedValue(new Error('届かない'))
    install({ send })
    expect(() => reportCrash(new Error('届かない時'))).not.toThrow()
    await flush()
    expect(send).toHaveBeenCalledTimes(1)
    await flush()
    expect(send).toHaveBeenCalledTimes(1)
    stop?.()

    stop = installCrashReporter({ readAccountId: () => { throw new Error('読めない') } })
    expect(() => reportCrash(new Error('a'))).not.toThrow()
    const odd = { toString() { throw new Error('文字にできない') } }
    install()
    expect(() => reportCrash(odd)).not.toThrow()
    await flush()
  })

  it('止めた後は、window の例外を聞かない', async () => {
    const { send } = install()
    stop?.()
    stop = null
    dispatchQuietly(new ErrorEvent('error', { error: new Error('止めた後'), message: '止めた後', cancelable: true }))
    await flush()
    expect(send).not.toHaveBeenCalled()
  })
})
