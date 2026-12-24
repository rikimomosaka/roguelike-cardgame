// src/Client/src/v2/run/inkPaint.ts
// 地図に引いた線を、ドットで打つ。純粋関数だけ（出すのは PenLayer.tsx）。
import type { RoomStroke } from '../../room/strokes'
import { NIGHT, pack } from '../fx/plot'
import { mixPaint, type Paint } from '../ui/pixelArt'
import type { Chart } from './penLines'

/** 半径の中のドット（筆先の形）。 */
const brush = (reach: number) => {
  const cells: (readonly [number, number])[] = []
  const side = Math.ceil(Math.sqrt(reach))
  for (let j = -side; j <= side; j++) for (let i = -side; i <= side; i++) if (i * i + j * j <= reach) cells.push([i, j])
  return cells
}
/** 夜色の縁・線の色・左上の照り。 */
const EDGE = brush(6)
const BODY = brush(2)
const SHINE = [[0, -1], [-1, 0], [0, 0]] as const

/** 線を打つ板。rank は、そこに打った物（縁 1 < 色 2 < 照り 3）。低い物で高い物を消さないので、線が交わった所で切れて見えない。 */
export type InkBoard = { width: number; height: number; out: Uint32Array; rank: Uint8Array; drawn: readonly RoomStroke[] }

export const inkBoard = (width: number, height: number, buffer?: ArrayBuffer): InkBoard =>
  ({ width, height, out: buffer ? new Uint32Array(buffer) : new Uint32Array(width * height), rank: new Uint8Array(width * height), drawn: [] })

/** 前に打った線が、そのまま残っているか、先へ伸びただけか。 */
const grown = (old: RoomStroke, now: RoomStroke | undefined): boolean => {
  if (now === old) return true
  const last = old.points.length - 1
  return !!now && now.id === old.id && now.points.length > last && now.points[0] === old.points[0] && now.points[last] === old.points[last] && now.points[last - 1] === old.points[last - 1]
}

type Look = { chart: Chart; colorOf: (memberId: string) => Paint; dot: number }

/** 1 本の線を、from 番目の数（x と y で 2 つ）の点から先だけ打つ。 */
function trace({ width, height, out, rank }: InkBoard, { memberId, points }: RoomStroke, from: number, { chart, colorOf, dot }: Look) {
  const color = colorOf(memberId)
  const inks = [[EDGE, NIGHT], [BODY, pack(color)], [SHINE, pack(mixPaint(color, '#FFFFFF', 0.5))]] as const
  let last = from >= 2 ? chart.read(points[from - 2], points[from - 1]) : null
  for (let k = from; k + 1 < points.length; k += 2) {
    const spot = chart.read(points[k], points[k + 1])
    const start = last ?? spot
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(spot.x - start.x), Math.abs(spot.y - start.y)) / dot))
    for (let s = 0; s <= steps; s++) {
      const x = Math.round((start.x + (spot.x - start.x) * s / steps) / dot)
      const y = Math.round((start.y + (spot.y - start.y) * s / steps) / dot)
      inks.forEach(([cells, ink], level) => {
        for (const [i, j] of cells) {
          if (x + i < 0 || y + j < 0 || x + i >= width || y + j >= height) continue
          const at = (y + j) * width + x + i
          if (rank[at] > level + 1) continue
          rank[at] = level + 1
          out[at] = ink
        }
      })
    }
    last = spot
  }
}

/** 今の線に合わせる。前の線が伸びた・増えただけなら、その分だけを打ち足す（線が何本あっても、引いている間は重くならない）。 */
export function drawInk(board: InkBoard, strokes: readonly RoomStroke[], look: Look) {
  const onto = board.drawn.every((old, i) => grown(old, strokes[i]))
  if (!onto) {
    board.out.fill(0)
    board.rank.fill(0)
  }
  strokes.forEach((stroke, i) => trace(board, stroke, onto ? board.drawn[i]?.points.length ?? 0 : 0, look))
  board.drawn = strokes
}
