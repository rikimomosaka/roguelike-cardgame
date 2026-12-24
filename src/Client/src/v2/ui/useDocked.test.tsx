// 上の帯の数は、受け取った物が着いた瞬間に増える（飛んで来る前に増えると、受け取った物と数がつながらない）。
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareFlight, type Dock } from './flight'
import { useDocked } from './useDocked'

let flights: EventTarget[] = []
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** 1 つ飛ばす。返した関数で着く。 */
function fly(dock: Dock) {
  prepareFlight(document.querySelector('img'), 'full')(dock)
  const flight = flights.at(-1)!
  return () => act(() => { flight.dispatchEvent(new Event('finish')) })
}
const watch = (value: number, hold = false) => renderHook(({ value: now, hold: held }) => useDocked('deck', now, held), { initialProps: { value, hold } })

beforeEach(() => {
  vi.useFakeTimers()
  flights = []
  document.body.innerHTML = '<div class="kv-stage"><img src="card.png"><i data-kv-dock="deck"></i><i data-kv-dock="pack"></i></div>'
  Element.prototype.animate = vi.fn(function (this: Element) {
    const end = new EventTarget()
    if (this.classList.contains('kv-flyer')) flights.push(end)
    return end as Animation
  })
})
afterEach(() => {
  document.body.innerHTML = ''
  Reflect.deleteProperty(Element.prototype, 'animate')
  vi.useRealTimers()
})

describe('上の帯の数', () => {
  it('飛んで来る物が着くまで前の数のまま。着いた瞬間に増えて、1 度だけ光る', async () => {
    const { result, rerender } = watch(12)
    expect(result.current).toEqual({ shown: 12, rose: 0 })
    rerender({ value: 13, hold: false })
    const land = fly('deck')
    await pass(400)
    expect(result.current).toEqual({ shown: 12, rose: 0 })
    land()
    expect(result.current).toEqual({ shown: 13, rose: 1 })
    await pass(3000)
    expect(result.current).toEqual({ shown: 13, rose: 1 })
  })

  it('何枚も飛んだ時は、全部着いてから。ほかの置き場へ飛ぶ物は待たない', async () => {
    const { result, rerender } = watch(12)
    rerender({ value: 14, hold: false })
    const [first, second] = [fly('deck'), fly('deck')]
    fly('pack')
    await pass(200)
    first()
    expect(result.current.shown).toBe(12)
    second()
    expect(result.current).toEqual({ shown: 14, rose: 1 })
  })

  it('何も飛ばない時（動き「なし」・整理した時）は、ほとんど待たずに増える', async () => {
    const { result, rerender } = watch(3)
    rerender({ value: 5, hold: false })
    await pass(100)
    expect(result.current).toEqual({ shown: 5, rose: 1 })
  })

  it('減った時はすぐ。光らせない', () => {
    const { result, rerender } = watch(12)
    rerender({ value: 11, hold: false })
    expect(result.current).toEqual({ shown: 11, rose: 0 })
  })

  it('画面の中央で見せている間は増やさず、見せ終えて飛んで入った時に増やす', async () => {
    const { result, rerender } = watch(12)
    rerender({ value: 13, hold: true })
    await pass(4000)
    expect(result.current.shown).toBe(12)
    const land = fly('deck')
    rerender({ value: 13, hold: false })
    await pass(300)
    expect(result.current.shown).toBe(12)
    land()
    expect(result.current).toEqual({ shown: 13, rose: 1 })
  })

  it('着いた知らせが来なくても、増えないままにはしない', async () => {
    const { result, rerender } = watch(12)
    rerender({ value: 13, hold: false })
    const land = fly('deck')
    await pass(1500)
    expect(result.current.shown).toBe(12)
    await pass(400)
    expect(result.current).toEqual({ shown: 13, rose: 1 })
    land()
    expect(result.current).toEqual({ shown: 13, rose: 1 })
  })

  it('飛んでいる間にまた増えたら、最後の数を、着いてから出す', async () => {
    const { result, rerender } = watch(12)
    rerender({ value: 13, hold: false })
    const land = fly('deck')
    await pass(200)
    rerender({ value: 14, hold: false })
    const next = fly('deck')
    await pass(200)
    land()
    expect(result.current.shown).toBe(12)
    next()
    expect(result.current.shown).toBe(14)
  })
})
