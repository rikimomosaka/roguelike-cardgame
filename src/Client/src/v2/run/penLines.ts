// src/Client/src/v2/run/penLines.ts
// 地図に引く線。線は「地図の上の割合」で持つので、画面の大きさや向きが変わっても、マスとの位置関係は変わらない。
// 座標と上限は、v1 の地図・ルームの共有のペン（room/strokes.ts）と同じ。どちらの画面で引いた線も、同じマスの上に出る。
import type { MapDto, RunSnapshotDto } from '../../api/types'
import type { RoomContextValue } from '../../room/RoomContext'
import { MAX_STROKE_POINTS, PEN_WIDTH_PX, STROKE_MAX, STROKE_MIN, newStrokeId, upsertStroke, type RoomStroke } from '../../room/strokes'
import { themeOf } from '../ui/heroThemes'
import type { Paint } from '../ui/pixelArt'
import { MAP_COLUMNS, type MapBox, type MapPoint } from './runLogic'

/** 線を置く・消す所。1 人の旅は下の soloPen、ルームは sharedPen。 */
export type PenDesk = {
  /** 今の地図の線（引いた順）。 */
  lines: () => readonly RoomStroke[]
  subscribe: (listener: () => void) => () => void
  /** 自分の線に付ける名前。1 人の旅は主人公の ID、ルームはメンバーの ID。 */
  me: string
  /** 線の色 = 引いた主人公の色。 */
  colorOf: (memberId: string) => Paint
  /** 同じ ID なら伸ばした物に置き換える。 */
  draw: (stroke: RoomStroke) => void
  undo: () => void
  clear: () => void
  /** 引いた線が、ほかの人の地図にも出る（戻す・全消は、自分の線だけに効く）。 */
  shared?: boolean
}

/** 主人公のペンの色。 */
export const inkOf = (characterId: string | undefined): Paint => themeOf(characterId).kit.ink

// ---------------------------------------------------------------- 座標

/** v1 の地図の段の数（screens/useMapViewport.ts の MAX_ROW）。線の座標は、これを基準にしている。 */
export const CHART_ROWS = 16

export type Chart = {
  /** 舞台の px → 線の座標。 */
  write: (at: MapPoint) => readonly [x: number, y: number]
  /** 線の座標 → 舞台の px。 */
  read: (x: number, y: number) => MapPoint
}

/** 今の舞台での、地図の座標の読み替え。v1 の地図は縦長（段が下から上）、v2 は横長（段が左から右）。 */
export function chartOf(map: MapDto, box: MapBox): Chart {
  const rowWidth = box.width / Math.max(1, ...map.nodes.map(node => node.row))
  const columnHeight = box.height / (MAP_COLUMNS - 1)
  const lastColumn = Math.max(1, ...map.nodes.map(node => node.column))
  const hold = (value: number) => Math.round(Math.min(STROKE_MAX, Math.max(STROKE_MIN, value)) * 1e4) / 1e4
  return {
    write: ({ x, y }) => [
      hold((14 + (y - box.top) / columnHeight / lastColumn * 72) / 100),
      hold((4 + (CHART_ROWS - (x - box.left) / rowWidth) / CHART_ROWS * 94) / 100),
    ],
    read: (x, y) => ({
      x: box.left + (CHART_ROWS - (y * 100 - 4) / 94 * CHART_ROWS) * rowWidth,
      y: box.top + (x * 100 - 14) / 72 * lastColumn * columnHeight,
    }),
  }
}

/** 点を足す。上限に届いたら、1 つおきに間引いて続ける（1 度で引いた線は、いつも 1 本のまま。「戻す」で全部消える）。 */
export function addPoint(points: readonly number[], point: readonly [number, number]): number[] {
  const kept = points.length >= MAX_STROKE_POINTS * 2 ? points.filter((_, i) => i % 4 < 2) : points
  return [...kept, ...point]
}

// ---------------------------------------------------------------- 1 人の旅の線

const NO_LINES: readonly RoomStroke[] = []

// 覚えておくのは、今の旅の、今の層の 1 枚だけ。別の層・別の旅・別の人の地図に引くと、前の線は無くなる。
let sheet: { key: string; lines: readonly RoomStroke[] } = { key: '', lines: NO_LINES }
const listeners = new Set<() => void>()
function put(key: string, lines: readonly RoomStroke[]) {
  sheet = { key, lines }
  listeners.forEach(tell => tell())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** 地図 1 枚を見分ける名前。ランには番号が無いので、人・層・マスのつながりで見分ける。 */
export const sheetKey = (accountId: string, { run, map }: RunSnapshotDto): string =>
  [accountId, run.currentAct, ...map.nodes.map(({ id, row, column, outgoingNodeIds }) => `${id}:${row}:${column}:${outgoingNodeIds.join('.')}`)].join('|')

/**
 * 1 人の旅のペン。戦闘・報酬・メニューをまたいで残り、ページを読み直すと消える。
 * 何人も動かす旅では、見ている主人公の色で引く。前に引いた線は、引いた人の色のまま残り、戻す・全消は誰の線にも効く。
 */
export function soloPen(key: string, hero: string): PenDesk {
  const lines = () => sheet.key === key ? sheet.lines : NO_LINES
  return {
    lines, subscribe, me: hero, colorOf: inkOf,
    draw: stroke => put(key, upsertStroke(lines(), stroke)),
    undo: () => { if (lines().length > 0) put(key, lines().slice(0, -1)) },
    clear: () => put(key, NO_LINES),
  }
}

/** ルームのペン。線は、引いた人の主人公の色で、みんなの地図に出る（持っているのは RoomContext）。 */
export const sharedPen = (
  { strokes, drawStroke, undoStroke, clearStrokes }: Pick<RoomContextValue, 'strokes' | 'drawStroke' | 'undoStroke' | 'clearStrokes'>, me: string, heroOf: (memberId: string) => string | undefined,
): PenDesk => ({
  lines: () => strokes, subscribe: () => () => {}, me, colorOf: id => inkOf(heroOf(id)), shared: true,
  draw: drawStroke, undo: () => undoStroke(me), clear: () => clearStrokes(me),
})

/** 線を忘れる（旅が終わった時・新しい旅を始めた時）。 */
export const forgetPen = () => put('', NO_LINES)

// ---------------------------------------------------------------- 引く

/** 点と点の間（舞台の px）。これより細かくは打たない。 */
const STEP = 3
/** 右ボタンは、これだけ動いてから線になる（押しただけでは、何も残さない）。 */
const RIGHT_FROM = 6

type Press = { pointerId: number; pointerType: string; button: number; clientX: number; clientY: number }
type Pen = {
  /** 画面の座標 → 舞台の px。 */
  at: (event: { clientX: number; clientY: number }) => MapPoint
  chart: Chart
  desk: PenDesk
  act: number
  /** 引き終えた（途中で取り上げられた時も）。1 度だけ呼ぶ。 */
  onEnd: () => void
}

/**
 * pointerdown から線を 1 本引く。追うのは、その指だけ。返すのは、途中で終える関数。
 * 離した時のほか、指を取り上げられた・よそへ移った・画面の大きさが変わった時も終わり、そこまでの線は残す。
 */
export function startInk(event: Press, { at, chart, desk, act, onEnd }: Pen): () => void {
  const { pointerId, pointerType, button } = event
  const id = newStrokeId()
  const from = at(event)
  let last = from
  let points: number[] = [...chart.write(from)]
  let shown = false
  let ended = false
  const show = () => {
    shown = true
    desk.draw({ id, memberId: desk.me, act, width: PEN_WIDTH_PX, points })
  }
  const follow = (spot: MapPoint) => {
    if (Math.hypot(spot.x - last.x, spot.y - last.y) < (shown ? STEP : RIGHT_FROM)) return
    last = spot
    points = addPoint(points, chart.write(spot))
    show()
  }

  const end = () => {
    if (ended) return
    ended = true
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', lost)
    window.removeEventListener('blur', end)
    window.removeEventListener('resize', end)
    document.removeEventListener('visibilitychange', hide)
    onEnd()
  }
  const move = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== pointerId) return
    // 窓の外でボタンを離していて、離した知らせが届かなかった。
    if (pointerType === 'mouse' && (moveEvent.buttons & (button === 2 ? 2 : 1)) === 0) {
      end()
      return
    }
    // 速く動かした時に 1 つにまとめられた、途中の点も拾う。
    const passed = moveEvent.getCoalescedEvents?.() ?? []
    for (const spot of passed.length ? passed : [moveEvent]) follow(at(spot))
  }
  const up = (upEvent: PointerEvent) => {
    if (upEvent.pointerId !== pointerId) return
    // 速く払うと、動いた知らせが来ないまま離れることがある。
    follow(at(upEvent))
    end()
  }
  const lost = (cancelEvent: PointerEvent) => { if (cancelEvent.pointerId === pointerId) end() }
  const hide = () => { if (document.visibilityState === 'hidden') end() }

  // ペンを置いた所には、すぐ点を打つ（動かさずに離せば、点が残る）。
  if (button !== 2) {
    points = addPoint(points, chart.write(from))
    show()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', lost)
  window.addEventListener('blur', end)
  window.addEventListener('resize', end)
  document.addEventListener('visibilitychange', hide)
  return end
}
