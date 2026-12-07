import { describe, expect, it } from 'vitest'
import {
  MAX_STROKES_PER_MEMBER, MAX_STROKE_POINTS, PEN_WIDTH_PX, appendPoint, penWidthAt, lastStrokeIdOf, removeStrokes, strokeFraction, strokePoints,
  upsertStroke,
  type RoomStroke,
} from './strokes'

const stroke = (id: string, memberId = 'player:0', act = 1, points = [0.1, 0.1, 0.2, 0.2]): RoomStroke =>
  ({ id, memberId, act, width: 4, points })

describe('upsertStroke', () => {
  it('新しい線は後ろへ足し、同じ ID の線は場所を変えずに置き換える', () => {
    let strokes = upsertStroke([], stroke('a'))
    strokes = upsertStroke(strokes, stroke('b', 'player:1'))
    strokes = upsertStroke(strokes, stroke('a', 'player:0', 1, [0.1, 0.1, 0.2, 0.2, 0.3, 0.3]))

    expect(strokes.map(s => s.id)).toEqual(['a', 'b'])
    expect(strokes[0].points).toHaveLength(6)
  })

  it('違う層の線は、置いた時に消える', () => {
    const strokes = upsertStroke([stroke('a'), stroke('b', 'player:1')], stroke('c', 'player:1', 2))

    expect(strokes.map(s => s.id)).toEqual(['c'])
  })

  it('1 人の線が上限を越えたら、その人の古い線から消す', () => {
    let strokes: RoomStroke[] = [stroke('other', 'player:1')]
    for (let i = 0; i < MAX_STROKES_PER_MEMBER + 2; i++) strokes = upsertStroke(strokes, stroke(`s${i}`))

    const mine = strokes.filter(s => s.memberId === 'player:0')
    expect(mine).toHaveLength(MAX_STROKES_PER_MEMBER)
    expect(mine[0].id).toBe('s2')
    expect(strokes.some(s => s.id === 'other')).toBe(true)
  })
})

describe('removeStrokes・lastStrokeIdOf', () => {
  it('ID で消す。自分が最後に引いた線が分かる', () => {
    const strokes = [stroke('a'), stroke('b', 'player:1'), stroke('c')]

    expect(lastStrokeIdOf(strokes, 'player:0')).toBe('c')
    expect(lastStrokeIdOf(strokes, 'player:2')).toBeNull()
    expect(removeStrokes(strokes, ['a', 'c']).map(s => s.id)).toEqual(['b'])
  })
})

describe('appendPoint', () => {
  it('前の点から近すぎる点は足さない（null）', () => {
    expect(appendPoint([0.5, 0.5], 0.5005, 0.5, 0.002)).toBeNull()
    expect(appendPoint([0.5, 0.5], 0.51, 0.5, 0.002)).toEqual([0.5, 0.5, 0.51, 0.5])
    expect(appendPoint([], 0.3, 0.4, 0.002)).toEqual([0.3, 0.4])
  })

  it('点の数の上限を越えては足さない', () => {
    const full = Array.from({ length: MAX_STROKE_POINTS * 2 }, (_, i) => (i % 7) / 10)

    expect(appendPoint(full, 0.99, 0.99, 0.002)).toBeNull()
  })
})

describe('strokeFraction', () => {
  const frame = { left: 100, top: -200, width: 1000, height: 600 }

  it('地図の層の左上からの割合にする', () => {
    expect(strokeFraction(frame, 350, 100)).toEqual({ x: 0.25, y: 0.5 })
  })

  it('層の外にも引ける（少し外まで。それより外は端に寄せる）', () => {
    expect(strokeFraction(frame, 350, 700)).toEqual({ x: 0.25, y: 1.5 })
    expect(strokeFraction(frame, -5000, 9000)).toEqual({ x: -1, y: 2 })
  })

  it('層が測れない時は null', () => {
    expect(strokeFraction({ left: 0, top: 0, width: 0, height: 0 }, 1, 1)).toBeNull()
  })
})

describe('penWidthAt', () => {
  it('描く人の画面ではいつも同じ太さになるよう、拡大しているほど地図の上では細い線にする', () => {
    expect(penWidthAt(1)).toBe(PEN_WIDTH_PX)
    expect(penWidthAt(2)).toBe(PEN_WIDTH_PX / 2)
    expect(penWidthAt(0.5)).toBe(PEN_WIDTH_PX * 2)
    // 拡大率がおかしい時は、等倍として扱う。
    expect(penWidthAt(0)).toBe(PEN_WIDTH_PX)
  })
})

describe('strokePoints', () => {
  it('SVG の polyline の points にする', () => {
    expect(strokePoints([0.1, 0.25, 0.5, 1])).toBe('0.1,0.25 0.5,1')
  })
})
