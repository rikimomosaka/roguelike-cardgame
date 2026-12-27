// 持ち物のデッキの並べ方: 手に入れた順・カードタイプ順（種類 → コスト）・コスト順（コスト → 種類）。
import { describe, expect, it } from 'vitest'
import { DECK_ORDERS, orderDeck } from './deckOrder'

const catalog = {
  slash: { cardType: 'Attack', cost: 1, upgradedCost: null },
  heavy: { cardType: 'Attack', cost: 2, upgradedCost: 1 },
  jab: { cardType: 'Attack', cost: 0, upgradedCost: null },
  guard: { cardType: 'Skill', cost: 1, upgradedCost: null },
  focus: { cardType: 'Skill', cost: 0, upgradedCost: null },
  aura: { cardType: 'Power', cost: 2, upgradedCost: null },
  worm: { cardType: 'Unit', cost: 1, upgradedCost: null },
  dull: { cardType: 'Status', cost: null, upgradedCost: null },
  sever: { cardType: 'Curse', cost: 1, upgradedCost: null },
}
const deck = ['guard', 'aura', 'slash', 'dull', 'jab', 'worm', 'sever', 'focus', 'heavy', 'slash'].map(id => ({ id, upgraded: false }))
const ids = (list: { card: { id: string; upgraded: boolean } }[]) => list.map(({ card }) => `${card.id}${card.upgraded ? '+' : ''}`)

describe('orderDeck（持ち物のデッキの並べ方）', () => {
  it('ボタンは、手に入れた順・カードタイプ順・コスト順', () => {
    expect(DECK_ORDERS.map(one => one.label)).toEqual(['手に入れた順', 'カードタイプ順', 'コスト順'])
  })

  it('手に入れた順は、デッキのまま（元の位置を持つ）', () => {
    const list = orderDeck(deck, catalog, 'gained')
    expect(ids(list)).toEqual(deck.map(card => card.id))
    expect(list.map(one => one.index)).toEqual(deck.map((_, index) => index))
  })

  it('カードタイプ順は、種類が先（アタック → スキル → アーツ → ユニット → 状態異常 → カース）、同じ種類の中はコストの小さい順', () => {
    expect(ids(orderDeck(deck, catalog, 'type'))).toEqual(['jab', 'slash', 'slash', 'heavy', 'focus', 'guard', 'aura', 'worm', 'dull', 'sever'])
  })

  it('コスト順は、コストが先、同じコストの中は種類の順。コストが「なし」のカードは最後', () => {
    expect(ids(orderDeck(deck, catalog, 'cost'))).toEqual(['jab', 'focus', 'slash', 'slash', 'guard', 'worm', 'sever', 'heavy', 'aura', 'dull'])
  })

  it('同じカードは、手に入れた順のまま並ぶ', () => {
    const list = orderDeck(deck, catalog, 'cost')
    expect(list.filter(one => one.card.id === 'slash').map(one => one.index)).toEqual([2, 9])
  })

  it('コストは、札に出ている数で比べる（強化でコストが下がるカードは、強化後の数）', () => {
    const mixed = [{ id: 'aura', upgraded: false }, { id: 'heavy', upgraded: true }, { id: 'guard', upgraded: true }, { id: 'heavy', upgraded: false }]
    expect(ids(orderDeck(mixed, catalog, 'cost'))).toEqual(['heavy+', 'guard+', 'heavy', 'aura'])
    expect(ids(orderDeck(mixed, catalog, 'type'))).toEqual(['heavy+', 'heavy', 'guard+', 'aura'])
  })

  it('カードの一覧がまだ無い間・一覧に無いカードでも、落ちない（一覧に無いカードは最後）', () => {
    expect(ids(orderDeck(deck, null, 'cost'))).toEqual(deck.map(card => card.id))
    expect(ids(orderDeck([{ id: 'unknown', upgraded: false }, { id: 'jab', upgraded: false }], catalog, 'cost'))).toEqual(['jab', 'unknown'])
    expect(ids(orderDeck([{ id: 'unknown', upgraded: false }, { id: 'jab', upgraded: false }], catalog, 'type'))).toEqual(['jab', 'unknown'])
  })

  it('渡したデッキは書き換えない', () => {
    const before = deck.map(card => card.id)
    orderDeck(deck, catalog, 'type')
    expect(deck.map(card => card.id)).toEqual(before)
  })
})
