// src/Client/src/v2/run/cardDiff.ts
// 強化で、カードの文のどこが変わったか（純粋関数）。文字ではなく、行 → 用語・数・言葉の順に、意味のまとまりで比べる。
// 「敵単体に」→「敵全体に」を「単→全」と見せたり、行が増えただけで後ろの行が全部変わったように見せたりしない。
import type { CardCatalog } from '../../api/catalog'
import { cardDisplay, type CardInstanceText } from '../../components/cardDisplay'

/** 変わった行の部品。text はカードの文と同じ書き方（[N:7] などの印つき）。 */
export type DiffPart =
  | { kind: 'same' | 'gone' | 'new'; text: string }
  | { kind: 'swap'; from: string; to: string }
export type DiffRow = { parts: readonly DiffPart[] }
/**
 * カードの面で光らせる所。line 行目の from 文字目から to 文字目の手前まで（印も含めて数える）。
 * from = to なら、line 行目のすぐ下に行が増える（-1 = いちばん上）。
 */
export type Spot = { line: number; from: number; to: number }
export type CardDiff = { rows: readonly DiffRow[]; before: readonly Spot[]; after: readonly Spot[] }
/** 強化 1 枚分。text = 面に出ている、前と後の文。 */
export type Upgrade = CardDiff & { text: { before: string; after: string } }

type Token = { kind: string; id: string; text: string; at: number; weight: number }
type Group = { same: boolean; from: Token[]; to: Token[] }

export const MARKER = /\[([A-Z]):([^\]|]+)(?:\|([^\]]+))?\]/g
const KEYWORDS_ONLY = /^\[K:[^\]]+\](?:\/\[K:[^\]]+\])*$/
/** これより似ていない行は、別の行とみなす。 */
const ALIKE = 0.5

/** カードの面と同じ数え方の行。使った回数の「(0/1)」は、戦いの外ではいつも同じなので除く。 */
export const linesOf = (text: string): string[] => text.replace(/\\n/g, '\n').split('\n').map(line => line.replace(/\(\d+\/\d+\)(?=。$)/, ''))

/** 言葉の切れ目で分ける（切れ目が分からない環境では、ひと続きのまま）。 */
function words(text: string): string[] {
  if (!text || typeof Intl.Segmenter !== 'function') return text ? [text] : []
  return Array.from(new Intl.Segmenter('ja', { granularity: 'word' }).segment(text), part => part.segment)
}

function tokensOf(line: string): Token[] {
  const tokens: Token[] = []
  let last = 0
  const readText = (until: number) => {
    for (const word of words(line.slice(last, until))) {
      tokens.push({ kind: 'text', id: word, text: word, at: last, weight: word.length })
      last += word.length
    }
  }
  for (const match of line.matchAll(MARKER)) {
    const [all, kind, value] = match
    readText(match.index)
    const before = tokens.at(-1)
    // 「活力2」「乗勢3」のように、用語のすぐ後の数は、その用語の数。
    if (kind === 'N' && (before?.kind === 'S' || before?.kind === 'K') && before.at + before.text.length === match.index) before.text += all
    // V・R は、能力値などで決まる数。
    else if (/[NVR]/.test(kind)) tokens.push({ kind: 'N', id: '', text: all, at: match.index, weight: 2 })
    else tokens.push({ kind, id: value, text: all, at: match.index, weight: 2 })
    last = match.index + all.length
  }
  readText(line.length)
  return tokens
}

const weigh = (tokens: readonly Token[]) => tokens.reduce((sum, token) => sum + token.weight, 0)
/** 数だけが変わった組（同じ用語の数・数どうし）。 */
const recounted = (a: Token, b: Token) => a.kind !== 'text' && a.kind === b.kind && a.id === b.id
/** a を b に書き換える重さ。書き換えと言えない組は、消して足すのと同じ重さにして選ばせない。 */
function swapCost(a: Token, b: Token): number {
  if (a.text === b.text) return 0
  if (recounted(a, b)) return 1
  return (a.weight + b.weight) * (a.kind === b.kind ? 0.9 : 1)
}

/** 2 行の部品を、変わらない部品を軸に並べる。 */
function align(from: readonly Token[], to: readonly Token[]): { groups: Group[]; alike: number } {
  const cost = Array.from({ length: from.length + 1 }, () => new Array<number>(to.length + 1).fill(0))
  const options = (i: number, j: number) => [
    i < from.length && j < to.length ? swapCost(from[i], to[j]) + cost[i + 1][j + 1] : Infinity,
    i < from.length ? from[i].weight + cost[i + 1][j] : Infinity,
    j < to.length ? to[j].weight + cost[i][j + 1] : Infinity,
  ]
  for (let i = from.length; i >= 0; i--) {
    for (let j = to.length; j >= 0; j--) if (i < from.length || j < to.length) cost[i][j] = Math.min(...options(i, j))
  }
  const groups: Group[] = []
  /** 数だけが変わった組は、隣の書き換えとまとめない。 */
  let alone = false
  for (let i = 0, j = 0; i < from.length || j < to.length;) {
    const step = options(i, j).indexOf(cost[i][j])
    const a = step === 2 ? null : from[i++]
    const b = step === 1 ? null : to[j++]
    const same = !!a && !!b && a.text === b.text
    const single = !!a && !!b && !same && recounted(a, b)
    const last = groups.at(-1)
    if (last && last.same === same && !single && !alone) {
      if (a) last.from.push(a)
      if (b) last.to.push(b)
    } else groups.push({ same, from: a ? [a] : [], to: b ? [b] : [] })
    alone = single
  }
  const total = weigh(from) + weigh(to)
  return { groups, alike: total === 0 ? 1 : 1 - cost[0][0] / total }
}

const textOf = (tokens: readonly Token[]) => tokens.map(token => token.text).join('')
const start = (tokens: readonly Token[]) => tokens[0].at
const end = (tokens: readonly Token[]) => tokens[tokens.length - 1].at + tokens[tokens.length - 1].text.length

/** 似ている 2 行の違い。片方にしか無い物は、もう片方の面では、その行を丸ごと光らせる。 */
function compare(groups: readonly Group[], [oldLine, newLine]: readonly [string, string], [i, j]: readonly [number, number]) {
  const parts: DiffPart[] = []
  const before: Spot[] = []
  const after: Spot[] = []
  const add = (part: DiffPart) => {
    const last = parts.at(-1)
    if (part.kind === 'same' && last?.kind === 'same') parts[parts.length - 1] = { kind: 'same', text: last.text + part.text }
    else parts.push(part)
  }
  for (const { same, from, to } of groups) {
    if (same) add({ kind: 'same', text: textOf(from) })
    else if (!to.length) {
      add({ kind: 'gone', text: textOf(from) })
      before.push({ line: i, from: start(from), to: end(from) })
      after.push({ line: j, from: 0, to: newLine.length })
    } else if (!from.length) {
      add({ kind: 'new', text: textOf(to) })
      before.push({ line: i, from: 0, to: oldLine.length })
      after.push({ line: j, from: start(to), to: end(to) })
    } else {
      // 同じ用語の数だけが変わった時は、用語はそのまま出して、数だけを見せる。
      const head = from.length === 1 && to.length === 1 && recounted(from[0], to[0]) && from[0].kind !== 'N' ? /^\[[^\]]+\]/.exec(from[0].text)?.[0] ?? '' : ''
      const [was, now] = [textOf(from).slice(head.length), textOf(to).slice(head.length)]
      if (head) add({ kind: 'same', text: head })
      add(!was ? { kind: 'new', text: now } : !now ? { kind: 'gone', text: was } : { kind: 'swap', from: was, to: now })
      before.push({ line: i, from: start(from) + (was ? head.length : 0), to: end(from) })
      after.push({ line: j, from: start(to) + (now ? head.length : 0), to: end(to) })
    }
  }
  return { parts, before, after }
}

/** 見出し（キーワードだけの行）は、並び順ではなく、何が増えて何が消えたかを見る。1 つずつなら、置き換わった。 */
function compareKeywords([oldLine, newLine]: readonly [string, string], [i, j]: readonly [number, number]) {
  const read = (line: string) => tokensOf(line).filter(token => token.kind === 'K')
  const [was, now] = [read(oldLine), read(newLine)]
  const gone = was.filter(token => !now.some(other => other.text === token.text))
  const fresh = now.filter(token => !was.some(other => other.text === token.text))
  const swap = gone.length === 1 && fresh.length === 1
  const spots = (line: number, tokens: readonly Token[], whole: string): Spot[] => tokens.length
    ? tokens.map(token => ({ line, from: token.at, to: token.at + token.text.length })) : whole ? [{ line, from: 0, to: whole.length }] : []
  return {
    parts: swap ? [{ kind: 'swap', from: gone[0].text, to: fresh[0].text } as const]
      : [...gone.map(token => ({ kind: 'gone', text: token.text }) as const), ...fresh.map(token => ({ kind: 'new', text: token.text }) as const)],
    before: spots(i, gone, oldLine),
    after: spots(j, fresh, newLine),
  }
}

/** デッキの 1 枚を強化した時の違い（コストが変わるカードは、コストを先頭に）。 */
export function diffUpgrade(catalog: CardCatalog | null, before: CardInstanceText & { id: string }, after: CardInstanceText): Upgrade {
  const was = cardDisplay(before.id, catalog, undefined, before)
  const now = cardDisplay(before.id, catalog, undefined, after)
  const text = { before: was.description, after: now.upgradedDescription ?? now.description }
  const diff = diffCardText(text.before, text.after)
  const { cost, upgradedCost } = catalog?.[before.id] ?? {}
  if (cost == null || upgradedCost == null || cost === upgradedCost) return { ...diff, text }
  return { ...diff, text, rows: [{ parts: [{ kind: 'same', text: 'コスト' }, { kind: 'swap', from: `[N:${cost}]`, to: `[N:${upgradedCost}]` }] }, ...diff.rows] }
}

/** 強化の前と後の文を比べて、変わった行だけを返す（後の文の順。消えた行は最後）。 */
export function diffCardText(beforeText: string, afterText: string): CardDiff {
  const old = linesOf(beforeText)
  const now = linesOf(afterText)
  /** 後の行 → 前の行。 */
  const pairs = new Map<number, number>()
  const taken = new Set<number>()
  const pair = (i: number, j: number) => { pairs.set(j, i); taken.add(i) }
  now.forEach((line, j) => {
    const i = old.findIndex((other, index) => other === line && !taken.has(index))
    if (i >= 0) pair(i, j)
  })
  const free = (lines: readonly string[], isTaken: (index: number) => boolean, keywords: boolean) =>
    lines.flatMap((line, index) => !isTaken(index) && KEYWORDS_ONLY.test(line) === keywords ? [index] : [])
  const [oldKeys] = free(old, index => taken.has(index), true)
  const [newKeys] = free(now, index => pairs.has(index), true)
  if (oldKeys !== undefined && newKeys !== undefined) pair(oldKeys, newKeys)
  // 似ている順に、行どうしを結ぶ。
  const candidates = free(old, index => taken.has(index), false).flatMap(i => free(now, index => pairs.has(index), false).map(j => ({ i, j, ...align(tokensOf(old[i]), tokensOf(now[j])) })))
    .filter(({ alike }) => alike >= ALIKE).sort((a, b) => b.alike - a.alike)
  const aligned = new Map<number, Group[]>()
  for (const { i, j, groups } of candidates) {
    if (taken.has(i) || pairs.has(j)) continue
    pair(i, j)
    aligned.set(j, groups)
  }

  const rows: DiffRow[] = []
  const before: Spot[] = []
  const after: Spot[] = []
  const push = (change: { parts: readonly DiffPart[]; before: readonly Spot[]; after: readonly Spot[] }) => {
    rows.push({ parts: change.parts })
    before.push(...change.before)
    after.push(...change.after)
  }
  now.forEach((line, j) => {
    const i = pairs.get(j)
    if (i === undefined) {
      if (!line) return
      const keywords = KEYWORDS_ONLY.test(line) ? tokensOf(line).filter(token => token.kind === 'K') : []
      rows.push({ parts: keywords.length ? keywords.map(token => ({ kind: 'new', text: token.text })) : [{ kind: 'new', text: line }] })
      // 前の面では、増える所（すぐ上の行の下）が光る。
      let above = j - 1
      while (above >= 0 && !pairs.has(above)) above -= 1
      const at = above < 0 ? -1 : pairs.get(above)!
      if (!before.some(spot => spot.line === at && spot.from === spot.to)) before.push({ line: at, from: 0, to: 0 })
      after.push({ line: j, from: 0, to: line.length })
    } else if (old[i] !== line) {
      push(KEYWORDS_ONLY.test(line) ? compareKeywords([old[i], line], [i, j]) : compare(aligned.get(j) ?? [], [old[i], line], [i, j]))
    }
  })
  old.forEach((line, i) => {
    if (taken.has(i) || !line) return
    const keywords = KEYWORDS_ONLY.test(line) ? tokensOf(line).filter(token => token.kind === 'K') : []
    rows.push({ parts: keywords.length ? keywords.map(token => ({ kind: 'gone', text: token.text })) : [{ kind: 'gone', text: line }] })
    before.push({ line: i, from: 0, to: line.length })
  })
  return { rows, before, after }
}
