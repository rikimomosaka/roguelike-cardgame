// src/Client/src/v2/ui/pages.ts
// 会話の窓の文を、窓に入る行数ごとのページに分ける。折り返す所は、出す字そのものの並びで測る（lineStarts）。
// ページの範囲を全部つなげると、原文に戻る（抜け・重なり・空のページは作らない）。

export type Page = {
  /** 原文の中の、始まりの位置。 */
  start: number
  /** 原文のこの範囲（読み上げ用）。 */
  text: string
  /** 測った所で折り返した、見せる文（white-space: pre で出し、もう折り返さない）。 */
  shown: string
}

/** 文を窓の幅に並べた時の、行の始まりの位置（先頭の 0 を含む）。 */
export type Measure = (text: string) => readonly number[]

const ENDS = '。！？!?'
const CLOSERS = '」』）)】'

/** ここ（at の前）で、文が終わっているか。かっこで終わる時は、後が空いている時だけ（「はい！」と続く文は、終わっていない）。 */
function sentenceEnds(text: string, at: number): boolean {
  let last = at - 1
  while (last > 0 && CLOSERS.includes(text[last])) last--
  if (!ENDS.includes(text[last])) return false
  return last < at - 1 ? /^\s/.test(text.slice(at)) : !`${ENDS}${CLOSERS}`.includes(text[at] ?? ' ')
}

/** 入りきらない時に、このページを終える位置: 段落の切れ目、文の終わりの順に探し、無ければ入る所まで。 */
function breakAt(text: string, starts: readonly number[], rows: number): number {
  const limit = starts[rows]
  const paragraph = text.lastIndexOf('\n', limit - 1) + 1
  if (text.slice(0, paragraph).trim()) return paragraph
  for (let at = limit; at > starts[1]; at--) if (sentenceEnds(text, at)) return at
  return limit
}

export function paginate(text: string, rows: number, measure: Measure): Page[] {
  const pages: Page[] = []
  for (let start = 0; start < text.length;) {
    const rest = text.slice(start)
    const starts = measure(rest)
    let end = starts.length <= rows ? rest.length : breakAt(rest, starts, rows)
    // 切れ目の空白と改行は、前のページに付ける（次のページが空白から始まったり、空のページが残ったりしないように）。
    while (end < rest.length && /\s/.test(rest[end])) end++
    const lines = starts.filter(at => at < end).map((at, index) => rest.slice(at, Math.min(end, starts[index + 1] ?? end)).trimEnd())
    pages.push({ start, text: rest.slice(0, end), shown: lines.join('\n').trimEnd() })
    start += end
  }
  return pages.length > 0 ? pages : [{ start: 0, text: '', shown: '' }]
}

/** 原文のこの位置を出しているページの番号。 */
export function pageAt(pages: readonly Page[], position: number): number {
  const next = pages.findIndex(page => page.start > position)
  return next < 0 ? pages.length - 1 : Math.max(0, next - 1)
}

/** 並んでいる字の、行の始まり。改行の後と、前の字より下に出た字の所（位置は画面で測るので、禁則や字の幅も、そのまま入る）。 */
export function lineStarts(node: Text): number[] {
  const text = node.data
  const range = node.ownerDocument.createRange()
  const starts = [0]
  let top: number | null = null
  for (let i = 0; i < text.length; i++) {
    if (i > 0 && text[i - 1] === '\n') {
      starts.push(i)
      top = null
    }
    if (text[i] === '\n' || typeof range.getClientRects !== 'function') continue
    range.setStart(node, i)
    range.setEnd(node, i + 1)
    const [rect] = range.getClientRects()
    if (!rect || rect.height === 0) continue
    if (top !== null && rect.top > top + rect.height / 2) starts.push(i)
    top = rect.top
  }
  return starts
}
