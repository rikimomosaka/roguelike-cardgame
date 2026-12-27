import { describe, expect, it } from 'vitest'
import type { CardCatalog } from './catalog'
import {
  buildSummonCardEntry, cardNamesOf, isSummonCardId, parseSummonCardId, withSummonCards,
  type SummonCardCatalog,
} from './summonCards'

const META: SummonCardCatalog = {
  sources: {
    jaw_worm: {
      id: 'jaw_worm', name: 'ジョウ・ワーム', imageId: 'jaw_worm', hp: 46, isEnemy: true,
      descriptionTemplate: '「ジョウ・ワーム({hp}/46)」を[K:summon]',
    },
  },
  bonuses: { own_strength_1: '自身の召喚ユニットに[S:strength][N:1]を付与' },
}

const CARDS: CardCatalog = {
  strike: {
    id: 'strike', name: 'ストライク', displayName: null, rarity: 1, cardType: 'Attack', cost: 1,
    upgradedCost: null, upgradable: true, description: '', upgradedDescription: null,
  },
}

describe('サモンカードの ID', () => {
  it('中身を読み取る', () => {
    expect(parseSummonCardId('summon.jaw_worm.r2.c1.hf.own_strength_1+own_draw_1')).toEqual({
      sourceId: 'jaw_worm', rarity: 2, cost: 1, currentHp: null, bonusIds: ['own_strength_1', 'own_draw_1'],
    })
    expect(parseSummonCardId('summon.wisp.r1.c3.h12')).toEqual({
      sourceId: 'wisp', rarity: 1, cost: 3, currentHp: 12, bonusIds: [],
    })
  })

  it('形が違う ID は読まない', () => {
    expect(isSummonCardId('strike')).toBe(false)
    expect(parseSummonCardId('strike')).toBeNull()
    expect(parseSummonCardId('summon.wisp.r1')).toBeNull()
    expect(parseSummonCardId('summon.wisp.rx.c1.hf')).toBeNull()
  })
})

describe('サモンカードの組み立て', () => {
  it('名前・コスト・レアリティ・文を作る', () => {
    const entry = buildSummonCardEntry('summon.jaw_worm.r2.c1.h30.own_strength_1', META)

    expect(entry).toMatchObject({
      name: 'ジョウ・ワーム', rarity: 2, cardType: 'Unit', cost: 1, upgradable: false, permanent: true,
      summon: { sourceId: 'jaw_worm', imageId: 'jaw_worm', isEnemy: true, hp: 30, maxHp: 46 },
    })
    expect(entry?.description).toBe(
      '「ジョウ・ワーム(30/46)」を[K:summon]\n自身の召喚ユニットに[S:strength][N:1]を付与')
  })

  it('満タンは最大 HP で書き、消えた追加効果は飛ばす', () => {
    const entry = buildSummonCardEntry('summon.jaw_worm.r1.c1.hf.gone', META)
    expect(entry?.description).toBe('「ジョウ・ワーム(46/46)」を[K:summon]')
  })

  it('知らない相手のカードは作らない', () => {
    expect(buildSummonCardEntry('summon.nobody.r1.c1.hf', META)).toBeNull()
  })
})

describe('カード一覧への組み込み', () => {
  it('ID で引くとサモンカードが出るが、並べた時には出ない', () => {
    const catalog = withSummonCards(CARDS, META)

    expect(catalog['summon.jaw_worm.r1.c1.hf']?.name).toBe('ジョウ・ワーム')
    expect('summon.jaw_worm.r1.c1.hf' in catalog).toBe(true)
    expect(catalog['summon.nobody.r1.c1.hf']).toBeUndefined()
    expect(catalog.strike.name).toBe('ストライク')
    expect(Object.keys(catalog)).toEqual(['strike'])
    expect(Object.entries(catalog).map(([id]) => id)).toEqual(['strike'])
  })

  it('表示名の表もサモンカードを引ける', () => {
    const names = cardNamesOf(withSummonCards(CARDS, META))

    expect(names.strike).toBe('ストライク')
    expect(names['summon.jaw_worm.r1.c1.hf']).toBe('ジョウ・ワーム')
    expect(names.unknown).toBeUndefined()
    expect(Object.keys(names)).toEqual(['strike'])
  })

  it('表示名の表は、同じ一覧には同じ物を返す（描き直すたびに全カードを数え直さない）。一覧が替われば作り直す', () => {
    const catalog = withSummonCards(CARDS, META)
    expect(cardNamesOf(catalog)).toBe(cardNamesOf(catalog))
    const renamed = withSummonCards({ ...CARDS, strike: { ...CARDS.strike, name: '斬撃' } }, META)
    expect(cardNamesOf(renamed)).not.toBe(cardNamesOf(catalog))
    expect(cardNamesOf(renamed).strike).toBe('斬撃')
    expect(cardNamesOf(null)).toEqual({})
  })
})
