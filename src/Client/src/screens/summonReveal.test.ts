import { describe, expect, it } from 'vitest'
import type { SummonCardCatalog } from '../api/summonCards'
import {
  buildRevealBeats, buildSummonReveal, flyTokenOf, REVEAL_CARD_PARTS, revealHeat, revealRowsAfter, rollDurationMs,
  type RevealBeat,
} from './summonReveal'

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

describe('fake-out and promotion', () => {
  const lottery: SummonCardCatalog = {
    ...meta,
    sources: {
      ...meta.sources,
      slime_king: { ...meta.sources.slime_king, minRarity: 3 },
    },
    bonuses: { ...meta.bonuses, own_strength_2: '自身の召喚ユニットに攻勢2' },
    bonusMinRarity: { own_strength_1: 1, own_draw_1: 1, own_strength_2: 3 },
    maxBonusCountByRarity: { 1: 0, 2: 1, 3: 2, 4: 3 },
  }
  /** 並べた値を順に返す乱数。足りなくなったら 0.99（= 嘘をつかない）。 */
  const sequence = (...values: number[]) => {
    let i = 0
    return () => (i < values.length ? values[i++] : 0.99)
  }
  const kinds = (beats: RevealBeat[]) => beats.map(beat => `${beat.promotion ? '^' : ''}${beat.step.kind}@${beat.row}`)

  it('with no fake-out the beats are the plain steps, one row each', () => {
    const beats = buildRevealBeats('summon.jaw_worm.r3.c0.hf.own_strength_1+own_draw_1', lottery, () => 0.99)!

    expect(kinds(beats)).toEqual(['source@0', 'rarity@1', 'cost@2', 'bonus@3', 'bonus@4'])
    expect(revealRowsAfter(beats, beats.length)).toEqual(buildSummonReveal('summon.jaw_worm.r3.c0.hf.own_strength_1+own_draw_1', lottery))
  })

  it('a faked cost first shows the worse cost the lottery could give, then the same row is rolled again into the real one', () => {
    // レアリティ: 嘘なし(0.9)／コスト: 嘘(0.1)／追加効果: 嘘なし(0.9)／コストの値(0)
    const beats = buildRevealBeats('summon.jaw_worm.r2.c0.hf.own_strength_1', lottery, sequence(0.9, 0.1, 0.9, 0))!

    expect(kinds(beats)).toEqual(['source@0', 'rarity@1', 'cost@2', 'bonus@3', '^cost@2'])
    expect(beats[2].step).toMatchObject({ kind: 'cost', cost: 1, luck: 0 })
    expect(beats[4].step).toMatchObject({ kind: 'cost', cost: 0, luck: 1 })
    expect(revealRowsAfter(beats, 4)[2]).toMatchObject({ cost: 1 })
    expect(revealRowsAfter(beats, 5)[2]).toMatchObject({ cost: 0 })
  })

  it('a cost at the base has nothing worse to show, so it is never faked', () => {
    const beats = buildRevealBeats('summon.jaw_worm.r1.c1.hf', lottery, () => 0)!
    expect(kinds(beats)).toEqual(['source@0', 'rarity@1', 'cost@2', 'noBonus@3'])
  })

  it('a faked rarity never goes below what that enemy can drop', () => {
    // ボスはエピック以上: レジェンダリーの嘘はエピックだけ。エピックは嘘にできない。
    const legendary = buildRevealBeats('summon.slime_king.r4.c3.hf', lottery, sequence(0.1, 0.9, 0.9, 0))!
    expect(legendary[1].step).toMatchObject({ kind: 'rarity', rarity: 3, luck: 2 })
    expect(kinds(legendary).at(-1)).toBe('^rarity@1')
    expect(legendary.at(-1)!.step).toMatchObject({ rarity: 4, luck: 3 })

    const epic = buildRevealBeats('summon.slime_king.r3.c3.hf', lottery, () => 0)!
    expect(epic.some(beat => beat.promotion)).toBe(false)
  })

  it('a faked bonus count hides later bonuses and never shows a wrong one; the hidden ones are added at the promotion', () => {
    // 追加効果だけ嘘: 2 つのうち 1 つだけ見せる（数の値 0.5 → 1 つ）。
    const beats = buildRevealBeats('summon.jaw_worm.r3.c1.hf.own_strength_1+own_draw_1', lottery, sequence(0.9, 0.9, 0.1, 0.5))!

    expect(kinds(beats)).toEqual(['source@0', 'rarity@1', 'cost@2', 'bonus@3', '^bonus@4'])
    expect(beats[3].step).toMatchObject({ id: 'own_strength_1' })
    expect(beats[4].step).toMatchObject({ id: 'own_draw_1', luck: 2 })
  })

  it('hiding every bonus shows "none" first, and the promotion rolls that row again into the first bonus', () => {
    const beats = buildRevealBeats('summon.jaw_worm.r2.c1.hf.own_strength_1', lottery, sequence(0.9, 0.9, 0.1, 0))!

    expect(kinds(beats)).toEqual(['source@0', 'rarity@1', 'cost@2', 'noBonus@3', '^bonus@3'])
    expect(revealRowsAfter(beats, beats.length).map(step => step.kind)).toEqual(['source', 'rarity', 'cost', 'bonus'])
  })

  it('a faked rarity only shows bonuses that rarity could have', () => {
    // エピック（追加効果 2 つ、2 つ目はエピック以上の物）をレアに見せる: レアは 1 つまで、エピック以上の物は見せない。
    const beats = buildRevealBeats('summon.jaw_worm.r3.c1.hf.own_strength_1+own_strength_2', lottery, sequence(0.1, 0.9, 0.9, 0.99))!

    expect(beats[1].step).toMatchObject({ rarity: 2 })
    expect(kinds(beats)).toEqual(['source@0', 'rarity@1', 'cost@2', 'bonus@3', '^rarity@1', '^bonus@4'])

    // コモンに見せる時は、追加効果は 1 つも見せない。
    const common = buildRevealBeats('summon.jaw_worm.r3.c1.hf.own_strength_1+own_strength_2', lottery, sequence(0.1, 0.9, 0.9, 0))!
    expect(common[1].step).toMatchObject({ rarity: 1 })
    expect(kinds(common)).toEqual(['source@0', 'rarity@1', 'cost@2', 'noBonus@3', '^rarity@1', '^bonus@3', '^bonus@4'])
  })

  it('promotions come in the order rarity, cost, bonuses, after every first result is out', () => {
    const beats = buildRevealBeats('summon.jaw_worm.r3.c0.hf.own_strength_1+own_draw_1', lottery, () => 0)!

    const first = beats.findIndex(beat => beat.promotion)
    expect(beats.slice(first).every(beat => beat.promotion)).toBe(true)
    expect(beats.slice(first).map(beat => beat.step.kind)).toEqual(['rarity', 'cost', 'bonus', 'bonus'])
  })
})
