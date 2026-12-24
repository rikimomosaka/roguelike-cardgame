// なぞりの決まり: 近くから始められること、線で見ること（速く払って、両端が的の外でも拾う）。
import { describe, expect, it } from 'vitest'
import { canStart, passOn, sideways, SWIPE, within, type Pass } from './swipe'

const rect = { left: 100, top: 100, width: 200, height: 300 }

describe('なぞり', () => {
  it('的の短い辺の半分まで外から、始められる', () => {
    const room = 200 * SWIPE.around
    for (const at of [{ x: 200, y: 250 }, { x: 100 - room, y: 250 }, { x: 300 + room, y: 250 }, { x: 200, y: 100 - room }, { x: 200, y: 400 + room }]) expect(canStart(rect, at)).toBe(true)
    for (const at of [{ x: 99 - room, y: 250 }, { x: 301 + room, y: 250 }, { x: 200, y: 99 - room }, { x: 200, y: 401 + room }]) expect(canStart(rect, at)).toBe(false)
  })

  it('両端が的の外でも、線が上を通れば、入った点と出た点が分かる', () => {
    expect(within(rect, { x: 0, y: 200 }, { x: 400, y: 200 })).toEqual({ from: { x: 100, y: 200 }, to: { x: 300, y: 200 } })
    expect(within(rect, { x: 400, y: 200 }, { x: 0, y: 200 })).toEqual({ from: { x: 300, y: 200 }, to: { x: 100, y: 200 } })
    expect(within(rect, { x: 150, y: 200 }, { x: 180, y: 260 })).toEqual({ from: { x: 150, y: 200 }, to: { x: 180, y: 260 } })
    // 通らない線・動かない点。
    expect(within(rect, { x: 0, y: 50 }, { x: 400, y: 50 })).toBeNull()
    expect(within(rect, { x: 0, y: 200 }, { x: 90, y: 200 })).toBeNull()
    expect(within(rect, { x: 50, y: 50 }, { x: 50, y: 50 })).toBeNull()
    expect(within(rect, { x: 150, y: 150 }, { x: 150, y: 150 })).toEqual({ from: { x: 150, y: 150 }, to: { x: 150, y: 150 } })
  })

  it('細かく届いても、1 度に届いても、通った長さは同じ', () => {
    const walk = (xs: readonly number[]) => xs.slice(1).reduce<Pass | undefined>((pass, x, index) => passOn(pass, rect, { x: xs[index], y: 200 }, { x, y: 200 }), undefined)
    expect(walk([0, 260])).toEqual({ enter: 100, at: 260, near: 100, far: 260 })
    expect(walk([0, 60, 120, 125, 200, 260])).toEqual({ enter: 100, at: 260, near: 100, far: 260 })
    // 戻った時も、通った所は減らない。
    expect(walk([0, 260, 140])).toEqual({ enter: 100, at: 140, near: 100, far: 260 })
    expect(walk([0, 90])).toBeUndefined()
  })

  it('縦に動かした時は、横に払ったことにしない', () => {
    expect(sideways({ x: 0, y: 0 }, { x: 40, y: 39 })).toBe(true)
    expect(sideways({ x: 0, y: 0 }, { x: -40, y: 41 })).toBe(false)
  })
})
