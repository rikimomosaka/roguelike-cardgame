// src/Client/src/components/cardLines.ts
// カードの文の行ごとの見え方: 使い切った使用制限・満たしていない「条件」・払える「放電」。
// 戦闘中の手札だけ、持ち主の帯電と、その札の条件を満たしているかを渡す（cardConditions.tsx の CardConditionProvider）。渡さない所（図鑑・マップなど）では、行の色は変えない。
// 行の形は、カードの文を作る側（Core の formatter）との決まり:
//   使用制限  「ターン中1度だけ使用可能(1/1)。」「3ターンに1度だけ使用可能(0/1)。」→ 使った後は「3ターンに1度だけ使用可能(あと2ターン)。」
//   条件      「[K:condition]：エナジーが[N:3]以上。」
//   キーワード「[K:accumulate]／[K:accumulate|+1]」（刻印の分は紫のフチ。2 つ以上は「蓄電×2」）
//   放電      「[K:discharge|3]：敵に[N:12]アタック。」
export type CardConditionView = {
  /** 持ち主の、今の帯電。分からない・帯電の仕組みが無い時は null（放電の行の色を変えない）。 */
  charge: number | null
  /** 「条件：〇〇。」を満たしていない。 */
  unmet: boolean
}

/** reached = 使い切った制限、unmet = 満たしていない条件（どちらも赤）、lit = 払える放電、dim = 帯電が足りない放電（その行だけ暗くする）。 */
export type LineLook = { tone: 'reached' | 'unmet' | 'lit' | 'dim' | null; /** 行の後ろに添える字（「帯電があと2足りない」）。 */ short: number }

const PLAIN: LineLook = { tone: null, short: 0 }
const REACHED: LineLook = { tone: 'reached', short: 0 }
const UNMET: LineLook = { tone: 'unmet', short: 0 }

/** 「ターン中N度だけ」「nターンに1度だけ」の行で、もう使えない物。 */
export function isUsageLimitReached(line: string): boolean {
  const used = /^(?:ターン中\d+度|\d+ターンに1度)だけ使用可能\((\d+)\/(\d+)\)。$/.exec(line)
  return used !== null ? used[1] === used[2] : /^\d+ターンに1度だけ使用可能\(あと\d+ターン\)。$/.test(line)
}

const bare = (line: string) => line.replace(/^\[E:\+\]/, '')

/** 行ごとの見え方。放電がいくつも並ぶ時は、上から順に払った残りで判定する（足りなかった分は払わない）。 */
export function lineLooks(lines: readonly string[], view: CardConditionView | null): LineLook[] {
  let left = view?.charge ?? null
  return lines.map(raw => {
    const line = bare(raw)
    if (isUsageLimitReached(line)) return REACHED
    if (line.startsWith('[K:condition]')) return view?.unmet ? UNMET : PLAIN
    const need = Number(/^\[K:discharge\|\+?(\d+)\]/.exec(line)?.[1] ?? 0)
    if (need <= 0 || left === null) return PLAIN
    if (left < need) return { tone: 'dim', short: need - left }
    left -= need
    return { tone: 'lit', short: 0 }
  })
}

/** カードの上で、待っている間の使用制限を 2 段に分けてよい行数（これより多い文は、1 段のまま字幅を詰める）。 */
const ROOMY_LINES = 3

/**
 * カードの上に置く行。「3ターンに1度だけ使用可能(あと2ターン)。」は 1 段だと字幅が詰まりすぎて、残りの数が読めないので、「(あと」の前で分ける。
 * 言葉は変えない。見え方（赤）は、分けた 2 段とも同じ。
 */
export function faceLines(lines: readonly string[], looks: readonly LineLook[]): { line: string; look: LineLook }[] {
  return lines.flatMap((line, at) => {
    const wait = lines.length <= ROOMY_LINES ? /^(\d+ターンに1度だけ使用可能)(\(あと\d+ターン\)。)$/.exec(line) : null
    return (wait ? wait.slice(1) : [line]).map(part => ({ line: part, look: looks[at] }))
  })
}

/** 放電の行の後ろに添える字。 */
export const shortText = (short: number): string => `帯電があと${short}足りない`

/**
 * 「nターンに1度だけ使用可能」の行を、戦闘中の形に直す: 使える間は「(0/1)」、待っている間は「(あとNターン)」。
 * 図鑑の書き方（「…使用可能。初回は3ターン目。」）で届いた文も直す。turns が届かない時（戦闘の外）と、サーバーがもう直してある文は、そのまま。
 */
export const withWait = (text: string, turns: number | null | undefined): string => typeof turns !== 'number' ? text
  : text.replace(/(\d+ターンに1度だけ使用可能)(?:\(\d+\/\d+\))?。(?:初回は\d+ターン目。)?/, `$1(${turns > 0 ? `あと${turns}ターン` : '0/1'})。`)
