import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FONT_WAIT_MS, holdWindowsForFont } from './fontGate'

/** 届くのを手で決められる、にせの字の置き場。 */
function fakeFonts(loaded: boolean) {
  let arrive = () => {}
  let fail = () => {}
  const load = vi.fn(() => new Promise<FontFace[]>((resolve, reject) => {
    arrive = () => resolve([])
    fail = () => reject(new Error('network'))
  }))
  return { fonts: { check: () => loaded, load }, load, arrive: () => arrive(), fail: () => fail() }
}

describe('字が届くまで窓を出さない', () => {
  const root = document.createElement('div')
  const waiting = () => root.dataset.kvFont === 'wait'
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => {
    vi.useRealTimers()
    delete root.dataset.kvFont
  })

  it('もう届いている時と、字の置き場が無い環境では待たない', () => {
    const ready = fakeFonts(true)
    holdWindowsForFont(root, ready.fonts)
    expect(waiting()).toBe(false)
    expect(ready.load).not.toHaveBeenCalled()
    holdWindowsForFont(root, undefined)
    expect(waiting()).toBe(false)
  })

  it('届いたら開く', async () => {
    const slow = fakeFonts(false)
    holdWindowsForFont(root, slow.fonts)
    expect(waiting()).toBe(true)
    slow.arrive()
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting()).toBe(false)
  })

  it('読み込みに失敗しても開く', async () => {
    const broken = fakeFonts(false)
    holdWindowsForFont(root, broken.fonts)
    broken.fail()
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting()).toBe(false)
  })

  it('いつまでも届かない時は、待つのをやめて開く', async () => {
    holdWindowsForFont(root, fakeFonts(false).fonts)
    await vi.advanceTimersByTimeAsync(FONT_WAIT_MS - 1)
    expect(waiting()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(waiting()).toBe(false)
  })
})
