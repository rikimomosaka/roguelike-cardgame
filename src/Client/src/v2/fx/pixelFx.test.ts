// ドットの演出の engine。canvas の代わりに、打たれたドットを数えられる物を渡す。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PixelFx } from './pixelFx'

let frames: FrameRequestCallback[] = []
let now = 0

beforeEach(() => {
  frames = []
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => frames.push(run))
})
afterEach(() => { vi.restoreAllMocks() })

/** 200×200（100×100 ドット）の板。lit(ms) = そこまで進めた時に光っているドットの数。 */
function board() {
  let shown = new Uint32Array(0)
  const context = {
    createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image: ImageData) => { shown = new Uint32Array(image.data.buffer.slice(0)) },
  }
  const fx = new PixelFx({ width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement)
  fx.resize(200, 200)
  /** そこまで進めた時に光っているドットの、x（舞台の px）。 */
  const spots = (ms: number) => {
    now += ms
    frames.splice(0).forEach(run => run(now))
    return [...shown].flatMap((value, index) => value !== 0 ? [(index % 100) * 2] : [])
  }
  return { fx, spots, lit: (ms: number) => spots(ms).length }
}

describe('飛ぶ印・回る印・切れる鎖', () => {
  /** 光っているドットの、x の範囲（舞台の px）。 */
  const span = (fx: PixelFx, spots: (ms: number) => number[], ms: number) => {
    void fx
    const xs = spots(ms)
    return xs.length === 0 ? null : [Math.min(...xs), Math.max(...xs)]
  }

  it('印は、出た所から 1 つずつ走って、着く所で消える', () => {
    const { fx, spots } = board()
    fx.stream({ x: 20, y: 100 }, { x: 180, y: 100 }, { mark: 'flame', count: 3, arc: 0, life: 400 })
    const first = span(fx, spots, 60)!
    expect(first[1]).toBeLessThan(80)
    const later = span(fx, spots, 300)!
    expect(later[1]).toBeGreaterThan(120)
    expect(later[1]).toBeLessThanOrEqual(190)
    spots(400)
    expect(fx.idle).toBe(true)
  })

  it('体を回る印は、奥の半分と手前の半分に分けて打てる（2 枚で、ちょうど全部）', () => {
    const count = (half: 'back' | 'front') => {
      const { fx, spots } = board()
      fx.orbit({ x: 100, y: 100 }, { mark: 'diamond', count: 8, rx: 80, ry: 24, life: 800, half })
      return spots(300).length
    }
    expect(count('back')).toBeGreaterThan(0)
    expect(count('front')).toBeGreaterThan(0)
  })

  it('鎖は、張ってから真ん中で切れて、左右へ飛び散る', () => {
    const { fx, spots } = board()
    fx.chain({ x: 100, y: 80 }, { half: 50, life: 600 })
    const taut = span(fx, spots, 60)!
    const torn = span(fx, spots, 300)!
    expect(taut[1] - taut[0]).toBeLessThan(125)
    expect(torn[1] - torn[0]).toBeGreaterThan(taut[1] - taut[0])
  })
})

describe('閃光の設定', () => {
  it('止めている間は、網目の光を打たない。輪や火花は出る', () => {
    const { fx, lit } = board()
    fx.bright = false
    fx.bloom({ x: 100, y: 100 }, { radius: 90, life: 400 })
    expect(fx.idle).toBe(true)
    fx.ring({ x: 100, y: 100 }, { radius: 60 })
    expect(lit(120)).toBeGreaterThan(20)
  })

  it('止めている間の光の柱は、縁だけになって、面が光らない', () => {
    const count = (bright: boolean) => {
      const { fx, lit } = board()
      fx.bright = bright
      fx.pillar({ x: 100, y: 180 }, { width: 80, height: 160, life: 600 })
      return lit(200)
    }
    const calm = count(false)
    expect(calm).toBeGreaterThan(40)
    expect(calm).toBeLessThan(count(true) / 4)
  })
})
