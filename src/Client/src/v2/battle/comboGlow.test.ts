// 虹色の字とオーラの打ち方。縁は夜色のまま残り、色は時刻だけで決まり、オーラは字の近くにだけ出ること。
import { describe, expect, it } from 'vitest'
import { NIGHT, type Field } from '../fx/plot'
import { DIGIT_HEIGHT, textDots } from '../ui/pixelDigits'
import { glowShape, paintGlow, paintRainbow } from './comboGlow'

const field = (width: number, height: number): Field => ({ width, height, out: new Uint32Array(width * height) })
const spot = (text: string, dot = 7) => ({ dots: textDots(text), dot, left: 0, top: 0 })

describe('虹色の字', () => {
  const letters = (text: string, ms: number) => {
    const at = spot(text)
    const made = field(at.dots.width, DIGIT_HEIGHT)
    paintRainbow(made, at, ms)
    return { made, cells: at.dots.cells }
  }

  it('字は虹の色、縁は夜色で、ほかは透きとおったまま（明るい景色でも暗い景色でも読める）', () => {
    const { made, cells } = letters('10', 0)
    cells.forEach((cell, i) => {
      if (cell === 0) expect(made.out[i]).toBe(0)
      else if (cell === 1) expect(made.out[i]).toBe(NIGHT)
      else expect([0, NIGHT]).not.toContain(made.out[i])
    })
    expect(new Set(made.out).size).toBeGreaterThan(8)
  })

  it('時刻が同じなら同じ絵で、進めば色が流れる', () => {
    const [now, again, later] = [0, 0, 400].map(ms => [...letters('5', ms).made.out])
    expect(again).toEqual(now)
    expect(later).not.toEqual(now)
  })
})

describe('字のまわりのオーラ', () => {
  const glow = (power: number, ms: number, text = '7') => {
    const at = spot(text)
    const shape = glowShape([at], at.dots.width * at.dot, DIGIT_HEIGHT * at.dot)
    const made = field(shape.width, shape.height)
    paintGlow(made, shape, { power, ms, pop: 0 })
    return { made, shape, lit: [...made.out].filter(color => color !== 0).length }
  }

  it('段が上がるほど、広く、濃くなる', () => {
    const lit = [0.5, 0.75, 1].map(power => glow(power, 0).lit)
    expect(lit[0]).toBeGreaterThan(100)
    expect(lit).toEqual([...lit].sort((a, b) => a - b))
    expect(new Set(lit).size).toBe(3)
  })

  it('絵の端までは届かない（四角く切れて見えない）', () => {
    for (const ms of [0, 90, 400, 777, 1500]) {
      const { made: { out, width, height } } = glow(1, ms, '88')
      const edge = [...out].filter((color, i) => color !== 0 && (i % width === 0 || i % width === width - 1 || i < width || i >= width * (height - 1)))
      expect(edge).toEqual([])
    }
  })

  it('字の形に沿って出る（字から遠いほど、まばら）', () => {
    const { made, shape } = glow(1, 0)
    const share = (from: number, to: number) => {
      const near = [...shape.far.keys()].filter(i => shape.far[i] > from && shape.far[i] <= to)
      return near.filter(i => made.out[i] !== 0).length / near.length
    }
    expect(share(0, 3)).toBeGreaterThan(share(5, 8))
    expect(share(5, 8)).toBeGreaterThan(share(11, 14))
  })
})
