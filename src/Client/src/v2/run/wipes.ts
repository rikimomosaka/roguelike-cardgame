// src/Client/src/v2/run/wipes.ts
// 場面転換（戦いに入る時・層の始まり）。世界がブロックに砕けて夜に沈み、魔法陣の上に言葉が出て、また組み上がる。
// 何を書くか（字と色）と、1 こま分の絵の計算だけを置く。出すのは BlockWipe.tsx。
import type { TileKind } from '../../api/types'
import { magicCircle, NIGHT, TONE, type Field, type Tone } from '../fx/plot'
import { nodeJitter } from './runLogic'

export type WipePhase = 'cover' | 'leave'
/** 覆う・引き払う、それぞれの長さ。 */
export const WIPE_MS = 460

export type WipeLook = {
  word: string
  tone: Tone
  /** 読み上げの文。 */
  label: string
}

export function battleWipe(kind: TileKind): WipeLook {
  if (kind === 'Boss') return { word: 'ボス', tone: 'ruby', label: 'ボスとの戦闘が始まります' }
  if (kind === 'Elite') return { word: '強敵', tone: 'gold', label: '強敵との戦闘が始まります' }
  return { word: '戦闘', tone: 'crystal', label: '戦闘が始まります' }
}

export function actWipe(act: number): WipeLook {
  const name = `第${act}層`
  return { word: name, tone: 'crystal', label: name }
}

/** 1 ブロックのドットの数。 */
export const WIPE_BLOCK = 4

type Frame = {
  phase: WipePhase
  /** この段の進み（0〜1）。 */
  t: number
  /** 始まってからの時間（ms）。魔法陣が回る。 */
  ms: number
  tone: Tone
  /** 砕け始める所（ドット）。 */
  from: { x: number; y: number }
}

/** 1 こま分を打つ。cover は from から外へ砕け、leave は真ん中から外へ晴れる。 */
export function paintWipe(field: Field, { phase, t, ms, tone, from }: Frame) {
  const { width, height, out } = field
  const [shine, light, body, deep] = TONE[tone]
  const cover = phase === 'cover'
  const middle = { x: width / 2, y: height / 2 }
  const start = cover ? from : middle
  const far = Math.max(...[[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => Math.hypot(x - start.x, y - start.y)))
  const front = t * 1.3
  out.fill(0)
  const columns = Math.ceil(width / WIPE_BLOCK)
  const rows = Math.ceil(height / WIPE_BLOCK)
  /** ブロックごとの、波が過ぎてからの長さ（負 = まだ）。 */
  const age = (column: number, row: number) => {
    const away = Math.hypot((column + 0.5) * WIPE_BLOCK - start.x, (row + 0.5) * WIPE_BLOCK - start.y) / far
    return front - (away * 0.78 + (nodeJitter(row * columns + column, 5) + 1) * 0.11)
  }
  const fill = (column: number, row: number, color: number, inset = 0) => {
    for (let y = row * WIPE_BLOCK + inset; y < Math.min(height, (row + 1) * WIPE_BLOCK - inset); y++) {
      for (let x = column * WIPE_BLOCK + inset; x < Math.min(width, (column + 1) * WIPE_BLOCK - inset); x++) out[y * width + x] = color
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const past = age(column, row)
      if (cover ? past < 0 : past > 0.12) continue
      fill(column, row, NIGHT)
    }
  }
  // 魔法陣は、沈んだ夜の上にだけ見える。
  const seen = cover ? Math.max(0, (t - 0.35) / 0.65) : 1
  if (seen > 0) {
    const before = out.slice()
    magicCircle(field, middle.x, middle.y, Math.min(66, height * 0.4), { tone, turn: ms / 1000 * 0.9, drawn: seen, keep: 1 })
    for (let i = 0; i < out.length; i++) if (before[i] === 0) out[i] = 0
  }
  // 波の縁は、光るブロック。
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const past = age(column, row)
      if (past < 0 || past > 0.2) continue
      const color = past < 0.05 ? shine : past < 0.1 ? light : past < 0.15 ? body : deep
      if (cover) fill(column, row, color, past < 0.05 ? 1 : 0)
      else if (past < 0.12) fill(column, row, color, past > 0.07 ? 1 : 0)
    }
  }
}
