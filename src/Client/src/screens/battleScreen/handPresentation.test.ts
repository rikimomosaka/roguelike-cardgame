import { describe, expect, it } from 'vitest'
import { cardFlightMs, handLayout } from './handPresentation'

describe('手札の配置と使用演出', () => {
  it('金縁では5枚を124px間隔に並べ、多いときも両端の傾きと広がりを抑える', () => {
    expect(handLayout(0, 'gilded')).toEqual([])
    expect(handLayout(1, 'gilded')).toEqual([{ x: 0, y: 0, r: 0 }])
    expect(handLayout(5, 'gilded').map(slot => slot.x)).toEqual([-248, -124, 0, 124, 248])
    for (const count of [2, 5, 6, 10, 20]) {
      const slots = handLayout(count, 'gilded')
      for (const [i, slot] of slots.entries()) {
        expect(Math.abs(slot.x)).toBeLessThanOrEqual(260)
        expect(Math.abs(slot.r)).toBeLessThanOrEqual(3)
        expect(slot.y).toBeLessThanOrEqual(5)
        if (i > 0) expect(slot.x).toBeGreaterThan(slots[i - 1].x)
      }
    }
  })

  it('従来の扇形と所要時間を復元できる', () => {
    expect(handLayout(5, 'classic')[0]).toEqual({ x: -120, y: 12, r: -14 })
    expect(cardFlightMs('classic', 'full', 'discard')).toEqual({ center: 360, leave: 420 })
    expect(cardFlightMs('classic', 'full', 'exhaust')).toEqual({ center: 360, leave: 460 })
    expect(cardFlightMs('classic', 'reduced', 'discard')).toEqual({ center: 173, leave: 202 })
  })

  it('金縁の移動は軽減・停止にも追従する', () => {
    expect(cardFlightMs('gilded', 'full', 'discard')).toEqual({ center: 180, leave: 180 })
    expect(cardFlightMs('gilded', 'full', 'exhaust')).toEqual({ center: 180, leave: 220 })
    expect(cardFlightMs('gilded', 'reduced', 'exhaust')).toEqual({ center: 86, leave: 106 })
    expect(cardFlightMs('gilded', 'off', 'discard')).toEqual({ center: 0, leave: 0 })
  })
})
