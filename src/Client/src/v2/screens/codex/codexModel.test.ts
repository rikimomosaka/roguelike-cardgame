import { describe, expect, it } from 'vitest'
import type { CardCatalog, CardCatalogEntry } from '../../../api/catalog'
import type { BestiaryCharacterDto, BestiaryDto, EnemyCatalogEntryDto } from '../../../api/types'
import {
  CODEX_TABS, NO_FILTER, NO_FIND, byRarity, codexCards, countCards, deckIds, endedAt, filterCards, foeShelves, foeWords, isUnitMet, matches, nicheSprite, personWords, tallyOf, toggled,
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

  it('エネミーは、使うカードの名前と効果でも、ユニットは、技の文でも探せる', () => {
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
    ({ id, name: id, imageId: id, hp: 10, initialMoveId: '', heightTier: 1, act, tier,
      layers: [act], patterns: act === 1 ? [(id === 'vow_lion' || id === 'wax_moth') ? 'wa-forest-shrine' : 'legacy'] : [] })
  // vow_lion・wax_moth は、森の祠に出る相手（patterns が wa-forest-shrine）。
  const enemies = Object.fromEntries([
    enemy('dragon', 2, 'Boss'), enemy('bat', 1, 'Normal'), enemy('ogre', 1, 'Elite'), enemy('ant', 3, 'Normal'), enemy('knight', 2, 'Normal'), enemy('vow_lion', 1, 'Boss'),
    enemy('wax_moth', 1, 'Normal'),
  ].map(foe => [foe.id, foe]))

  it('敵タイプごとの棚に分け（弱い順）、棚の中は層の順（森の祠・第1層・第2層・第3層）に並べる', () => {
    const shelves = foeShelves(['dragon', 'ogre', 'bat', 'ant', 'knight', 'vow_lion', 'wax_moth'], ['bat'], enemies)
    expect(shelves.map(shelf => [shelf.tier, shelf.foes.map(foe => foe.id)])).toEqual([
      ['Normal', ['wax_moth', 'bat', 'knight', 'ant']], ['Elite', ['ogre']], ['Boss', ['vow_lion', 'dragon']],
    ])
    expect(shelves[0].foes.map(foe => foe.layers)).toEqual([['shrine'], ['act1'], ['act2'], ['act3']])
    expect(shelves[0].foes.filter(foe => foe.known).map(foe => foe.id)).toEqual(['bat'])
  })

  it('カタログに無い敵は、タイプも層も決めず、最後の棚に置く', () => {
    const shelves = foeShelves(['ghost', 'bat'], [], enemies)
    expect(shelves.map(shelf => shelf.tier)).toEqual(['Normal', null])
    expect(shelves[1].foes[0]).toMatchObject({ id: 'ghost', enemy: null, layers: [] })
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

describe('nicheSprite', () => {
  /** 体の箱（ますの内のりを 1 とした、左・上・幅・高さ）。 */
  const body = (metrics: { footprint: number; left: number; top: number; bottom: number }, fill?: number) => {
    const style = nicheSprite({ centerY: 0.5, ...metrics }, fill)
    const ratio = (value: unknown) => parseFloat(String(value)) / 100
    const sheet = ratio(style.width)
    return {
      style,
      left: ratio(style.left) + (metrics.left / 128) * sheet,
      top: ratio(style.top) + (metrics.top / 128) * sheet,
      width: (metrics.footprint / 128) * sheet,
      height: ((metrics.bottom - metrics.top + 1) / 128) * sheet,
    }
  }
  const tall = { footprint: 40, left: 44, top: 60, bottom: 122 }
  const wide = { footprint: 119, left: 4, top: 14, bottom: 123 }
  const flat = { footprint: 41, left: 43, top: 74, bottom: 97 }

  it('大きさと位置は、ますに対する割合で出す（ますの大きさが違っても、同じ見え方）', () => {
    const { style } = body(tall)
    for (const key of ['width', 'height', 'left', 'top'] as const) expect(String(style[key])).toMatch(/^-?[\d.]+%$/)
    expect(style.width).toBe(style.height)
  })

  it.each([['縦に長い体', tall], ['横に長い体', wide], ['平たい体', flat]])('%s: 長い辺がますの 88% になり、体の真ん中がますの真ん中に来る。ますからは、はみ出さない', (_, metrics) => {
    const box = body(metrics)
    expect(Math.max(box.width, box.height)).toBeCloseTo(0.88, 2)
    expect(box.left + box.width / 2).toBeCloseTo(0.5, 2)
    expect(box.top + box.height / 2).toBeCloseTo(0.5, 2)
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.left + box.width).toBeLessThanOrEqual(1)
    expect(box.top + box.height).toBeLessThanOrEqual(1)
  })

  it('大きくする時はドットをくっきり、縮める時はなめらかに出す', () => {
    expect(body(flat).style.imageRendering).toBe('pixelated')
    expect(body(wide).style.imageRendering).toBe('auto')
  })

  it('絵の測り値が無い時も、ますの中に収める', () => {
    const style = nicheSprite(undefined)
    expect(parseFloat(String(style.width))).toBeGreaterThan(0)
    expect(parseFloat(String(style.left))).toBeLessThan(50)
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

  it('タブの名前は「ユニット」「エネミー」（内側の ID は people・enemies のまま）。出会った数は、isUnitMet で数える', () => {
    expect(CODEX_TABS.find(tab => tab.id === 'people')?.label).toBe('ユニット')
    expect(CODEX_TABS.find(tab => tab.id === 'enemies')?.label).toBe('エネミー')
    expect(CODEX_TABS.map(tab => tab.label)).not.toContain('モンスター')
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
