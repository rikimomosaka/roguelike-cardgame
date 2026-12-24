// 次の窓を開くのは、受け取った物が上の帯へ飛び終えてから（金貨が飛ぶ所を、窓で隠さない）。
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLanded } from './useLanded'

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** 飛んでいる物を 1 つ、画面に置く。返した関数で着く。 */
function fly() {
  const flyer = document.createElement('div')
  flyer.className = 'kv-flyer'
  document.body.append(flyer)
  return () => flyer.remove()
}
const watch = (first: boolean) => renderHook(({ wanted }) => useLanded(wanted), { initialProps: { wanted: first } })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('飛び終えてから', () => {
  it('何も飛ばなければ、ほとんど待たずに開く', async () => {
    const { result } = watch(true)
    expect(result.current).toBe(false)
    await pass(100)
    expect(result.current).toBe(true)
  })

  it('少し遅れて飛び立った物も待つ。最後の 1 つが着いて、ひと呼吸置いてから開く', async () => {
    const { result } = watch(true)
    await pass(40)
    const [first, last] = [fly(), fly()]
    await pass(700)
    first()
    await pass(300)
    expect(result.current).toBe(false)
    last()
    await pass(120)
    expect(result.current).toBe(false)
    await pass(300)
    expect(result.current).toBe(true)
  })

  it('何かの都合で着かない物があっても、開かないままにはしない', async () => {
    fly()
    const { result } = watch(true)
    await pass(2000)
    expect(result.current).toBe(false)
    await pass(1000)
    expect(result.current).toBe(true)
  })

  it('用が済んだら閉じ、次の時は、また待つ所から始める', async () => {
    const { result, rerender } = watch(true)
    await pass(100)
    rerender({ wanted: false })
    expect(result.current).toBe(false)
    const land = fly()
    rerender({ wanted: true })
    await pass(400)
    expect(result.current).toBe(false)
    land()
    await pass(300)
    expect(result.current).toBe(true)
  })
})
