// カードパックの表紙の選び方。中身を引いたプールで袋の地が、報酬の出所で仕上げが決まる。
import { describe, expect, it } from 'vitest'
import type { RewardStateDto } from '../../api/types'
import { packDesignName, packDesignOf } from './packDesign'
import { packLines } from './packFace'

type Facts = Pick<RewardStateDto, 'cardPoolKind' | 'source' | 'isBossReward'>
const nameOf = (facts: Partial<Facts>) => packDesignName(packDesignOf({ isBossReward: false, ...facts }))

describe('カードパックの表紙', () => {
  it('ふつうの戦闘の報酬は、いつもの主人公の袋', () => {
    expect(nameOf({ cardPoolKind: 'Class', source: 'Battle' })).toBe('hero-plain')
  })

  it('中身が主人公のプールでなければ、主人公を刷らない袋になる', () => {
    expect(nameOf({ cardPoolKind: 'Universal', source: 'Event' })).toBe('universal-plain')
    expect(nameOf({ cardPoolKind: 'Mixed', source: 'Event' })).toBe('mixed-plain')
    // イベントでも、主人公のプールから引いた時は、主人公の袋。
    expect(nameOf({ cardPoolKind: 'Class', source: 'Event' })).toBe('hero-plain')
  })

  it('強敵とボスの報酬は、豪華な仕上げになる。宝箱とイベントは、いつもの仕上げ', () => {
    expect(nameOf({ cardPoolKind: 'Class', source: 'Elite' })).toBe('hero-elite')
    expect(nameOf({ cardPoolKind: 'Class', source: 'Boss', isBossReward: true })).toBe('hero-boss')
    expect(nameOf({ cardPoolKind: 'Class', source: 'Treasure' })).toBe('hero-plain')
    // 中身と仕上げは、別々に決まる。
    expect(nameOf({ cardPoolKind: 'Universal', source: 'Elite' })).toBe('universal-elite')
  })

  it('プールと出所を返さない前のサーバーでは、いつもの主人公の袋。ボスの報酬だけは、分かる', () => {
    expect(nameOf({})).toBe('hero-plain')
    expect(nameOf({ isBossReward: true })).toBe('hero-boss')
  })

  it('帯の 2 行: 主人公の袋は名前と枚数、ユニバーサルの袋は主人公の名前を刷らない、両方入りは名前に「＋ユニバーサル」', () => {
    const label = { name: '残光剣士セラ', count: 3 }
    expect(packLines(label, { content: 'hero', finish: 'plain' })).toEqual(['残光剣士セラ', 'カード3枚入り'])
    expect(packLines(label, { content: 'hero', finish: 'boss' })).toEqual(['残光剣士セラ', 'カード3枚入り'])
    expect(packLines(label, { content: 'universal', finish: 'plain' })).toEqual(['ユニバーサル', 'カード3枚入り'])
    expect(packLines({ name: '残光剣士セラ', count: 1 }, { content: 'mixed', finish: 'plain' })).toEqual(['残光剣士セラ', '＋ユニバーサル 1枚入り'])
  })
})
