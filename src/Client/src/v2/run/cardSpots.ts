// src/Client/src/v2/run/cardSpots.ts
// 「文の、この部分」が、カードの面のどこに見えているか。文の部品の並びは、CardDesc が描く順と同じ。
import { linesOf, MARKER, type Spot } from './cardDiff'

/** 札の面の中の四角（枠の幅・高さに対する割合。拡大している途中に測っても、ずれない）。 */
export type FaceBox = { left: number; top: number; width: number; height: number }
type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>

/** 行が増える所の印の、太さ（面の高さに対する割合）。 */
const SEAM = 0.012

/** line の from〜to 文字目を描いている部品の四角。 */
function rectsOf(inner: Element, line: string, { from, to }: Spot): Edges[] {
  const rects: Edges[] = []
  let child = 0
  let last = 0
  const take = (until: number, text: boolean) => {
    if (until <= last) return
    const node = inner.childNodes[child++]
    const [start, end] = [Math.max(from, last), Math.min(to, until)]
    if (node && start < end) {
      if (text && node instanceof Text) {
        const range = document.createRange()
        range.setStart(node, start - last)
        range.setEnd(node, end - last)
        rects.push(range.getBoundingClientRect())
      } else if (node instanceof Element) rects.push(node.getBoundingClientRect())
    }
    last = until
  }
  for (const match of line.matchAll(MARKER)) {
    take(match.index, true)
    take(match.index + match[0].length, false)
  }
  take(line.length, true)
  return rects
}

/** frame = 印を置く枠（面を包む物。省くと、面そのもの）。 */
export function spotBoxes(face: Element, text: string, spots: readonly Spot[], frame: Element = face): FaceBox[] {
  const base = frame.getBoundingClientRect()
  if (!base.width || !base.height) return []
  const lines = linesOf(text)
  const rows = face.querySelectorAll('.card-desc-line')
  const place = ({ left, top, right, bottom }: Edges): FaceBox => ({
    left: (left - base.left) / base.width, top: (top - base.top) / base.height, width: (right - left) / base.width, height: (bottom - top) / base.height,
  })
  return spots.flatMap(spot => {
    const row = rows[Math.max(0, spot.line)]
    if (!row) return []
    const { left, right, top, bottom } = row.getBoundingClientRect()
    if (spot.from === spot.to) {
      const at = (spot.line < 0 ? top : bottom) - (base.height * SEAM) / 2
      return [place({ left, right, top: at, bottom: at + base.height * SEAM })]
    }
    const inner = row.querySelector('.card-desc-line-inner')
    const rects = inner ? rectsOf(inner, lines[spot.line], spot) : []
    if (!rects.length) return []
    // 文字の四角は行より背が高いので、上下は行にそろえる（隣の行に掛からない）。
    return [place({ left: Math.min(...rects.map(rect => rect.left)), right: Math.max(...rects.map(rect => rect.right)), top, bottom })]
  })
}
