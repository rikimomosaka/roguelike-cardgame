// 初期デッキの並び順（コストの低い順・同じコストなら ID 順）。キャラ選択・図鑑・データ管理画面が、同じ決まりを使う。
import { describe, expect, it } from 'vitest'
import type { CardCatalog, CharacterCatalog } from '../api/catalog'
import { charactersForPick } from '../screens/characterPickCatalog'
import { orderStarterDeck } from './starterDeck'

const catalog = {
  heavy: { cost: 2 }, strike: { cost: 1 }, guard: { cost: 1 }, spark: { cost: 0 }, curse: { cost: null },
}

describe('初期デッキの並び順', () => {
  it('コストの低い順に並ぶ', () => {
    expect(orderStarterDeck(['heavy', 'strike', 'spark'], catalog)).toEqual(['spark', 'strike', 'heavy'])
  })

  it('同じコストなら、ID の若い順。大文字・記号も、言語の設定によらず文字の番号で決まる', () => {
    expect(orderStarterDeck(['strike', 'guard'], catalog)).toEqual(['guard', 'strike'])
    const same = { a_2: { cost: 1 }, a_10: { cost: 1 }, B: { cost: 1 } }
    expect(orderStarterDeck(['a_2', 'B', 'a_10'], same)).toEqual(['B', 'a_10', 'a_2'])
  })

  it('同名の札は、枚数を変えずに隣り合わせる', () => {
    expect(orderStarterDeck(['strike', 'heavy', 'guard', 'strike', 'guard'], catalog)).toEqual(['guard', 'guard', 'strike', 'strike', 'heavy'])
  })

  it('使えない札（コスト「なし」）と、図鑑に無い札は、コストのある札の後ろに ID 順で並ぶ', () => {
    expect(orderStarterDeck(['unknown', 'curse', 'heavy', 'spark'], catalog)).toEqual(['spark', 'heavy', 'curse', 'unknown'])
  })

  it('元のデッキは書き換えない。図鑑が届く前は、もらった順のまま', () => {
    const deck = ['heavy', 'spark']
    expect(orderStarterDeck(deck, null)).toEqual(['heavy', 'spark'])
    orderStarterDeck(deck, catalog)
    expect(deck).toEqual(['heavy', 'spark'])
  })

  it('キャラ選択に渡す一覧も同じ順で、カタログのデッキ（練習で引く順）は変えない', () => {
    const characters = { hero: { id: 'hero', deck: ['heavy', 'strike', 'spark', 'guard'] }, hidden: { id: 'hidden' } } as unknown as CharacterCatalog
    const shown = charactersForPick(characters, catalog as unknown as CardCatalog)
    expect(shown.hero.deck).toEqual(['spark', 'guard', 'strike', 'heavy'])
    expect(shown.hidden.deck).toBeUndefined()
    expect(characters.hero.deck).toEqual(['heavy', 'strike', 'spark', 'guard'])
  })
})
