import type { BattleCardInstanceDto, BattleEventStepDto } from '../../api/types'

/** カードが生成された時の行き先。 */
export type CardSpawnPile = 'hand' | 'draw' | 'discard' | 'exhaust'

/** 生成の演出の長さ（ms）。BattleScreen.css の card-spawn と同じにする。 */
export const CARD_SPAWN_MS = 900
/** 何枚もまとめて生成された時、1 枚ごとにずらす時間（ms）。 */
export const CARD_SPAWN_STAGGER_MS = 130
/** 一度に見せる枚数の上限（それより多い分は演出を省く）。 */
export const CARD_SPAWN_MAX_SPRITES = 6

/** AddCard の note（"<カード ID>:<行き先>"）を読む。読めない時は null。 */
export function parseAddCardNote(
  note: string | null | undefined,
): { cardId: string; pile: CardSpawnPile } | null {
  if (!note) return null
  const cut = note.lastIndexOf(':')
  if (cut <= 0) return null
  const cardId = note.slice(0, cut)
  const pile = note.slice(cut + 1)
  if (pile !== 'hand' && pile !== 'draw' && pile !== 'discard' && pile !== 'exhaust') return null
  return { cardId, pile }
}

type ShownPiles = {
  hand: readonly BattleCardInstanceDto[]
  drawPile: readonly BattleCardInstanceDto[]
  discardPile: readonly BattleCardInstanceDto[]
  exhaustPile: readonly BattleCardInstanceDto[]
}

/**
 * 画面に出している手札・山に、この行動でそのカードが新しく入ったか。
 * ほかの人が自分の山に加えたカード（味方のカースなど）は、こちらの山には入らないので false。
 * 行動前の状態が分からない時は true（演出を出す側に倒す）。
 */
export function shownPilesGainedCard(
  cardId: string,
  before: ShownPiles | null | undefined,
  after: ShownPiles,
): boolean {
  if (!before) return true
  const all = (piles: ShownPiles) => [...piles.hand, ...piles.drawPile, ...piles.discardPile, ...piles.exhaustPile]
  const previous = new Set(all(before).map(card => card.instanceId))
  return all(after).some(card => card.cardDefinitionId === cardId && !previous.has(card.instanceId))
}

/**
 * この行動で手札に「生成された」カード（山札から引いたのではないもの）を、ステップの位置ごとに割り当てる。
 * 生成されたカードは行動前のどの山にも無い新しい instanceId を持ち、手札の後ろへ生成順に並ぶ。
 * 手札がいっぱいで捨札へ流れた分は割り当てない（演出は捨札へ飛ばす）。
 */
export function planHandSpawns(input: {
  steps: readonly BattleEventStepDto[]
  /** 行動前に、手札・山札・捨札・除外にあったカードの instanceId。 */
  previousInstanceIds: ReadonlySet<string>
  /** 行動後の手札。 */
  handAfter: readonly BattleCardInstanceDto[]
}): Map<number, BattleCardInstanceDto[]> {
  const fresh = input.handAfter.filter(card => !input.previousInstanceIds.has(card.instanceId))
  const used = new Set<string>()
  const byStep = new Map<number, BattleCardInstanceDto[]>()
  input.steps.forEach((step, stepIndex) => {
    if (step.event.kind !== 'AddCard') return
    const parsed = parseAddCardNote(step.event.note)
    const amount = step.event.amount ?? 0
    if (!parsed || parsed.pile !== 'hand' || amount <= 0) return
    const cards: BattleCardInstanceDto[] = []
    for (const card of fresh) {
      if (cards.length >= amount) break
      if (used.has(card.instanceId) || card.cardDefinitionId !== parsed.cardId) continue
      used.add(card.instanceId)
      cards.push(card)
    }
    if (cards.length > 0) byStep.set(stepIndex, cards)
  })
  return byStep
}
