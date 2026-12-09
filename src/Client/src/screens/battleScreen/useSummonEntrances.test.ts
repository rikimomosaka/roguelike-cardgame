import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SUMMON_ENTRANCE_MS, useSummonEntrances } from './useSummonEntrances'

describe('useSummonEntrances', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const entering = (result: { current: ReadonlySet<string> }) => [...result.current].sort()

  it('戦闘の最初から場にいる人には演出を付けない', () => {
    const { result } = renderHook(({ ids }) => useSummonEntrances(ids), {
      initialProps: { ids: ['hero', 'enemy-1'] },
    })
    expect(entering(result)).toEqual([])
  })

  it('戦闘の状態がまだ届いていない間（誰もいない）は数えず、届いた時の人たちを最初からいた人とする', () => {
    const { result, rerender } = renderHook(({ ids }) => useSummonEntrances(ids), {
      initialProps: { ids: [] as string[] },
    })
    rerender({ ids: ['hero', 'enemy-1'] })
    expect(entering(result)).toEqual([])
  })

  it('後から場に出た人にだけ演出を付け、時間が過ぎたら外す', () => {
    const { result, rerender } = renderHook(({ ids }) => useSummonEntrances(ids), {
      initialProps: { ids: ['hero', 'enemy-1'] },
    })
    rerender({ ids: ['hero', 'enemy-1', 'unit-1'] })
    expect(entering(result)).toEqual(['unit-1'])
    act(() => { vi.advanceTimersByTime(SUMMON_ENTRANCE_MS - 1) })
    expect(entering(result)).toEqual(['unit-1'])
    act(() => { vi.advanceTimersByTime(1) })
    expect(entering(result)).toEqual([])
  })

  it('一度出た人が画面から消えて戻っても（行動の再生など）、もう一度は付けない', () => {
    const { result, rerender } = renderHook(({ ids }) => useSummonEntrances(ids), {
      initialProps: { ids: ['hero'] },
    })
    rerender({ ids: ['hero', 'unit-1'] })
    act(() => { vi.advanceTimersByTime(SUMMON_ENTRANCE_MS) })
    rerender({ ids: ['hero'] })
    rerender({ ids: ['hero', 'unit-1'] })
    expect(entering(result)).toEqual([])
  })
})
