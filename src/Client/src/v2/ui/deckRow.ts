// src/Client/src/v2/ui/deckRow.ts
// デッキの棚（DeckShelf.tsx）の寸法。

/** 1 行の枚数。 */
export const PER_ROW = 5
/** 札の幅（拡大する前）と、札どうしの隙間の最小（舞台の px。front.css の .kv-shelf と同じ）。 */
const CARD = 112
const GAP = 10
/** 巻物の棒の幅。 */
const BAR = 12

/** 幅 width に 5 枚が並ぶ、札の大きさ（most まで）。幅がまだ分からない時（0）は、most。 */
export const fiveAcross = (width: number, most: number): number =>
  width <= 0 ? most : Math.min(most, Math.floor((width - GAP * (PER_ROW - 1)) / PER_ROW / CARD * 100) / 100)

/** 棚の幅として使う値。巻物の棒が消えた分だけ広がった時は、前の幅のまま（棒と札の大きさが、交互に変わり続けないように）。 */
export const steadyWidth = (before: number | null, now: number): number =>
  before !== null && now > before && now - before <= BAR ? before : now
