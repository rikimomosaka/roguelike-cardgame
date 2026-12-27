// src/Client/src/v2/run/roads.ts
// 地図の道。マスとマスの間に、飛び石のようにドットの石を並べる。純粋関数だけ（出すのは MapRoads.tsx）。
import { put, TONE, NIGHT, type Field } from '../fx/plot'
import { nodeJitter, type MapPoint } from './runLogic'

export type RoadState = 'lost' | 'ahead' | 'walked' | 'open' | 'hot'
export type Road = {
  key: string
  from: MapPoint
  to: MapPoint
  /** 両端の、印の大きさの分だけ空ける長さ（px）。 */
  gaps: readonly [from: number, to: number]
  seed: number
  state: RoadState
}

/** 主人公が隣のマスへ歩く長さ（ms）。 */
export const WALK_MS = 620

/** 道の途中の点（0 = from、1 = to）。まっすぐにはせず、道ごとに決まった分だけたわむ。 */
export function roadAt(from: MapPoint, to: MapPoint, seed: number, u: number): MapPoint {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const bend = nodeJitter(seed, 3) * 9
  const c1 = { x: from.x + dx * 0.42, y: from.y + dy * 0.12 + bend }
  const c2 = { x: to.x - dx * 0.42, y: to.y - dy * 0.12 + bend * 0.6 }
  const s = 1 - u
  const mix = (a: number, b: number, c: number, d: number) => s * s * s * a + 3 * s * s * u * b + 3 * s * u * u * c + u * u * u * d
  return { x: mix(from.x, c1.x, c2.x, to.x), y: mix(from.y, c1.y, c2.y, to.y) }
}

/** 石を置く所。道のりに沿って、step（px）ごと。両端の間が同じになるように詰める。 */
export function roadStones({ from, to, gaps, seed }: Pick<Road, 'from' | 'to' | 'gaps' | 'seed'>, step: number): MapPoint[] {
  const parts = 48
  const line = Array.from({ length: parts + 1 }, (_, i) => roadAt(from, to, seed, i / parts))
  const reach = [0]
  for (let i = 1; i <= parts; i++) reach.push(reach[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y))
  const length = reach[parts] - gaps[0] - gaps[1]
  if (length <= 0) return []
  const count = Math.max(1, Math.round(length / step))
  const stones: MapPoint[] = []
  let at = 0
  for (let i = 0; i <= count; i++) {
    const want = gaps[0] + (length * i) / count
    while (at < parts - 1 && reach[at + 1] < want) at++
    const share = (want - reach[at]) / Math.max(0.001, reach[at + 1] - reach[at])
    stones.push({ x: line[at].x + (line[at + 1].x - line[at].x) * share, y: line[at].y + (line[at + 1].y - line[at].y) * share })
  }
  return stones
}

const FAINT = { size: 2, light: 0xff8a6354, dark: 0xff5a3c30 } as const
const PLAIN = { size: 3, light: 0xfffad5c9, dark: 0xffaf6d5f } as const

/** 1 つの石: 夜色の縁・明るい面・右下の影。 */
function stone(field: Field, x: number, y: number, size: number, light: number, dark: number) {
  const left = Math.round(x - size / 2)
  const top = Math.round(y - size / 2)
  for (let j = -1; j <= size; j++) for (let i = -1; i <= size; i++) put(field, left + i, top + j, NIGHT)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) put(field, left + i, top + j, i === size - 1 || j === size - 1 ? dark : light)
}

const ORDER: readonly RoadState[] = ['lost', 'ahead', 'walked', 'open', 'hot']

/**
 * 道ごとの石の場所の控え。光が流れている間は 0.11 秒ごとに全部の道を打ち直すが、石の場所は道が同じなら変わらないので、
 * 1 度だけ計算する（道の物が作り直されたら、控えも捨てられる）。
 */
const STONES = new WeakMap<Road, { step: number; stones: readonly MapPoint[] }>()
function stonesOf(road: Road, step: number): readonly MapPoint[] {
  const kept = STONES.get(road)
  if (kept?.step === step) return kept.stones
  const stones = roadStones(road, step)
  STONES.set(road, { step, stones })
  return stones
}

/** 全部の道を打つ。tick が進むと、これから行ける道の上を光が流れる。dot = 1 ドットの px。 */
export function paintRoads(field: Field, roads: readonly Road[], tick: number, dot: number) {
  field.out.fill(0)
  for (const state of ORDER) {
    for (const road of roads) {
      if (road.state !== state) continue
      const bright = state === 'open' || state === 'hot'
      const colors = state === 'walked' ? TONE.gold : TONE.crystal
      const stones = stonesOf(road, state === 'lost' ? 15 : state === 'ahead' ? 14 : 11)
      stones.forEach(({ x, y }, index) => {
        if (state === 'lost') stone(field, x / dot, y / dot, FAINT.size, FAINT.light, FAINT.dark)
        else if (state === 'ahead') stone(field, x / dot, y / dot, PLAIN.size, PLAIN.light, PLAIN.dark)
        else {
          const lit = bright && (((index - tick) % 5) + 5) % 5 === 0
          stone(field, x / dot, y / dot, state === 'hot' || lit ? 5 : 4, lit ? colors[0] : state === 'hot' ? colors[1] : colors[state === 'walked' ? 1 : 2], colors[3])
        }
      })
    }
  }
}
