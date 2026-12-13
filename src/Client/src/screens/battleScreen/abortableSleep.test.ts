import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sleepUntilAborted } from './abortableSleep'

// 打ち切りの合図で早く終わる待ち（ほかの人の行動の再生を、自分の操作で打ち切る時に使う）。

describe('sleepUntilAborted', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  async function settled(promise: Promise<void>): Promise<boolean> {
    let done = false
    void promise.then(() => { done = true })
    await Promise.resolve()
    await Promise.resolve()
    return done
  }

  it('合図が無ければ、時間どおりに終わる', async () => {
    const wait = sleepUntilAborted(300)
    await vi.advanceTimersByTimeAsync(299)
    expect(await settled(wait)).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await settled(wait)).toBe(true)
  })

  it('合図が来たら、時間を待たずに終わる', async () => {
    const controller = new AbortController()
    const wait = sleepUntilAborted(300, controller.signal)
    await vi.advanceTimersByTimeAsync(50)
    expect(await settled(wait)).toBe(false)
    controller.abort()
    expect(await settled(wait)).toBe(true)
  })

  it('もう合図が出ていれば、すぐ終わる', async () => {
    const controller = new AbortController()
    controller.abort()
    expect(await settled(sleepUntilAborted(300, controller.signal))).toBe(true)
  })

  it('合図が来なければ、合図つきでも時間どおりに終わる', async () => {
    const wait = sleepUntilAborted(300, new AbortController().signal)
    await vi.advanceTimersByTimeAsync(300)
    expect(await settled(wait)).toBe(true)
  })
})
