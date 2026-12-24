// 景色と、その中に立っている物が、同じだけずれること。
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Ground } from './Ground'
import { driftOf, ground } from './drift'
import { cropOf, placeOf, type PlaceId } from './places'

const NONE = { x: 0, y: 0 }
const STAGE = { width: 1280, height: 720 }

describe('地面に立っている物', () => {
  afterEach(() => { cleanup(); ground.move(NONE) })
  const nodes = () => [...document.querySelectorAll<HTMLElement>('.kv-ground')]

  it('景色がずれると、立っている物は全部、同じだけずれる。後から来た物も、その時のずれから始まる', () => {
    render(<><Ground>人</Ground><Ground>足元の光</Ground><p>窓</p></>)
    ground.move({ x: -6, y: 2.5 })
    expect(nodes().map(node => node.style.translate)).toEqual(['-6px 2.5px', '-6px 2.5px'])
    render(<Ground>呼んだ仲間</Ground>)
    expect(nodes().map(node => node.style.translate)).toEqual(['-6px 2.5px', '-6px 2.5px', '-6px 2.5px'])
    ground.move(NONE)
    expect(new Set(nodes().map(node => node.style.translate))).toEqual(new Set(['0px 0px']))
  })

  it('画面を離れると、立っている物はいなくなる', () => {
    expect(ground.peopled()).toBe(false)
    const { unmount } = render(<Ground>人</Ground>)
    const [node] = nodes()
    ground.move({ x: 4, y: 0 })
    expect(ground.peopled()).toBe(true)
    unmount()
    expect(ground.peopled()).toBe(false)
    expect(node.style.translate).toBe('')
  })

  it('画面の点から、その下に立っている物の座標が分かる', () => {
    ground.move({ x: 8, y: -3 })
    expect(ground.under({ x: 100, y: 50 })).toEqual({ x: 92, y: 53 })
  })
})

describe('景色のずれ', () => {
  const event = (id: PlaceId) => ({ place: placeOf(id), width: 480, height: 320 })
  const field = (id: PlaceId) => ({ place: placeOf(id), width: 640, height: 360 })

  it('カーソルと反対へ、少しだけずれる。真ん中にいて揺れてもいなければ、ずれない', () => {
    expect(driftOf([field('field1')], STAGE, NONE, NONE)).toEqual(NONE)
    const right = driftOf([field('field1')], STAGE, { x: 0.5, y: 0 }, NONE)
    expect(right.x).toBeLessThan(-10)
    expect(right.x).toBeGreaterThan(-20)
    expect(driftOf([field('field1')], STAGE, { x: -0.5, y: 0 }, NONE).x).toBeCloseTo(-right.x)
    // 寄った絵でも、同じ幅だけ動く。
    expect(driftOf([event('cleared')], STAGE, { x: -0.25, y: 0 }, NONE).x).toBeCloseTo(-right.x / 2)
  })

  it('大きく揺れても、映っているどの絵の端も出ない', () => {
    for (const stage of [STAGE, { width: 1584, height: 720 }, { width: 1280, height: 960 }]) {
      for (const shown of [[event('camp')], [event('cleared')], [event('fallen')], [field('boss3'), event('hero:striker_cain')], [event('title'), field('field1')]]) {
        for (const jolt of [{ x: 90, y: 90 }, { x: -90, y: -90 }]) {
          const { x, y } = driftOf(shown, stage, { x: 0.5, y: -0.5 }, jolt)
          for (const art of shown) {
            const rest = cropOf(art.place, art, stage)
            const [left, top] = [rest.x - x / rest.scale, rest.y - y / rest.scale]
            expect(left).toBeGreaterThanOrEqual(-1e-6)
            expect(top).toBeGreaterThanOrEqual(-1e-6)
            expect(left + rest.width).toBeLessThanOrEqual(art.width + 1e-6)
            expect(top + rest.height).toBeLessThanOrEqual(art.height + 1e-6)
          }
        }
      }
    }
  })

  it('人がいる時は、画面のドットの刻みでずれる', () => {
    const { x, y } = driftOf([event('camp')], STAGE, { x: 0.31, y: 0.17 }, { x: 1.234, y: 0.4 }, 0.8)
    expect(Number.isInteger(+(x * 0.8).toFixed(6))).toBe(true)
    expect(Number.isInteger(+(y * 0.8).toFixed(6))).toBe(true)
  })
})
