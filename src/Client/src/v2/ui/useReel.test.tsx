// くじの目の回り方。止まる前ほどゆっくり送り、止まった後は 1 つも送らない。
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reelStep, useReel } from './useReel'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

describe('くじの目', () => {
  it('次の目までの間は、進むほど長くなる。範囲の外では、端の長さのまま', () => {
    const steps = Array.from({ length: 21 }, (_, i) => reelStep(i / 20))
    expect(steps).toEqual([...steps].sort((a, b) => a - b))
    expect(steps[20]).toBeGreaterThan(steps[0] * 3)
    expect(reelStep(-1)).toBe(steps[0])
    expect(reelStep(9)).toBe(steps[20])
  })

  it('回している間だけ目を送り、送るたびに知らせる。はじめの方が速い', () => {
    const onTick = vi.fn()
    const { result, rerender } = renderHook(({ run }) => useReel(run, 1000, onTick), { initialProps: { run: null as string | null } })
    wait(2000)
    expect(result.current).toBe(0)

    rerender({ run: 'cost' })
    wait(400)
    const early = onTick.mock.calls.length
    wait(400)
    const late = onTick.mock.calls.length - early
    expect(early).toBeGreaterThan(late)
    expect(late).toBeGreaterThan(1)
    expect(result.current).toBe(early + late)

    rerender({ run: null })
    wait(3000)
    expect(onTick).toHaveBeenCalledTimes(early + late)
  })

  it('いちばん新しい知らせ先を呼ぶ（描き直しても、回し直さない）', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(({ onTick }) => useReel('rarity', 1000, onTick), { initialProps: { onTick: first } })
    wait(200)
    const before = first.mock.calls.length
    expect(before).toBeGreaterThan(0)
    rerender({ onTick: second })
    wait(200)
    expect(first).toHaveBeenCalledTimes(before)
    expect(second.mock.calls.length).toBeGreaterThan(0)
  })
})
