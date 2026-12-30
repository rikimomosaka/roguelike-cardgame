// src/Client/src/v2/screens/recap.ts
// 旅の振り返り（結果の画面）と、キャラクターごとの通算（図鑑の「旅の記録」の上）。
// どちらも、今ある旅の記録（RunResultDto）に載っている物を数えるだけ。点数（スコア）は作らない。
// いちばん働いたカード・最大コンボ・ジャストガードの回数は、記録に項目が無いので出さない（記録が増えたら、ここに足す）。
// 倒れた相手は、記録の defeatedEncounterId（遭遇の ID）と、敵の一覧の encounters から名前を引く（defeatedFoeName）。
import type { EnemyCatalog } from '../../api/catalog'
import type { RunResultDto } from '../../api/types'
import { NODE_NAME } from '../ui/labels'

/** 倒れた相手の名前を、いくつまで並べるか（多い時は「ほか」）。 */
const FOES_SHOWN = 2

/**
 * 倒れた遭遇の相手の名前（同じ名前は 1 つ。「スライム・ゴブリン」「A・Bほか」）。
 * 遭遇の ID が無い（古い記録・倒れていない旅）、敵の一覧が無い、一覧にその遭遇の敵がいない時は null（今までどおりの出し方にする）。
 */
export function defeatedFoeName(encounterId: string | null | undefined, enemies: EnemyCatalog | null): string | null {
  if (!encounterId || !enemies) return null
  const names = [...new Set(Object.values(enemies).filter(enemy => enemy.encounters?.includes(encounterId)).map(enemy => enemy.name).filter(Boolean))]
  if (names.length === 0) return null
  return names.length > FOES_SHOWN ? `${names.slice(0, FOES_SHOWN).join('・')}ほか` : names.join('・')
}

/** 振り返りに出すマスの種類と、その並び（出発点は数えない）。 */
const TILE_ORDER = ['Enemy', 'Elite', 'Boss', 'Event', 'Rest', 'Merchant', 'Treasure', 'Unknown'] as const

export type Recap = {
  /** 踏んだマスの内訳（1 つも無い種類は出さない）。 */
  tiles: readonly { kind: string; name: string; count: number }[]
  /** 途中で終わった旅の、最後にいたマス（歩いた道の記録が無い古い旅では null）。 */
  last: { act: number; name: string } | null
  /** 出会った敵の種類の数。 */
  foes: number
  /** 旅の途中で手に入れたレリックの数。 */
  relics: number
  /** 最後のデッキの、強化したカードの枚数。 */
  upgraded: number
}

const shownKind = (entry: RunResultDto['journeyLog'][number]) => entry.resolvedKind ?? entry.kind

export function recapOf(result: RunResultDto): Recap {
  const steps = (result.journeyLog ?? []).filter(entry => entry.kind !== 'Start')
  const counts = new Map<string, number>()
  for (const entry of steps) counts.set(shownKind(entry), (counts.get(shownKind(entry)) ?? 0) + 1)
  const ended = steps.at(-1)
  const dark = result.outcome === 'GameOver' || result.outcome === 'Abandoned'
  return {
    tiles: TILE_ORDER.flatMap(kind => counts.has(kind) ? [{ kind, name: NODE_NAME[kind] ?? kind, count: counts.get(kind)! }] : []),
    last: dark && ended ? { act: ended.act, name: NODE_NAME[shownKind(ended)] ?? shownKind(ended) } : null,
    foes: result.encounteredEnemyIds?.length ?? 0,
    relics: result.acquiredRelicIds?.length ?? 0,
    upgraded: result.finalDeck.filter(card => card.upgraded).length,
  }
}

export type HeroTally = {
  characterId: string
  /** 旅の回数。 */
  runs: number
  /** 踏破（最後の層まで越えた）の回数。 */
  cleared: number
  /** 帰還（層を越えて帰った）の回数。 */
  returned: number
  /** いちばん奥まで行った層。 */
  bestAct: number
}

/** キャラクターごとの通算。旅の多い順（同じなら、最近遊んだ順 = 渡された並びで先の人）。 */
export function heroTallies(runs: readonly RunResultDto[]): HeroTally[] {
  const byHero = new Map<string, HeroTally>()
  for (const run of runs) {
    const tally = byHero.get(run.characterId) ?? { characterId: run.characterId, runs: 0, cleared: 0, returned: 0, bestAct: 0 }
    tally.runs += 1
    if (run.outcome === 'Cleared') tally.cleared += 1
    if (run.outcome === 'Returned') tally.returned += 1
    tally.bestAct = Math.max(tally.bestAct, run.actReached)
    byHero.set(run.characterId, tally)
  }
  return [...byHero.values()].sort((a, b) => b.runs - a.runs)
}
