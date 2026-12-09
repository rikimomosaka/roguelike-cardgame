import { describe, expect, it } from 'vitest'
import type { SummonCardCatalog } from '../api/summonCards'
import { buildSummonReveal, flyTokenOf, REVEAL_CARD_PARTS, revealHeat, rollDurationMs } from './summonReveal'

const meta: SummonCardCatalog = {
  sources: {
    jaw_worm: {
      id: 'jaw_worm', name: 'ジョウ・ワーム', imageId: 'jaw_worm', hp: 46, isEnemy: true,
      descriptionTemplate: '召喚({hp}/46)', tier: 'Weak', baseCost: 1,
    },
    slime_king: {
      id: 'slime_king', name: 'スライムキング', imageId: 'slime_king', hp: 200, isEnemy: true,
      descriptionTemplate: '召喚({hp}/200)', tier: 'Boss', baseCost: 3,
    },
  },
  bonuses: { own_strength_1: '自身の召喚ユニットに攻勢1', own_draw_1: '自身の召喚ユニットが1枚引く' },
}

describe('buildSummonReveal', () => {
  it('reveals who dropped, then rarity, cost, and each bonus from the top', () => {
    const steps = buildSummonReveal('summon.slime_king.r4.c2.hf.own_strength_1+own_draw_1', meta)!

    expect(steps.map(step => step.kind)).toEqual(['source', 'rarity', 'cost', 'bonus', 'bonus'])
    expect(steps[0]).toMatchObject({ kind: 'source', name: 'スライムキング', tierLabel: 'ボス', luck: 3 })
    expect(steps[1]).toMatchObject({ kind: 'rarity', label: 'レジェンダリー', luck: 3 })
    // コストは基本より下がった分だけ運がよい。
    expect(steps[2]).toMatchObject({ kind: 'cost', cost: 2, baseCost: 3, luck: 1 })
    // 追加効果は、数が増えるほど派手にする（1 つ目 = 1、2 つ目 = 2）。
    expect(steps[3]).toMatchObject({ kind: 'bonus', text: '自身の召喚ユニットに攻勢1', luck: 1 })
    expect(steps[4]).toMatchObject({ kind: 'bonus', text: '自身の召喚ユニットが1枚引く', luck: 2 })
  })

  it('a plain drop has no lucky step and says there is no bonus', () => {
    const steps = buildSummonReveal('summon.jaw_worm.r1.c1.hf', meta)!

    expect(steps.map(step => step.kind)).toEqual(['source', 'rarity', 'cost', 'noBonus'])
    expect(steps.every(step => step.luck === 0)).toBe(true)
    expect(steps[0]).toMatchObject({ tierLabel: '通常（弱）' })
    expect(steps[1]).toMatchObject({ label: 'コモン' })
    expect(revealHeat(steps, steps.length)).toBe(0)
  })

  it('returns null for a card it cannot read', () => {
    expect(buildSummonReveal('summon.unknown.r1.c1.hf', meta)).toBeNull()
    expect(buildSummonReveal('card_strike', meta)).toBeNull()
  })

  it('skips a bonus the config no longer has', () => {
    const steps = buildSummonReveal('summon.jaw_worm.r2.c1.hf.removed_bonus', meta)!
    expect(steps.map(step => step.kind)).toEqual(['source', 'rarity', 'cost', 'noBonus'])
  })
})

describe('what flies into the card', () => {
  it('the name comes with who dropped it; rarity only brings its colour to the name', () => {
    const steps = buildSummonReveal('summon.slime_king.r4.c2.hf.own_strength_1', meta)!

    expect(REVEAL_CARD_PARTS.source).toContain('name')
    expect(REVEAL_CARD_PARTS.rarity[0]).toBe('name')
    // レアリティは「レジェンダリー」の字ではなく、色の玉が名前へ飛ぶ。
    expect(flyTokenOf(steps[1])).toEqual({ kind: 'orb', rarity: 4 })
    expect(flyTokenOf(steps[0])).toEqual({ kind: 'text' })
    expect(flyTokenOf(steps[2])).toEqual({ kind: 'text' })
  })
})

describe('revealHeat', () => {
  it('rises only with what has been shown so far', () => {
    const steps = buildSummonReveal('summon.slime_king.r4.c2.hf.own_strength_1+own_draw_1', meta)!
    expect(revealHeat(steps, 0)).toBe(0)
    expect(revealHeat(steps, 1)).toBe(3)
    expect(revealHeat(steps, 2)).toBe(6)
    expect(revealHeat(steps, 5)).toBe(10)
  })
})

describe('rollDurationMs', () => {
  it('holds a luckier result longer, and does not wait when motion is off', () => {
    expect(rollDurationMs(3, 'full')).toBeGreaterThan(rollDurationMs(0, 'full'))
    expect(rollDurationMs(3, 'reduced')).toBeLessThan(rollDurationMs(0, 'full'))
    expect(rollDurationMs(3, 'off')).toBe(0)
  })
})
