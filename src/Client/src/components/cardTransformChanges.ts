import type { CardInstanceDto } from '../api/types'

export type CardTransformChange = {
  deckIndex: number
  before: CardInstanceDto
  after: CardInstanceDto
}

/**
 * デッキの「変化」（イベントの transformCard）で別のカードに替わった所を探す。
 * 変化はデッキの同じ位置のカードを差し替えるので、枚数が同じで、同じ位置のカードの種類が違う所が変化した所。
 * 枚数が変わった時（削除・複製・カードを得る等）は変化ではないので空を返す。強化・刻印は種類が同じなので含めない。
 */
export function findTransformedCards(
  before: readonly CardInstanceDto[],
  after: readonly CardInstanceDto[],
): CardTransformChange[] {
  if (before.length !== after.length) return []
  const changes: CardTransformChange[] = []
  for (let i = 0; i < before.length; i++) {
    if (before[i].id !== after[i].id) {
      changes.push({ deckIndex: i, before: before[i], after: after[i] })
    }
  }
  return changes
}
