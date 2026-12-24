// src/Client/src/v2/fx/hammerPaint.ts
// 鍛冶の槌を、ドットの格子の上で回して打つ（絵を回すとドットが斜めに崩れるので、1 ドットずつ元の絵の色を拾う）。純粋関数だけ。
import { pack, sift, type Field } from './plot'

const INK = pack('#10132B')
const STEEL = (['#F6FAFF', '#C9D4EE', '#8C9AC4', '#525F94'] as const).map(pack)
const WOOD = (['#D59A58', '#9A6432', '#613A1C'] as const).map(pack)
const BRASS = (['#FFE58A', '#FFB932', '#B5641B'] as const).map(pack)

/** 柄の端（回る所）から頭の真ん中までと、頭の半分の高さ（打つ面まで）。 */
const REACH = 22
const FACE = 8

/** 槌の絵の色。along = 柄の端から頭の方へ、side = 柄の上（−）から下（＋）へ。何も無い所は 0。 */
function hammerColor(along: number, side: number): number {
  const a = Math.round(along)
  const s = Math.round(side)
  if (a >= 16 && a <= 28 && Math.abs(s) <= FACE) {
    const edge = a === 16 || a === 28 || Math.abs(s) === FACE
    if (edge) return (a === 16 || a === 28) && Math.abs(s) === FACE ? 0 : INK
    if (Math.abs(s) <= 1) return BRASS[s + 1]
    // 光は左上から。打つ面の縁は、磨かれて光る。
    if (Math.abs(s) === FACE - 1) return STEEL[a > 21 ? 0 : 1]
    return STEEL[a > 25 ? 0 : a > 22 ? 1 : a > 18 ? 2 : 3]
  }
  if (a < -3 || a > 15 || Math.abs(s) > 2) return 0
  if (Math.abs(s) === 2 || a === -3) return Math.abs(s) === 2 && a === -3 ? 0 : INK
  return a <= 0 ? BRASS[s + 1] : WOOD[s + 1]
}

/**
 * 槌を 1 本打つ。(x, y) = 打つ面が当たる所。turn = 振り上げた角度（ラジアン。0 で当たっている）。
 * size = 絵の 1 ドットを、何ドットで出すか。
 */
export function paintHammer(field: Field, x: number, y: number, turn: number, size: number, keep = 1) {
  const px = x + REACH * size
  const py = y - FACE * size
  const far = (REACH + 9) * size
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  for (let j = Math.max(0, Math.floor(py - far)); j < Math.min(field.height, py + far); j++) {
    for (let i = Math.max(0, Math.floor(px - far)); i < Math.min(field.width, px + far); i++) {
      const dx = (Math.floor((i - px) / size) + 0.5)
      const dy = (Math.floor((j - py) / size) + 0.5)
      const color = hammerColor(-(dx * cos + dy * sin), dy * cos - dx * sin)
      if (color) sift(field, i, j, color, keep)
    }
  }
}

/** 振りの中で、当たる時（0〜1）。 */
export const HAMMER_HIT = 0.56

/** 振りの進み（0〜1）から、振り上げた角度。振りかぶって、一気に打ち、少し止まってから離れる。 */
export function hammerTurn(t: number): number {
  if (t < 0.38) return 1.55 * (0.35 + 0.65 * (1 - (1 - t / 0.38) ** 3))
  if (t < HAMMER_HIT) return 1.55 * (1 - ((t - 0.38) / (HAMMER_HIT - 0.38)) ** 2)
  return t < 0.8 ? 0 : ((t - 0.8) / 0.2) * 0.4
}
