// src/Client/src/v2/battle/chainLook.ts
// 鎖と錠前の絵（封印された戦技・奥義のボタンと、束縛・沈黙で使えない手札に掛ける）。1 ドット = 2px で、色ごとの矩形の並びにする。
// どこに掛けるかは Chains.tsx（ボタン・札）、いつ掛けるかは battleModel.ts（skillViews の sealed・chainedCard）が決める。

export type ChainShape = 'skill' | 'card'

/** 絵の字と色。輪 = 銀、錠前 = 金。ふちは、どの背景でも浮くように濃紺で囲む。 */
const PAINT = {
  o: '#0c1024', L: '#f4f8ff', M: '#a8b6d8', D: '#5d6a94',
  Y: '#fff0a8', G: '#f0b83c', B: '#a0641c',
} as const
type Ink = keyof typeof PAINT

/** 正面を向いた輪（9×6）。 */
const LINK = ['.ooooooo.', 'oLLLLLLMo', 'oLoooooMo', 'oMoooooDo', 'oMMDDDDDo', '.ooooooo.'] as const
/** 横を向いた輪（5×4）。正面の輪どうしをつなぐ。 */
const BAR = ['.ooo.', 'oLLMo', 'oMDDo', '.ooo.'] as const
/** 錠前（11×12）。 */
const LOCK = [
  '...ooooo...', '..oLMMDDo..', '.oLMoooMDo.', '.oMDo.oMDo.', '.oMDo.oMDo.', 'ooooooooooo',
  'oYYYYYYGGBo', 'oYGGoooGGBo', 'oGGGoooGGBo', 'oGGGGoGGBBo', 'oGBBBBBBBBo', 'ooooooooooo',
] as const

type Dot = readonly [x: number, y: number]
type Plan = {
  /** 絵の大きさ（ドット）。 */
  width: number; height: number
  /** 鎖 1 本ごとの、両端の輪の真ん中。 */
  lines: readonly (readonly [Dot, Dot])[]
  /** 錠前の真ん中。 */
  lock: Dot
}

/**
 * ボタン（82×24）: たすき掛けの 2 本と、右の端の錠前。字と要るゲージの数は、鎖より手前に出す（battle.css）。
 * 札（56×39 = 札の絵の所だけ。上から 21px の所に置く）: たすき掛けの 2 本と、真ん中の錠前。コスト・名前・効果文には掛けない。
 */
export const CHAIN_PLAN: Readonly<Record<ChainShape, Plan>> = {
  skill: { width: 82, height: 24, lines: [[[1, 4], [81, 20]], [[1, 20], [81, 4]]], lock: [73, 12] },
  card: { width: 56, height: 39, lines: [[[0, 17], [56, 35]], [[0, 35], [56, 17]]], lock: [28, 26] },
}
/** 正面の輪どうしの間（ドット）。 */
const STEP = 10

/** 色ごとの、塗る所（SVG の path）。横に続くドットは 1 つの矩形にまとめる。 */
export function chainPaths(shape: ChainShape): { color: string; d: string }[] {
  const { lines, lock } = CHAIN_PLAN[shape]
  const dots = new Map<string, Ink>()
  const stamp = (rows: readonly string[], [cx, cy]: Dot) => {
    const left = Math.round(cx - rows[0].length / 2)
    const top = Math.round(cy - rows.length / 2)
    rows.forEach((row, j) => [...row].forEach((ink, i) => { if (ink !== '.') dots.set(`${left + i},${top + j}`, ink as Ink) }))
  }
  for (const [from, to] of lines) {
    const count = Math.round(Math.abs(to[0] - from[0]) / STEP)
    const at = (step: number): Dot => [from[0] + (to[0] - from[0]) * step / count, from[1] + (to[1] - from[1]) * step / count]
    for (let i = 0; i <= count; i++) stamp(LINK, at(i))
    for (let i = 0; i < count; i++) stamp(BAR, at(i + 0.5))
  }
  stamp(LOCK, lock)

  const runs = new Map<Ink, string[]>()
  const cells = [...dots].map(([key, ink]) => ({ x: Number(key.split(',')[0]), y: Number(key.split(',')[1]), ink })).sort((a, b) => a.y - b.y || a.x - b.x)
  for (let i = 0; i < cells.length;) {
    const { x, y, ink } = cells[i]
    let end = i + 1
    while (end < cells.length && cells[end].y === y && cells[end].x === x + end - i && cells[end].ink === ink) end++
    runs.set(ink, [...runs.get(ink) ?? [], `M${x} ${y}h${end - i}v1H${x}z`])
    i = end
  }
  return [...runs].map(([ink, parts]) => ({ color: PAINT[ink], d: parts.join('') }))
}
