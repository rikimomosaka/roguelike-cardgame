import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  cardBudget, formatDeviation, formatPart, formatPoints, upgradeRatio, valueCard,
  type CardValueLookup, type CardValueSpec,
} from './cardValue.ts'

/** 組込データのカード（使用中のバージョン）。テストは `src/Client` から動かす。 */
function embeddedSpec(cardId: string): CardValueSpec {
  const file = resolve(process.cwd(), '../Core/Data/Cards', `${cardId}.json`)
  const card = JSON.parse(readFileSync(file, 'utf8')) as {
    activeVersion: string
    versions: { version: string; spec: CardValueSpec }[]
  }
  return (card.versions.find(v => v.version === card.activeVersion) ?? card.versions[0]).spec
}

const noCards: CardValueLookup = { isCurse: () => false, cardName: id => id }

it('見切は通常・強化とも固定ブロックと同じ基準で査定する', () => {
  for (const upgraded of [false, true]) {
    const value = valueCard(embeddedSpec('guardian_sylvie_ext_light_steps'), upgraded, noCards)
    expect(value.points).toBeCloseTo((upgraded ? 4 : 3) * 7 / 6)
    expect(value.parts[0].text).toContain('自身に見切')
  }
})

it('軽業は通常・強化ともドロー込み。0コストでブロック1ならエピック相当', () => {
  for (const upgraded of [false, true]) {
    expect(valueCard(embeddedSpec('guardian_common_parry'), upgraded, noCards).parts)
      .toContainEqual({ text: '軽業', points: 7 })
    const moon = valueCard(embeddedSpec('guardian_sylvie_moon_walk'), upgraded, noCards)
    expect(moon.parts).toContainEqual({ text: '軽業', points: 5 })
    expect(moon.points).toBeCloseTo(5 + (upgraded ? 2 : 1) * 7 / 6)
  }
})

describe('cardValue（カードの査定。監査ツールと管理画面が同じ物を使う）', () => {
  it.each([
    ['enhancer_ceres_flower_light', 17, 21],
    ['enhancer_ceres_spring_miracle', 29, 33],
  ] as const)('癒光を得るアーツ %s の通常・強化後を査定する', (id, normal, upgraded) => {
    const spec = embeddedSpec(id)
    expect(valueCard(spec, false, noCards)).toMatchObject({ isArts: true, points: normal, extras: [] })
    expect(valueCard(spec, true, noCards)).toMatchObject({ isArts: true, points: upgraded, extras: [] })
  })

  it('薬の本数と倍率を表示し、固定攻撃と区別して要判断に残す', () => {
    const spec = embeddedSpec('tactician_arle_ext_reaction_heat')
    expect(valueCard(spec, false, noCards)).toMatchObject({ points: 4, extras: ['単体（薬の本数×2）'] })
  })

  it('条件付きの追撃とターン開始時のアタックを通常の連撃と区別する', () => {
    const strike = valueCard(embeddedSpec('guardian_baldo_headbutt'), false, noCards)
    expect(strike.parts.map(p => p.text)).toEqual(['単体4', '条件付き 単体4'])
    const fort = valueCard(embeddedSpec('guardian_mireille_ext_wind_citadel'), false, noCards)
    expect(fort.extras).toContain('[OnTurnStart] 単体（自身のブロック×0.8）')
  })

  it('prices a block and a momentum effect, and keeps the momentum calculation visible', () => {
    const spec: CardValueSpec = {
      rarity: 1, cardType: 'Skill', cost: 1,
      effects: [
        { action: 'block', scope: 'self', amount: 3 },
        { action: 'buff', scope: 'self', name: 'afterimage', amount: 1, maxComboMin: 3 },
      ],
    }

    const value = valueCard(spec, false, noCards)

    expect(value.points).toBeCloseTo(7.5)
    expect(value.budget).toBe(7)
    expect(formatPoints(value.points)).toBe('7.5')
    expect(formatDeviation(value.deviation)).toBe('+7%')
    expect(value.parts.map(formatPart)).toEqual([
      'ブロック3 (3.5)',
      '乗勢3: 自身に残光1 (8×0.5 = 4)',
    ])
    expect(value.extras).toEqual([])
  })

  it('matches the audit numbers for the three afterimage skills in the embedded data', () => {
    const form = valueCard(embeddedSpec('striker_sera_ext_afterimage_form'), false, noCards)
    const link = valueCard(embeddedSpec('striker_sera_ext_afterglow_link'), false, noCards)
    const breath = valueCard(embeddedSpec('striker_sera_ext_moonshadow_breath'), false, noCards)

    expect([formatPoints(form.points), formatPoints(form.budget!)]).toEqual(['7.5', '7'])
    expect([formatPoints(link.points), formatPoints(link.budget!)]).toEqual(['20.7', '21'])
    expect([formatPoints(breath.points), formatPoints(breath.budget!)]).toEqual(['10', '8.8'])
    expect(formatDeviation(breath.deviation)).toBe('+14%')
    expect(breath.parts.map(formatPart)).toEqual(['自身に残光1 (8)', '1枚引く (3)', '喪失 (-1)'])
  })

  it('values the upgraded version on its own effects, keywords and cost', () => {
    // 強化で喪失が消えるカード（通常は −1 点が入り、強化後は入らない）。
    const spec: CardValueSpec = {
      rarity: 2, cardType: 'Skill', cost: 0,
      keywords: ['exhaust'], upgradedKeywords: [],
      effects: [{ action: 'buff', scope: 'self', name: 'afterimage', amount: 1 }],
      upgradedEffects: [{ action: 'buff', scope: 'self', name: 'afterimage', amount: 1 }],
    }

    const normal = valueCard(spec, false, noCards)
    const upgraded = valueCard(spec, true, noCards)

    expect(normal.parts.map(formatPart)).toEqual(['自身に残光1 (8)', '喪失 (-1)'])
    expect(upgraded.parts.map(formatPart)).toEqual(['自身に残光1 (8)'])
    expect(upgraded.points).toBe(8)
    expect(upgraded.budget).toBe(5)
    expect(upgradeRatio(normal, upgraded)).toBeCloseTo(8 / 7)
  })

  it('matches the audit numbers for hazy afterglow and the upgraded moonshadow breath', () => {
    const hazy = valueCard(embeddedSpec('striker_sera_hazy_afterglow'), false, noCards)
    const breath = valueCard(embeddedSpec('striker_sera_ext_moonshadow_breath'), true, noCards)

    expect(hazy.parts.map(formatPart)).toEqual(['ブロック3 (3.5)', '自身に残光1 (8)'])
    expect([formatPoints(hazy.points), formatPoints(hazy.budget!)]).toEqual(['11.5', '8.8'])
    expect(formatDeviation(hazy.deviation)).toBe('+31%')
    expect(breath.parts.map(formatPart)).toEqual(['自身に残光1 (8)', '2枚引く (7)', '喪失 (-1)'])
    expect([formatPoints(breath.points), formatPoints(breath.budget!)]).toEqual(['14', '8.8'])
  })

  it('uses the upgraded cost for the upgraded budget', () => {
    const spec: CardValueSpec = {
      rarity: 2, cardType: 'Attack', cost: 2, upgradedCost: 1,
      effects: [{ action: 'attack', scope: 'single', side: 'enemy', amount: 14 }],
    }

    expect(valueCard(spec, false, noCards).budget).toBeCloseTo(17.5)
    expect(valueCard(spec, true, noCards).budget).toBeCloseTo(8.75)
  })

  it('lists effects it cannot price and leaves them out of the points', () => {
    const spec: CardValueSpec = {
      rarity: 1, cardType: 'Skill', cost: 1,
      effects: [
        { action: 'draw', scope: 'self', amount: 1 },
        { action: 'upgrade', scope: 'self', amount: 0, select: 'all', pile: 'hand' },
      ],
    }

    const value = valueCard(spec, false, noCards)

    expect(value.points).toBe(3)
    expect(value.extras).toEqual(['手札を全て強化'])
    expect(value.parts.filter(part => !part.judge).map(formatPart)).toEqual(['1枚引く (3)'])
  })

  // 2026-12-13 改訂: 除外はデッキを薄くする得がある。捨てるのは純粋な損。ドローは枚数が増えるほど 1 枚が重い。
  const pointsOf = (spec: Partial<CardValueSpec>) =>
    valueCard({ rarity: 1, cardType: 'Skill', cost: 1, effects: [], ...spec }, false, noCards)

  it.each([
    [1, 3], [2, 7], [3, 12], [4, 17], [5, 22],
  ])('prices drawing %i card(s) at %i points (more per card as the count grows)', (count, points) => {
    const value = pointsOf({ effects: [{ action: 'draw', scope: 'self', amount: count }] })

    expect(value.points).toBe(points)
    expect(value.parts.map(formatPart)).toEqual([`${count}枚引く (${points})`])
  })

  it('applies the momentum rate to the total of a multi-card draw', () => {
    const value = pointsOf({ effects: [{ action: 'draw', scope: 'self', amount: 2, maxComboMin: 3 }] })

    expect(value.parts.map(formatPart)).toEqual(['乗勢3: 2枚引く (7×0.5 = 3.5)'])
  })

  it.each([
    ['choose', 1, 1, '手札を選んで1枚除外 (1)'],
    ['choose', 2, 2, '手札を選んで2枚除外 (2)'],
    ['all', 0, 2, '手札を全て除外 (2)'],
    ['random', 1, -1, '手札をランダムに1枚除外 (-1)'],
    ['random', 3, 0, '手札をランダムに3枚除外 (0)'],
  ])('prices exhausting from hand (%s, %i) at %i', (select, amount, points, text) => {
    const value = pointsOf({ effects: [{ action: 'exhaustCard', scope: 'self', amount, select, pile: 'hand' }] })

    expect(value.points).toBe(points)
    expect(value.parts.map(formatPart)).toEqual([text])
    expect(value.extras).toEqual([])
  })

  it('prices each sacrifice at -2 and keeps exhaust at -1', () => {
    expect(pointsOf({ keywords: ['sacrifice'] }).parts.map(formatPart)).toEqual(['代償1 (-2)'])
    expect(pointsOf({ keywords: ['exhaust'] }).parts.map(formatPart)).toEqual(['喪失 (-1)'])
    expect(pointsOf({ keywords: ['sacrifice', 'sacrifice'] }).parts.map(formatPart)).toEqual(['代償2 (-4)'])
    expect(pointsOf({ keywords: ['sacrifice', 'sacrifice', 'sacrifice'] }).parts.map(formatPart)).toEqual(['代償3 (-6)'])
  })

  it('keeps discarding a pure cost: random -1 per card, chosen -0.5 per card', () => {
    const random = pointsOf({ effects: [{ action: 'discard', scope: 'self', amount: 1, select: 'random' }] })
    const chosen = pointsOf({ effects: [{ action: 'discard', scope: 'self', amount: 2, select: 'choose' }] })

    expect(random.parts.map(formatPart)).toEqual(['ランダムに1枚捨てる (-1)'])
    expect(chosen.parts.map(formatPart)).toEqual(['選んで2枚捨てる (-1)'])
    expect(chosen.extras).toEqual([])
  })

  it('shows the rates of multi-hit and all-target attacks as the calculation', () => {
    const spec: CardValueSpec = {
      rarity: 1, cardType: 'Attack', cost: 1,
      effects: [
        { action: 'attack', scope: 'single', side: 'enemy', amount: 3 },
        { action: 'attack', scope: 'single', side: 'enemy', amount: 3 },
        { action: 'attack', scope: 'all', side: 'enemy', amount: 6 },
        { action: 'attack', scope: 'single', side: 'enemy', amountSource: 'selfAttack', amountScalePercent: 130 },
      ],
    }

    const value = valueCard(spec, false, noCards)

    expect(value.parts.map(formatPart)).toEqual([
      '単体3×2 (3×2÷0.9 = 6.7)',
      '全体6 (6÷0.75 = 8)',
      '単体 攻撃力×1.3 (7×1.3 = 9.1)',
    ])
  })

  it('doubles a buff for all allies and shows it', () => {
    const spec: CardValueSpec = {
      rarity: 1, cardType: 'Skill', cost: 1,
      effects: [{ action: 'buff', scope: 'all', side: 'ally', name: 'vigor', amount: 1 }],
    }

    expect(valueCard(spec, false, noCards).parts.map(formatPart)).toEqual(['味方全体に元気1 (4×2 = 8)'])
  })

  it('prices adding a curse by where it goes, using the card lookup', () => {
    const lookup: CardValueLookup = { isCurse: id => id === 'curse_x', cardName: () => '断絶' }
    const spec: CardValueSpec = {
      rarity: 1, cardType: 'Skill', cost: 1,
      effects: [
        { action: 'addCard', scope: 'self', amount: 1, cardRefId: 'curse_x', pile: 'discard' },
        { action: 'addCard', scope: 'self', amount: 1, cardRefId: 'other', pile: 'hand' },
      ],
    }

    const value = valueCard(spec, false, lookup)

    expect(value.parts.map(part => part.text)).toEqual(['カース「断絶」1枚を捨札へ', 'カード追加（other を手札へ）'])
    expect(value.points).toBe(-2)
    expect(value.extras).toEqual(['カード追加（other を手札へ）'])
  })

  it('gives arts no deviation and cards without a cost no budget', () => {
    const arts: CardValueSpec = {
      rarity: 2, cardType: 'Power', cost: 1,
      effects: [{ action: 'buff', scope: 'self', name: 'strength', amount: 1 }],
    }
    const unplayable: CardValueSpec = { rarity: 1, cardType: 'Skill', cost: null, effects: [] }

    expect(valueCard(arts, false, noCards).deviation).toBeNull()
    expect(valueCard(arts, false, noCards).budget).toBeCloseTo(8.75)
    expect(valueCard(unplayable, false, noCards).budget).toBeNull()
    expect(cardBudget(0, 3)).toBe(6)
  })

  it('does not throw on a half-edited document', () => {
    const spec = { rarity: 1, cardType: 'Skill', cost: 1, effects: [null, 'x', { action: 'block' }] } as unknown as CardValueSpec

    expect(() => valueCard(spec, false, noCards)).not.toThrow()
  })

  it('is the only place the audit tool gets its numbers from', () => {
    const tool = readFileSync(resolve(process.cwd(), '../../tools/card-value-audit.mjs'), 'utf8').replace(/\r\n/g, '\n')

    expect(tool).toContain("from '../src/Client/src/cardValue/cardValue.ts'")
    // 点数の表・率を監査ツール側に持たない（二重に持つと、片方だけ直して食い違う）。
    expect(tool).not.toMatch(/const (POINTS|MOMENTUM_RATE|MULTI_RATE|ATK_PER_COST|RARITY)\b/)
    expect(tool).not.toMatch(/function (assess|effectParts|attackPart|statusPart)\b/)
  })
})
