// 地図のペン。線がマスからずれない事・旅と層ごとに分かれる事・1 本の線の始まりと終わり。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MapDto, RunSnapshotDto } from '../../api/types'
import { MAX_STROKE_POINTS, MAX_STROKES_PER_MEMBER, type RoomStroke } from '../../room/strokes'
import { MAX_ROW } from '../../screens/useMapViewport'
import { NIGHT, pack } from '../fx/plot'
import { drawInk, inkBoard } from './inkPaint'
import { addPoint, chartOf, CHART_ROWS, forgetPen, inkOf, sharedPen, sheetKey, soloPen, startInk, type PenDesk } from './penLines'
import { layoutMap, mapBox } from './runLogic'

const map: MapDto = {
  startNodeId: 0, bossNodeId: 20,
  nodes: [
    { id: 0, row: 0, column: 2, kind: 'Start', outgoingNodeIds: [1] },
    ...Array.from({ length: 15 }, (_, i) => ({ id: i + 1, row: i + 1, column: i % 5, kind: 'Enemy' as const, outgoingNodeIds: [i + 2] })),
    { id: 20, row: 16, column: 2, kind: 'Boss', outgoingNodeIds: [] },
  ],
}
const trip = (over: object = {}, nodes = map): RunSnapshotDto => ({ map: nodes, run: { currentAct: 1, ...over } }) as unknown as RunSnapshotDto
const STAGES = [{ width: 1280, height: 720 }, { width: 1584, height: 720 }, { width: 1440, height: 900 }, { width: 1280, height: 1024 }]

describe('線の座標', () => {
  it('マスの上に引いた点は、舞台の大きさが変わっても、そのマスの上にある', () => {
    for (const from of STAGES) {
      const drawn = chartOf(map, mapBox(from))
      const places = layoutMap(map, mapBox(from))
      for (const to of STAGES) {
        const chart = chartOf(map, mapBox(to))
        const moved = layoutMap(map, mapBox(to))
        for (const { id } of map.nodes) {
          const { x, y } = chart.read(...drawn.write(places.get(id)!))
          expect(Math.abs(x - moved.get(id)!.x), `${id} の横`).toBeLessThan(1.5)
          expect(Math.abs(y - moved.get(id)!.y), `${id} の縦`).toBeLessThan(1.5)
        }
      }
    }
  })

  it('従来の画面・ルームのペンと同じ座標を使う（段と列から決まる、v1 の地図の割合）', () => {
    expect(CHART_ROWS).toBe(MAX_ROW)
    const box = mapBox(STAGES[0])
    const chart = chartOf(map, box)
    const at = (row: number, column: number) => chart.write({ x: box.left + (row / 16) * box.width, y: box.top + (column / 4) * box.height })
    expect(at(0, 0)).toEqual([0.14, 0.98])
    expect(at(16, 4)).toEqual([0.86, 0.04])
    expect(at(8, 2)).toEqual([0.5, 0.51])
  })

  it('舞台のどこに引いても、サーバーが丸めない範囲に収まる', () => {
    for (const stage of STAGES) {
      const chart = chartOf(map, mapBox(stage))
      for (const corner of [{ x: 0, y: 0 }, { x: stage.width, y: stage.height }]) {
        for (const value of chart.write(corner)) expect(Math.abs(value - 0.5)).toBeLessThan(1)
      }
    }
  })
})

describe('ルームの線', () => {
  it('引いた人の主人公の色で出る。戻す・全消は、自分の線だけ', () => {
    const hub = { strokes: [], drawStroke: vi.fn(), undoStroke: vi.fn(), clearStrokes: vi.fn() }
    const pen = sharedPen(hub, 'player-2', id => id === 'player-2' ? 'striker_cain' : 'tactician_arle')
    expect([pen.colorOf('player-1'), pen.colorOf('player-2')]).toEqual([inkOf('tactician_arle'), inkOf('striker_cain')])
    pen.undo()
    pen.clear()
    expect(hub.undoStroke).toHaveBeenCalledWith('player-2')
    expect(hub.clearStrokes).toHaveBeenCalledWith('player-2')
  })
})

describe('1 人の旅の線', () => {
  const stroke = (id: string, act = 1, memberId = 'default'): RoomStroke => ({ id, memberId, act, width: 4, points: [0.1, 0.1, 0.2, 0.2] })
  const ids = (pen: PenDesk) => pen.lines().map(line => line.id)
  const solo = (key: string) => soloPen(key, 'default')
  beforeEach(forgetPen)

  it('同じ旅の同じ層なら、開き直しても残る（マスを進んでも、中身の分かった「？」があっても）', () => {
    solo(sheetKey('a', trip({ currentNodeId: 0 }))).draw(stroke('one'))
    const known = { ...map, nodes: map.nodes.map(node => node.id === 3 ? { ...node, kind: 'Merchant' as const } : node) }
    expect(ids(solo(sheetKey('a', trip({ currentNodeId: 3, unknownResolutions: { 3: 'Merchant' } }, known))))).toEqual(['one'])
  })

  it('次の層・別の旅・別の人の地図には出ない。そこに引くと、前の線は無くなる', () => {
    const pen = solo(sheetKey('a', trip()))
    pen.draw(stroke('one'))
    const other = { ...map, nodes: map.nodes.map(node => node.id === 3 ? { ...node, column: 0 } : node) }
    for (const key of [sheetKey('a', trip({ currentAct: 2 })), sheetKey('a', trip({}, other)), sheetKey('b', trip())]) expect(solo(key).lines()).toEqual([])
    solo(sheetKey('a', trip({ currentAct: 2 }))).draw(stroke('two', 2))
    expect(pen.lines()).toEqual([])
  })

  it('何人も動かす旅では、見ている主人公の色で引く。前の線は引いた人の色のままで、戻す・全消は誰の線にも効く', () => {
    const first = solo('key')
    first.draw(stroke('one'))
    const second = soloPen('key', 'striker_shion')
    second.draw(stroke('two', 1, second.me))
    expect(second.lines().map(line => second.colorOf(line.memberId))).toEqual([inkOf('default'), inkOf('striker_shion')])
    expect(inkOf('default')).not.toBe(inkOf('striker_shion'))
    second.undo()
    second.undo()
    expect(first.lines()).toEqual([])
  })

  it('戻すは 1 本ずつ、全消は全部。伸ばしている間は、同じ線のまま。変わるたびに知らせる', () => {
    const pen = solo('key')
    const told = vi.fn()
    const stop = pen.subscribe(told)
    pen.draw(stroke('one'))
    pen.draw(stroke('two'))
    pen.draw({ ...stroke('two'), points: [0.1, 0.1, 0.3, 0.3] })
    expect(ids(pen)).toEqual(['one', 'two'])
    expect(told).toHaveBeenCalledTimes(3)
    pen.undo()
    expect(ids(pen)).toEqual(['one'])
    pen.draw(stroke('three'))
    pen.clear()
    expect(pen.lines()).toEqual([])
    pen.undo()
    stop()
    pen.draw(stroke('four'))
    expect(told).toHaveBeenCalledTimes(6)
    forgetPen()
    expect(pen.lines()).toEqual([])
  })

  it('引けるのは、ルームのペンと同じ本数まで（古い物から消える）', () => {
    const pen = solo('key')
    for (let i = 0; i <= MAX_STROKES_PER_MEMBER; i++) pen.draw(stroke(`s${i}`))
    expect(pen.lines()).toHaveLength(MAX_STROKES_PER_MEMBER)
    expect(ids(pen)[0]).toBe('s1')
  })

  it('長く引き続けても 1 本のまま、点の上限を越えない。始まりと終わりは残る', () => {
    let points: number[] = [0, 0]
    for (let i = 1; i <= MAX_STROKE_POINTS * 3; i++) points = addPoint(points, [i, i])
    expect(points.length).toBeLessThanOrEqual(MAX_STROKE_POINTS * 2)
    expect(points.slice(0, 2)).toEqual([0, 0])
    expect(points.slice(-2)).toEqual([MAX_STROKE_POINTS * 3, MAX_STROKE_POINTS * 3])
    // 順番は入れ替わらず、x と y の組も崩れない。
    for (let i = 2; i < points.length; i += 2) {
      expect(points[i]).toBe(points[i + 1])
      expect(points[i]).toBeGreaterThan(points[i - 2])
    }
  })
})

describe('線を打つ', () => {
  const chart = { write: ({ x, y }: { x: number; y: number }) => [x, y] as const, read: (x: number, y: number) => ({ x, y }) }
  const look = { chart, colorOf: (id: string) => id === 'a' ? '#FF5FAE' as const : '#5ECBFF' as const, dot: 2 }
  const line = (id: string, memberId: string, ...points: number[]): RoomStroke => ({ id, memberId, act: 1, width: 4, points })
  const at = (board: { out: Uint32Array; width: number }, x: number, y: number) => board.out[(y / 2) * board.width + x / 2]

  it('夜色の縁の中に、その人の色で出る。線の外には何も打たない', () => {
    const board = inkBoard(60, 40)
    drawInk(board, [line('1', 'a', 20, 40, 80, 40)], look)
    expect(at(board, 50, 42)).toBe(pack('#FF5FAE'))
    expect(at(board, 50, 44)).toBe(NIGHT)
    expect(at(board, 50, 50)).toBe(0)
    drawInk(board, [line('1', 'a', 20, 40, 80, 40), line('2', 'b', 20, 20, 80, 20)], look)
    expect(at(board, 50, 22)).toBe(pack('#5ECBFF'))
  })

  it('少しずつ伸ばして打ち足しても、一度に打っても、同じ絵になる。消せば跡が残らない', () => {
    const cross = line('2', 'a', 70, 10, 20, 70)
    const long = [20, 40, 40, 44, 60, 30, 90, 60]
    const slow = inkBoard(60, 40)
    drawInk(slow, [cross], look)
    for (let n = 2; n <= long.length; n += 2) drawInk(slow, [cross, line('1', 'a', ...long.slice(0, n))], look)
    const once = inkBoard(60, 40)
    drawInk(once, [cross, line('1', 'a', ...long)], look)
    expect(slow.out).toEqual(once.out)

    drawInk(slow, [cross], look)
    const alone = inkBoard(60, 40)
    drawInk(alone, [cross], look)
    expect(slow.out).toEqual(alone.out)
    drawInk(slow, [], look)
    expect(slow.out.some(Boolean)).toBe(false)
  })

  it('舞台の外へはみ出した線でも壊れない', () => {
    const board = inkBoard(20, 20)
    expect(() => drawInk(board, [line('1', 'a', -30, -30, 90, 70)], look)).not.toThrow()
  })
})

describe('線を引く', () => {
  const box = mapBox(STAGES[0])
  const chart = chartOf(map, box)
  const at = ({ clientX, clientY }: { clientX: number; clientY: number }) => ({ x: clientX, y: clientY })
  const onEnd = vi.fn()
  let pen: PenDesk
  let stop = () => {}
  const start = (over: Partial<PointerEventInit> = {}) => {
    stop = startInk({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300, clientY: 300, ...over }, { at, chart, desk: pen, act: 1, onEnd })
  }
  const send = (type: string, x: number, y: number, over: PointerEventInit = {}) =>
    window.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: x, clientY: y, ...over }))
  const spots = () => {
    const line = pen.lines().at(-1)
    return line ? Array.from({ length: line.points.length / 2 }, (_, i) => chart.read(line.points[i * 2], line.points[i * 2 + 1])).map(({ x, y }) => [Math.round(x), Math.round(y)]) : null
  }
  beforeEach(() => {
    forgetPen()
    onEnd.mockClear()
    pen = soloPen('key', 'default')
  })
  afterEach(() => stop())

  it('置いた所から離した所まで、1 本の線になる。離した後の動きは追わない', () => {
    start()
    send('pointermove', 320, 310)
    send('pointermove', 340, 330)
    send('pointerup', 360, 330)
    expect(spots()).toEqual([[300, 300], [300, 300], [320, 310], [340, 330], [360, 330]])
    expect(onEnd).toHaveBeenCalledTimes(1)
    send('pointermove', 500, 500)
    expect(pen.lines()).toHaveLength(1)
    expect(spots()).toHaveLength(5)
  })

  it('動かさずに離せば、点が残る。細かすぎる動きは打たない', () => {
    start()
    send('pointermove', 301, 301)
    send('pointerup', 301, 301)
    expect(spots()).toEqual([[300, 300], [300, 300]])
  })

  it('右ボタンは、押しただけでは何も残さない。動かせば引ける', () => {
    start({ button: 2 })
    send('pointermove', 303, 302, { buttons: 2 })
    send('pointerup', 303, 302)
    expect(pen.lines()).toEqual([])
    start({ button: 2 })
    send('pointermove', 330, 300, { buttons: 2 })
    send('pointerup', 330, 300)
    expect(spots()).toEqual([[300, 300], [330, 300]])
  })

  it('ほかの指は追わない', () => {
    start({ pointerType: 'touch' })
    send('pointermove', 600, 500, { pointerId: 2, pointerType: 'touch' })
    send('pointerup', 600, 500, { pointerId: 2, pointerType: 'touch' })
    expect(onEnd).not.toHaveBeenCalled()
    send('pointermove', 320, 300, { pointerType: 'touch' })
    expect(spots()).toEqual([[300, 300], [300, 300], [320, 300]])
  })

  it.each([
    ['指を取り上げられた', () => send('pointercancel', 0, 0)],
    ['画面の大きさや向きが変わった', () => window.dispatchEvent(new Event('resize'))],
    ['よその窓へ移った', () => window.dispatchEvent(new Event('blur'))],
    ['窓の外でボタンを離していた', () => send('pointermove', 700, 700, { buttons: 0 })],
  ])('%s時は、そこまでの線を残して終わる', (_, interrupt) => {
    start()
    send('pointermove', 340, 320)
    interrupt()
    send('pointermove', 900, 600)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(spots()).toEqual([[300, 300], [300, 300], [340, 320]])
  })
})
