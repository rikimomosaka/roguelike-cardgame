import { describe, expect, it } from 'vitest'
import type { CardCatalog, CardCatalogEntry } from '../../../api/catalog'
import type { BestiaryCharacterDto, BestiaryDto, EnemyCatalogEntryDto } from '../../../api/types'
import {
  CODEX_TABS, NO_FILTER, NO_FIND, byRarity, codexCards, countCards, deckIds, endedAt, filterCards, fitSprite, foeShelves, foeWords, isUnitMet, matches, personWords, tallyOf, toggled,
} from './codexModel'

const entry = (id: string, over: Partial<CardCatalogEntry> = {}): CardCatalogEntry => ({
  id, name: id, displayName: null, rarity: 1, cardType: 'Attack', cost: 1, upgradedCost: null, upgradable: true,
  description: '敵単体に[N:6]アタック。', upgradedDescription: null, poolKinds: ['Reward'], poolClass: 'Striker', ...over,
})
const catalog: CardCatalog = Object.fromEntries([
  entry('striker_cut', { name: '斬る' }),
  entry('universal_shield', { name: '盾', cardType: 'Skill', rarity: 2, poolClass: 'Universal', description: '自身に[N:5]ブロック。' }),
  entry('universal_basic_attack', { name: '攻撃の基本', poolKinds: ['Basic'], poolClass: 'Universal' }),
  entry('striker_basic_attack', { name: '攻撃の基本', poolKinds: ['Basic'] }),
  entry('curse_break', { name: '断絶', cardType: 'Curse', rarity: 5, poolKinds: [], poolClass: null }),
  entry('enemy_bite', { poolClass: 'Enemy' }),
].map(card => [card.id, card]))
const all = Object.keys(catalog)

describe('codexCards', () => {
  const cards = codexCards(all, ['striker_cut', 'striker_basic_attack'], catalog, {})

  it('敵専用のカードは並べず、全クラス共通の基本カードは 1 枚にまとめる', () => {
    expect(cards.map(card => card.id)).toEqual(['striker_cut', 'universal_shield', 'universal_basic_attack', 'curse_break'])
    expect(cards.find(card => card.sharedBasic)).toMatchObject({ known: true, shelf: 'basic' })
  })

  it('報酬に出ないカードは「プール外」に入れる', () => {
    expect(cards.find(card => card.id === 'curse_break')).toMatchObject({ shelf: 'other', type: 'curse', rarity: 't', known: false })
  })

  it('絞り込みは重ねて効き、まだ見ていないカードは検索に出さない', () => {
    expect(filterCards(cards, NO_FILTER)).toHaveLength(4)
    expect(filterCards(cards, { ...NO_FILTER, shelves: ['Universal'], types: ['skill'] }).map(card => card.id)).toEqual(['universal_shield'])
    expect(filterCards(cards, { ...NO_FILTER, met: 'met' }).map(card => card.id)).toEqual(['striker_cut', 'universal_basic_attack'])
    expect(filterCards(cards, { ...NO_FILTER, met: 'unmet' }).map(card => card.id)).toEqual(['universal_shield', 'curse_break'])
    expect(filterCards(cards, { ...NO_FILTER, query: ' 斬る ' }).map(card => card.id)).toEqual(['striker_cut'])
    // 盾はまだ見ていない: 名前で探しても出さない。
    expect(filterCards(cards, { ...NO_FILTER, query: '盾' })).toEqual([])
  })

  it('所属・種類・レアリティは、いくつでも選べる', () => {
    const ids = (filter: Partial<typeof NO_FILTER>) => filterCards(cards, { ...NO_FILTER, ...filter }).map(card => card.id)
    expect(ids({ shelves: ['Striker', 'other'] })).toEqual(['striker_cut', 'curse_break'])
    expect(ids({ types: ['skill', 'curse'] })).toEqual(['universal_shield', 'curse_break'])
    expect(ids({ rarities: ['c', 'r'] })).toEqual(['striker_cut', 'universal_shield', 'universal_basic_attack'])
    expect(toggled(['a', 'b'], 'a')).toEqual(['b'])
    expect(toggled(['b'], 'a')).toEqual(['b', 'a'])
  })

  it('カタログを読み込む前でも壊れない', () => {
    expect(codexCards(all, [], null, {}).map(card => card.id)).not.toContain('enemy_bite')
  })
})

describe('主人公の旅で出るカード', () => {
  const person = (id: string, characterClass: BestiaryCharacterDto['characterClass'], playable = true) =>
    ({ id, name: id, isDiscovered: true, characterClass, playable, actions: [] }) as unknown as BestiaryCharacterDto
  const pool: CardCatalog = Object.fromEntries([
    entry('wide', { code: 'SXWCA01' }),
    entry('of_sera', { code: 'S1PCA01', eligibleCharacterIds: ['sera'] }), entry('of_shion', { code: 'S2PCA01', eligibleCharacterIds: ['shion'] }),
    entry('of_later', { code: 'S3PCA01', eligibleCharacterIds: ['later'] }),
    entry('shared_by_shion', { code: 'S2KCA01' }), entry('shared_by_later', { code: 'S3KCA01' }),
    entry('anyone', { code: 'UXWCA01', poolClass: 'Universal' }), entry('wall', { code: 'GXWCA01', poolClass: 'Guardian' }),
  ].map(card => [card.id, card]))
  const cards = codexCards(Object.keys(pool), [], pool, {}, [person('sera', 'Striker'), person('shion', 'Striker'), person('later', 'Striker', false), person('mireille', 'Guardian')])
  const of = (hero: string) => filterCards(cards, { ...NO_FILTER, hero }).map(card => card.id)

  it('自分の専用と、同じクラスの汎用・もう旅に出られる人の共有・ユニバーサルだけが残る', () => {
    expect(of('sera')).toEqual(['wide', 'of_sera', 'shared_by_shion', 'anyone'])
    expect(of('shion')).toEqual(['wide', 'of_shion', 'shared_by_shion', 'anyone'])
    expect(of('mireille')).toEqual(['wall', 'anyone'])
  })

  it('管理番号を持つ', () => expect(cards.find(card => card.id === 'wide')?.code).toBe('SXWCA01'))
})

describe('棚の上で探す', () => {
  it('まだ出会っていない物は、検索では出さず、「まだ」では出す', () => {
    const [met, unmet] = [{ known: true, search: '燃える剣' }, { known: false, search: '燃える盾' }]
    expect([met, unmet].filter(item => matches(item, { ...NO_FIND, query: ' 燃える ' }))).toEqual([met])
    expect([met, unmet].filter(item => matches(item, { ...NO_FIND, met: 'unmet' }))).toEqual([unmet])
    expect([met, unmet].filter(item => matches(item, NO_FIND))).toHaveLength(2)
    expect(matches(met, { query: '剣', met: 'unmet' })).toBe(false)
  })

  it('モンスターは、使うカードの名前と効果でも、ユニットは、技の文でも探せる', () => {
    const wolf = { id: 'wolf', name: '狼', description: '群れで狩る', deck: [{ cardId: 'bite', count: 2 }], openingActions: ['howl'] } as unknown as EnemyCatalogEntryDto
    const moves: CardCatalog = Object.fromEntries([entry('bite', { description: '敵単体に[N:6]アタック。' }), entry('howl', { description: '自身に[S:strength][N:1]を付与。' })].map(card => [card.id, card]))
    const words = foeWords(wolf, moves, { bite: 'かみつき', howl: '遠吠え' })
    for (const word of ['狼', '群れ', 'かみつき', '6アタック', '遠吠え', '攻勢']) expect(words).toContain(word)
    const sera = { name: 'セラ', description: '剣士', traitName: '残光の軌跡', traitEffects: '終撃を使う', actions: [{ name: '瞬歩', description: '[N:1]枚引く。' }] } as unknown as BestiaryCharacterDto
    for (const word of ['セラ', '残光の軌跡', '終撃', '瞬歩', '1枚引く']) expect(personWords(sera, {})).toContain(word)
  })
})

describe('byRarity', () => {
  it('空の段を出さず、前の段までの数を持つ', () => {
    const shelves = byRarity(['r', 'c', 'l', 'c'] as const, rarity => rarity)
    expect(shelves.map(({ id, start, items }) => [id, start, items.length])).toEqual([['c', 0, 2], ['r', 2, 1], ['l', 3, 1]])
  })

  it('レアリティの分からない物はコモンの段へ', () => {
    expect(byRarity(['x'], () => undefined)[0].id).toBe('c')
  })
})

describe('foeShelves', () => {
  const enemy = (id: string, act: number, tier: EnemyCatalogEntryDto['tier']): EnemyCatalogEntryDto =>
    ({ id, name: id, imageId: id, hp: 10, initialMoveId: '', heightTier: 1, act, tier })
  const enemies = Object.fromEntries([
    enemy('dragon', 2, 'Boss'), enemy('bat', 1, 'Weak'), enemy('ogre', 1, 'Elite'), enemy('ant', 1, 'Weak'), enemy('knight', 2, 'Strong'),
  ].map(foe => [foe.id, foe]))

  it('層ごとに、弱い順で並べる', () => {
    const shelves = foeShelves(['dragon', 'ogre', 'bat', 'ant', 'knight'], ['bat'], enemies)
    expect(shelves.map(shelf => [shelf.act, shelf.foes.map(foe => foe.id)])).toEqual([[1, ['ant', 'bat', 'ogre']], [2, ['knight', 'dragon']]])
    expect(shelves[0].foes.filter(foe => foe.known).map(foe => foe.id)).toEqual(['bat'])
  })

  it('棲む層の分からない敵は最後の棚に置く', () => {
    expect(foeShelves(['ghost', 'bat'], [], enemies).map(shelf => shelf.act)).toEqual([1, 0])
  })
})

describe('行動デッキ', () => {
  it('枚数ぶん並べ、同じカードを 1 枚にまとめ直せる', () => {
    const entries = [['a', 3], ['b', 1]] as const
    const ids = deckIds(entries.map(([cardId, count]) => ({ cardId, count, upgraded: false, priority: 0 })))
    expect(ids).toEqual(['a', 'a', 'a', 'b'])
    expect(countCards(ids)).toEqual([{ id: 'a', count: 3 }, { id: 'b', count: 1 }])
    expect(deckIds(null)).toEqual([])
  })
})

describe('fitSprite', () => {
  const metrics = { centerY: 0.5, footprint: 40, left: 44, top: 60, bottom: 122 }
  it('体が皿に収まり、体の真ん中が皿の真ん中に来る', () => {
    const style = fitSprite(metrics, 240, 0.8)
    const scale = Number(style.width) / 128
    expect(scale * 2).toBe(Math.round(scale * 2))
    expect((122 - 60 + 1) * scale).toBeLessThanOrEqual(240 * 0.8)
    expect(Number(style.left) + (44 + 20) * scale).toBeCloseTo(120, 0)
    expect(style.imageRendering).toBe('pixelated')
  })

  it('小さい皿では、なめらかに縮める', () => {
    const style = fitSprite({ ...metrics, footprint: 120, left: 4 }, 74, 0.9)
    expect(Number(style.width)).toBeLessThan(128)
    expect(style.imageRendering).toBe('auto')
  })
})

describe('tallyOf', () => {
  it('図鑑に載る物だけを数える', () => {
    const bestiary = {
      schemaVersion: 1, discoveredCardBaseIds: [], discoveredRelicIds: ['a', '消えたレリック'], discoveredPotionIds: [], encounteredEnemyIds: ['x'],
      allKnownCardBaseIds: [], allKnownRelicIds: ['a', 'b'], allKnownPotionIds: ['p'], allKnownEnemyIds: ['x'], playerCharacters: [], allyCharacters: [],
    } satisfies BestiaryDto
    expect(tallyOf(bestiary, [])).toMatchObject({ relics: { known: 1, total: 2 }, potions: { known: 0, total: 1 }, enemies: { known: 1, total: 1 } })
  })

  it('タブの名前は「ユニット」（内側の ID は people のまま）。出会った数は、isUnitMet で数える', () => {
    expect(CODEX_TABS.find(tab => tab.id === 'people')?.label).toBe('ユニット')
    const unit = (id: string, isDiscovered: boolean) => ({ id, isDiscovered }) as BestiaryCharacterDto
    expect(isUnitMet(unit('a', true))).toBe(true)
    expect(isUnitMet(unit('b', false))).toBe(false)
    const bestiary = {
      schemaVersion: 1, discoveredCardBaseIds: [], discoveredRelicIds: [], discoveredPotionIds: [], encounteredEnemyIds: [],
      allKnownCardBaseIds: [], allKnownRelicIds: [], allKnownPotionIds: [], allKnownEnemyIds: [], allyCharacters: [],
      playerCharacters: [unit('a', true), unit('b', false), unit('c', true)],
    } satisfies BestiaryDto
    expect(tallyOf(bestiary, []).people).toEqual({ known: 2, total: 3 })
  })
})

describe('endedAt', () => {
  it('日付を日本語で出し、読めない時はそのまま出す', () => {
    expect(endedAt('2026-12-22T03:04:00Z')).toMatch(/^2026年12月2[12]日 \d{1,2}:\d{2}$/)
    expect(endedAt('いつか')).toBe('いつか')
  })
})
