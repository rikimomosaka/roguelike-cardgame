// 位相の気配・後光・槌・舞う印の、打ち方の計算。どれも、絵の外へ打たない・時刻だけで決まる・体を隠さない、を守る。
import { describe, expect, it } from 'vitest'
import { AURA_DOWN, AURA_UP, paintAura, type AuraLayer, type AuraPhase } from './auraPaint'
import { bandCenter, bandWindow, paintCharge, paintDrift, type Band } from './bandPaint'

import { paintHalo } from './haloPaint'
import { HAMMER_HIT, hammerTurn, paintHammer } from './hammerPaint'
import { MARKS, plotMark, type Mark } from './marks'
import { TONE, type Field } from './plot'

const field = (width: number, height: number): Field => ({ width, height, out: new Uint32Array(width * height) })
const painted = ({ width, out }: Field) => [...out].flatMap((color, i) => color ? [{ x: i % width, y: Math.floor(i / width), color }] : [])
const middle = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

describe('位相の気配（足元の光）', () => {
  const width = 120
  const height = AURA_UP + AURA_DOWN
  const paint = (phase: AuraPhase, layer: AuraLayer, ms: number) => {
    const at = field(width, height)
    paintAura(at, { phase, layer, half: 34, ms })
    return painted(at)
  }

  it('静は青、動は赤だけで打つ', () => {
    for (const [phase, tone] of [['calm', 'azure'], ['motion', 'scarlet']] as const) {
      const colors = new Set([0, 400, 900, 1700].flatMap(ms => (['back', 'front'] as const).flatMap(layer => paint(phase, layer, ms))).map(({ color }) => color))
      expect([...colors].every(color => (TONE[tone] as readonly number[]).includes(color))).toBe(true)
    }
  })

  it('手前の分は足元だけに打つ（体を隠さない）。奥の分は、上まで昇る', () => {
    for (const phase of ['calm', 'motion'] as const) {
      for (const ms of [0, 333, 1250, 2600]) {
        const front = paint(phase, 'front', ms)
        expect(front.length).toBeGreaterThan(20)
        // 水面の輪は手前の半分だけ。炎は、くるぶしの高さまで。
        expect(Math.min(...front.map(({ y }) => y))).toBeGreaterThanOrEqual(phase === 'calm' ? AURA_UP - 1 : AURA_UP - 16)
      }
      const top = Math.min(...[0, 500, 1000, 1500, 2000].flatMap(ms => paint(phase, 'back', ms)).map(({ y }) => y))
      expect(top).toBeLessThan(AURA_UP - 40)
    }
  })

  it('同じ時刻なら、いつ打っても同じ形になる（奥と手前が、ずれない）', () => {
    expect(paint('motion', 'back', 777)).toEqual(paint('motion', 'back', 777))
    expect(paint('motion', 'back', 777)).not.toEqual(paint('motion', 'back', 900))
  })
})

describe('後光', () => {
  it('届く遠さの中だけに打ち、弱いほどまばらになる。色は、頼んだ物だけを順に使う', () => {
    const paint = (power: number, tones: Parameters<typeof paintHalo>[4]['tones']) => {
      const at = field(100, 100)
      paintHalo(at, 50, 50, 40, { tones, turn: 0.3, power })
      return painted(at)
    }
    const strong = paint(1, ['violet'])
    expect(strong.every(({ x, y }) => Math.hypot(x + 0.5 - 50, y + 0.5 - 50) <= 40)).toBe(true)
    expect(paint(0.4, ['violet']).length).toBeLessThan(strong.length * 0.7)
    expect(paint(0, ['violet'])).toEqual([])
    const two = new Set(paint(1, ['ruby', 'gold']).map(({ color }) => color))
    expect([TONE.ruby[1], TONE.gold[1]].every(color => two.has(color))).toBe(true)
  })
})

describe('鍛冶の槌', () => {
  const hammer = (turn: number, size = 1) => {
    const at = field(140, 120)
    paintHammer(at, 60, 90, turn, size)
    return painted(at)
  }

  it('当たった時は、打つ面が、頼んだ所にぴったり付く', () => {
    const dots = hammer(0)
    // 打つ面の下の辺が、頼んだ高さ（90）。
    expect(Math.max(...dots.map(({ y }) => y)) + 1).toBe(90)
    // 頭は当たる所の真上、柄は右へ伸びる。
    const face = dots.filter(({ y }) => y >= 88)
    expect(Math.abs(middle(face.map(({ x }) => x)) - 60)).toBeLessThan(2)
    expect(Math.max(...dots.map(({ x }) => x)) - 60).toBeGreaterThan(20)
  })

  it('振り上げると頭が上がり、当たる時に 0 へ戻る', () => {
    const top = (turn: number) => Math.min(...hammer(turn).map(({ y }) => y))
    expect(top(hammerTurn(0.38))).toBeLessThan(top(hammerTurn(HAMMER_HIT)))
    for (let t = 0; t <= 1; t += 0.02) expect(hammerTurn(t)).toBeGreaterThanOrEqual(0)
  })

  it('回しても、ドットの大きさは変わらない（size の四角のまま）', () => {
    const dots = new Set(hammer(0.7, 2).map(({ x, y }) => `${x},${y}`))
    const wide = hammer(0.7, 2).filter(({ x, y }) => dots.has(`${x + 1},${y}`) || dots.has(`${x - 1},${y}`))
    expect(wide.length).toBe(dots.size)
  })
})

describe('舞う印', () => {
  it('どの印も、行の長さがそろっていて、空ではない', () => {
    for (const rows of Object.values(MARKS)) {
      expect(new Set(rows.map(row => row.length)).size).toBe(1)
      expect(rows.join('')).toMatch(/^[.#]*#[.#]*$/)
    }
  })

  it('真ん中に、頼んだ大きさで打つ', () => {
    for (const [mark, size] of [['heart', 1], ['bat', 3], ['plus', 2]] as const satisfies readonly (readonly [Mark, number])[]) {
      const at = field(60, 60)
      plotMark(at, mark, 30, 30, size, 0xff00ff00)
      const dots = painted(at)
      const cells = MARKS[mark].join('').replaceAll('.', '').length
      expect(dots).toHaveLength(cells * size * size)
      expect(Math.abs(middle(dots.map(({ x }) => x)) + 0.5 - 30)).toBeLessThanOrEqual(size)
    }
  })
})

describe('戦技・奥義の帯', () => {
  const band: Band = { y: 40, half: 20, slant: 16 }

  it('帯の中を流れる印は、帯の外へ出ない。帯が閉じている間は打たない', () => {
    for (const ms of [0, 250, 900, 1900]) {
      const at = field(160, 90)
      paintDrift(at, band, { mark: 'feather', tone: 'teal', t: 0.5, ms })
      const dots = painted(at)
      expect(dots.length).toBeGreaterThan(0)
      expect(dots.every(({ x, y }) => Math.abs(y - bandCenter(band, x, 160)) <= band.half)).toBe(true)
    }
    const closed = field(160, 90)
    paintDrift(closed, band, { mark: 'feather', tone: 'teal', t: 0, ms: 300 })
    expect(painted(closed)).toEqual([])
  })

  it('目元を見せる窓は、帯の金の縁より内側だけを、左右の端まで切り抜く', () => {
    const points = [...bandWindow(band, 160, 4).matchAll(/([\d.-]+)px ([\d.-]+)px/g)].map(([, x, y]) => [Number(x) / 4, Number(y) / 4])
    expect(Math.min(...points.map(([x]) => x))).toBe(0)
    expect(Math.max(...points.map(([x]) => x))).toBe(160)
    // 角のすぐ左か右の列での、帯の中心からの遠さ。どちらかでは、縁（3 ドット）の内側ちょうどにある。
    for (const [x, y] of points) {
      const off = [x - 1, x].filter(column => column >= 0 && column < 160).map(column => Math.abs(y - bandCenter(band, column, 160)))
      expect(Math.min(...off)).toBeLessThanOrEqual(band.half - 3)
    }
  })

  it('奥義の溜めは、光が真ん中へ集まり、最後に星になって外へ開く', () => {
    const paint = (t: number) => {
      const at = field(160, 160)
      paintCharge(at, 80, 80, 60, { tone: 'rose', t })
      return painted(at)
    }
    const far = (t: number) => Math.max(...paint(t).map(({ x, y }) => Math.hypot(x - 80, y - 80)))
    expect(far(0.86 * 0.98)).toBeLessThan(far(0.3))
    expect(far(0.99)).toBeGreaterThan(60)
    const heart = (t: number) => paint(t).filter(({ x, y, color }) => Math.hypot(x - 80, y - 80) < 8 && color === TONE.rose[0]).length
    expect(heart(0.8)).toBeGreaterThan(heart(0.2))
  })
})
