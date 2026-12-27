// src/Client/src/v2/run/deckOrder.ts
// 持ち物のデッキの並べ方（純粋関数）。
//   手に入れた順 = デッキのまま。
//   カードタイプ順 = 種類が先、同じ種類の中はコストの小さい順。
//   コスト順 = コストが先、同じコストの中は種類の順。
// コストは、札に出ている数で比べる（強化でコストが変わるカードは、強化後の数）。コストが「なし」のカードは最後。

export type DeckOrder = 'gained' | 'type' | 'cost'

/** 並べ方のボタン（この順に出す）。 */
export const DECK_ORDERS: readonly { order: DeckOrder; label: string }[] = [
  { order: 'gained', label: '手に入れた順' },
  { order: 'type', label: 'カードタイプ順' },
  { order: 'cost', label: 'コスト順' },
]

/** 種類の順。ここに無い種類は最後。 */
const TYPE_ORDER = ['attack', 'skill', 'power', 'unit', 'status', 'curse']
/** コストが「なし」・分からないカードの置き場所（どのコストよりも後ろ）。 */
const NO_COST = 99

type OrderEntry = { cardType: string; cost: number | null; upgradedCost?: number | null }
type DeckCard = { id: string; upgraded: boolean }

/** デッキを並べ替える。index は、デッキの中の元の位置（同じカードは、手に入れた順のまま）。 */
export function orderDeck<Card extends DeckCard>(
  deck: readonly Card[], catalog: Readonly<Record<string, OrderEntry>> | null | undefined, order: DeckOrder,
): { card: Card; index: number }[] {
  const list = deck.map((card, index) => ({ card, index }))
  if (order === 'gained' || !catalog) return list
  const type = ({ id }: DeckCard) => {
    const at = TYPE_ORDER.indexOf((catalog[id]?.cardType ?? '').toLowerCase())
    return at < 0 ? TYPE_ORDER.length : at
  }
  const cost = ({ id, upgraded }: DeckCard) => {
    const entry = catalog[id]
    const shown = upgraded && entry?.upgradedCost != null ? entry.upgradedCost : entry?.cost
    return Math.min(NO_COST, shown ?? NO_COST)
  }
  const [first, second] = order === 'type' ? [type, cost] : [cost, type]
  return list.sort((a, b) => first(a.card) - first(b.card) || second(a.card) - second(b.card)
    || a.card.id.localeCompare(b.card.id) || a.index - b.index)
}
