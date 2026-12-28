// 図鑑の、探す・絞る操作。記録とカタログだけを差し替えて、画面の操作で確かめる（絞り方の決まりは codex/codexModel.test.ts）。
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardCatalogEntry } from '../../api/catalog'
import type { BestiaryCharacterDto, BestiaryDto, EnemyCatalogEntryDto } from '../../api/types'
import { CodexScreen } from './CodexScreen'

const books = vi.hoisted(() => ({ bestiary: null as unknown }))
vi.mock('../../api/bestiary', () => ({ getBestiary: vi.fn(async () => books.bestiary) }))
vi.mock('../../api/history', () => ({ getHistory: vi.fn(async () => []) }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'alice' }) }))
vi.mock('../ui/CardFace', () => ({ CardFace: ({ cardId }: { cardId: string }) => <i data-card={cardId} />, CardTerms: () => null }))
vi.mock('../../hooks/useCardCatalog', () => {
  const card = (id: string, name: string, over: Partial<CardCatalogEntry> = {}) => [id, {
    id, name, displayName: null, rarity: 1, cardType: 'Attack', cost: 1, upgradedCost: null, upgradable: true, description: '敵単体に[N:6]アタック。', upgradedDescription: null,
    poolKinds: ['Reward'], poolClass: 'Striker', ...over,
  }] as const
  const catalog = Object.fromEntries([
    card('cut', '斬る', { code: 'SXWCA01' }), card('flash', '一閃', { code: 'S1PCA01', eligibleCharacterIds: ['default'] }),
    card('turn', '転身', { code: 'S2PRA01', rarity: 2, eligibleCharacterIds: ['shion'] }), card('wall', '鉄壁', { code: 'GXWCS01', cardType: 'Skill', poolClass: 'Guardian' }),
    card('jab', '小突き', { code: 'UXWCA01', poolClass: 'Universal' }), card('bite', 'かみつき', { poolClass: 'Enemy' }),
  ])
  const names = Object.fromEntries(Object.values(catalog).map(({ id, name }) => [id, name]))
  return { useCardCatalog: () => ({ names, catalog }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }
})
vi.mock('../../hooks/useRelicCatalog', () => {
  const catalog = { lens: { name: '賢者のレンズ', rarity: 'Rare', effectText: '候補が増える' }, ember: { name: '残り火', rarity: 'Epic', effectText: '火が残る' } }
  return { useRelicCatalog: () => ({ names: {}, catalog }) }
})
vi.mock('../../hooks/useEnemyCatalog', () => {
  const foe = (id: string, name: string, tier: EnemyCatalogEntryDto['tier'], deck: string[] = [], act = 1) =>
    [id, { id, name, imageId: id, hp: 10, initialMoveId: '', heightTier: 1, act, tier,
      layers: [act], patterns: act === 1 ? [id === 'vow_lion' ? 'wa-forest-shrine' : 'legacy'] : [],
      deck: deck.map(cardId => ({ cardId, count: 1, upgraded: false, priority: 0 })) }] as const
  // vow_lion は、森の祠に出る相手（patterns が wa-forest-shrine）。ほかの第1層の相手は、従来の第1層。
  const catalog = Object.fromEntries([
    foe('bat', '蝙蝠', 'Weak', ['bite']), foe('ogre', '鬼', 'Elite'), foe('ghost', '亡霊', 'Elite'), foe('vow_lion', '獅子', 'Boss'), foe('knight', '騎士', 'Elite', [], 2),
  ])
  return { useEnemyCatalog: () => ({ names: {}, catalog }) }
})

const person = (id: string, name: string, characterClass: BestiaryCharacterDto['characterClass'], isDiscovered = true) => ({
  id, name, kind: 'player', maxHp: 80, imageId: null, heightTier: 1, lifetimeTurns: null, isDiscovered, description: `${name}の説明`, traitDescription: '', actions: [], summonCards: [], characterClass,
}) as BestiaryCharacterDto

const click = (target: HTMLElement) => fireEvent.click(target)
const group = (name: string) => within(screen.getByRole('group', { name }))
const pick = (label: string, name: string) => click(group(label).getByRole('button', { name }))
const search = (label: string, value: string) => fireEvent.change(screen.getByRole('searchbox', { name: label }), { target: { value } })
const cards = () => [...document.querySelectorAll<HTMLElement>('.kv-cardsbook [data-card]')].map(node => node.dataset.card)
const niches = () => [...document.querySelectorAll('.kv-niche')].map(node => node.getAttribute('aria-label'))

async function open(tab: string) {
  render(<CodexScreen onBack={vi.fn()} />)
  await screen.findByRole('tabpanel')
  click(screen.getByRole('tab', { name: new RegExp(`^${tab}`) }))
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  books.bestiary = {
    schemaVersion: 1, discoveredCardBaseIds: ['cut', 'flash', 'turn', 'jab'], allKnownCardBaseIds: ['cut', 'flash', 'turn', 'wall', 'jab', 'bite'],
    discoveredRelicIds: ['lens'], allKnownRelicIds: ['lens', 'ember'], discoveredPotionIds: [], allKnownPotionIds: [],
    encounteredEnemyIds: ['bat', 'ogre', 'vow_lion', 'knight'], allKnownEnemyIds: ['bat', 'ogre', 'ghost', 'vow_lion', 'knight'], allyCharacters: [],
    playerCharacters: [person('default', 'セラ', 'Striker'), person('shion', 'シオン', 'Striker'), person('mireille', 'ミレイユ', 'Guardian', false)],
  } satisfies BestiaryDto
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('カード', () => {
  it('所属・レアリティは重ねて選べて、「すべて」で元に戻る。見たカードには管理番号が付く', async () => {
    await open('カード')
    expect(cards()).toEqual(['cut', 'flash', 'jab', 'turn'])
    expect(screen.getByText('SXWCA01')).toBeInTheDocument()
    // まだ見ていないカードは「？」のままで、番号も出さない。
    expect(screen.getByRole('img', { name: 'まだ見ていないカード' })).toBeInTheDocument()
    expect(screen.queryByText('GXWCS01')).toBeNull()

    pick('所属で絞る', 'ストライカー')
    pick('所属で絞る', 'ユニバーサル')
    pick('レアリティで絞る', 'コモン')
    expect(cards()).toEqual(['cut', 'flash', 'jab'])
    pick('所属で絞る', 'ストライカー')
    expect(cards()).toEqual(['jab'])
    pick('所属で絞る', 'すべて')
    pick('レアリティで絞る', 'すべて')
    expect(cards()).toEqual(['cut', 'flash', 'jab', 'turn'])
  })

  it('クラスを 1 つに絞ると主人公の顔が並び、押すと、その人の旅で出るカードだけになる', async () => {
    await open('カード')
    expect(screen.queryByRole('group', { name: '主人公で絞る' })).toBeNull()
    pick('所属で絞る', 'ストライカー')
    click(screen.getByRole('button', { name: 'シオンの旅で出るカード' }))
    expect(cards()).toEqual(['cut', 'turn'])
    expect(screen.getByText('シオンの旅で、報酬や商人に出るカードです。')).toBeInTheDocument()

    // ユニバーサルを足しても、同じ人のまま。クラスが 2 つになったら、人では絞らない。
    pick('所属で絞る', 'ユニバーサル')
    expect(cards()).toEqual(['cut', 'jab', 'turn'])
    pick('所属で絞る', 'ガーディアン')
    expect(screen.queryByRole('group', { name: '主人公で絞る' })).toBeNull()
    expect(cards()).toEqual(['cut', 'flash', 'jab', 'turn'])
  })

  it('まだ出会っていない主人公は、顔も名前も出さない', async () => {
    await open('カード')
    pick('所属で絞る', 'ガーディアン')
    expect(screen.queryByRole('group', { name: '主人公で絞る' })).toBeNull()
  })

  it('名前や効果で探せる。当てはまる物が無ければ、そう伝える', async () => {
    await open('カード')
    search('カードを探す', '一閃')
    expect(cards()).toEqual(['flash'])
    search('カードを探す', '鉄壁')
    expect(cards()).toEqual([])
    expect(screen.getByText('当てはまるカードはありません。')).toBeInTheDocument()
  })
})

describe('棚のある頁', () => {
  const shelfNames = () => [...document.querySelectorAll('.kv-rack section')].map(node => node.getAttribute('aria-label'))

  it('タブの名前は「エネミー」。棚は敵タイプごとで、「第1層」「第2層」のような層の見出しは無い', async () => {
    await open('エネミー')
    expect(screen.queryByRole('tab', { name: /モンスター/ })).not.toBeInTheDocument()
    expect(shelfNames()).toEqual(['通常（弱）', '強敵', 'ボス'])
    // 棚の中は層の順（第1層の亡霊・鬼、第2層の騎士）。
    expect(niches()).toEqual(['蝙蝠', 'まだ出会っていない', '鬼', '騎士', '獅子'])
    expect(within(screen.getByRole('navigation', { name: 'エネミー' })).queryByRole('heading', { name: /第.層/ })).not.toBeInTheDocument()
  })

  it('エネミーは、層と、使うカードの名前で絞れる。絞った後も敵タイプごとに並ぶ。選んでいた物は、棚に無くても右に残る', async () => {
    await open('エネミー')
    expect(group('層で絞る').getAllByRole('button').map(button => button.textContent)).toEqual(['森の祠', '第1層', '第2層'])
    pick('層で絞る', '第1層')
    expect(shelfNames()).toEqual(['通常（弱）', '強敵'])
    expect(niches()).toEqual(['蝙蝠', 'まだ出会っていない', '鬼'])
    pick('層で絞る', '森の祠')
    expect(shelfNames()).toEqual(['ボス'])
    expect(niches()).toEqual(['獅子'])
    expect(screen.getByRole('heading', { name: '蝙蝠' })).toBeInTheDocument()
    pick('層で絞る', '第1層')
    pick('出会ったかで絞る', '出会った')
    expect(niches()).toEqual(['蝙蝠', '鬼'])
    // もう一度押すと、外れる。
    pick('層で絞る', '第1層')
    pick('出会ったかで絞る', '出会った')
    search('エネミーを探す', 'かみつき')
    expect(niches()).toEqual(['蝙蝠'])
    search('エネミーを探す', '亡霊')
    expect(niches()).toEqual([])
    expect(screen.getByText('当てはまる物はありません。')).toBeInTheDocument()
  })

  it('右の頁には、選んだ相手の出る層の名前が出る', async () => {
    await open('エネミー')
    click(screen.getByRole('button', { name: '獅子' }))
    expect(document.querySelector('.kv-foe .kv-select__class')).toHaveTextContent('森の祠')
    click(screen.getByRole('button', { name: '騎士' }))
    expect(document.querySelector('.kv-foe .kv-select__class')).toHaveTextContent('第2層')
  })

  it('まだ出会っていない相手は、同じ絵の黒い影で出る（同じ置き方）。押せない', async () => {
    await open('エネミー')
    const unmet = screen.getByRole('button', { name: 'まだ出会っていない' })
    expect(unmet).toBeDisabled()
    expect(unmet).toHaveAttribute('data-unmet')
    // 出会った相手の絵と同じ置き方（ますに対する割合）。「？」は出さない。
    for (const image of [unmet.querySelector('img'), screen.getByRole('button', { name: '蝙蝠' }).querySelector('img')]) {
      expect(image).not.toBeNull()
      for (const key of ['width', 'height', 'left', 'top'] as const) expect(image!.style[key]).toMatch(/^-?[\d.]+%$/)
    }
    expect(unmet).not.toHaveTextContent('？')
  })

  it('レリックは、効果の文で探せて、まだの物だけも見られる', async () => {
    await open('レリック')
    search('レリックを探す', '候補')
    expect(niches()).toEqual(['賢者のレンズ'])
    search('レリックを探す', '')
    pick('出会ったかで絞る', 'まだ')
    expect(niches()).toEqual(['まだ出会っていない'])
  })

})

describe('用語', () => {
  const kinds = () => within(screen.getByRole('region', { name: '用語の一覧' })).getAllByRole('heading', { level: 2 }).map(node => node.firstChild?.textContent)

  it('キーワード・位相・状態の種類が並び、タブに数が出る。名前や説明で探せる', async () => {
    await open('用語')
    expect(screen.getByRole('tab', { name: /^用語/ }).textContent).toMatch(/^用語\d+$/)
    expect(kinds()).toEqual(['キーワード', '位相', '状態'])
    search('用語を探す', '手薄')
    expect(kinds()).toEqual(['状態'])
    search('用語を探す', 'どこにも無い言葉')
    expect(screen.getByText('当てはまる物はありません。')).toBeInTheDocument()
  })
})

describe('ユニット', () => {
  const tiles = () => within(screen.getByRole('navigation', { name: 'ユニット' })).getAllByRole('button').map(node => node.getAttribute('aria-label') ?? node.textContent)
  const page = () => document.querySelector<HTMLElement>('.kv-people__page')!

  it('タブの名前は「ユニット」。名前や技の文で探せて、出会ったかで絞るボタンは無い', async () => {
    await open('ユニット')
    expect(screen.queryByRole('tab', { name: /^人物/ })).toBeNull()
    expect(screen.queryByRole('group', { name: '出会ったかで絞る' })).toBeNull()
    // まだ出会っていないユニットも、同じ棚に、黒い影で並ぶ。
    expect(tiles()).toEqual(['セラ', 'シオン', 'まだ出会っていないユニット'])
    search('ユニットを探す', 'シオン')
    expect(tiles()).toEqual(['シオン'])
    // 伏せてある名前では、探せない。
    search('ユニットを探す', 'ミレイユ')
    expect(screen.getByRole('navigation', { name: 'ユニット' }).querySelectorAll('.kv-tile')).toHaveLength(0)
  })

  it('出会っているユニットは、名前・クラス・説明が出る', async () => {
    await open('ユニット')
    expect(within(page()).getByRole('heading', { name: 'セラ' })).toBeInTheDocument()
    expect(page()).not.toHaveAttribute('data-unmet')
    expect(page().textContent).toContain('ストライカー')
    expect(page().textContent).toContain('セラの説明')
    expect(document.querySelector('.kv-exhibit')).not.toHaveAttribute('data-unmet')
  })

  it('まだ出会っていないユニットは、選んでも、姿は影のままで、名前・クラス・説明・能力値・技を伏せる', async () => {
    await open('ユニット')
    const shadow = within(screen.getByRole('navigation', { name: 'ユニット' })).getByRole('button', { name: 'まだ出会っていないユニット' })
    expect(shadow).toHaveAttribute('data-unmet', 'true')
    click(shadow)
    expect(shadow).toHaveAttribute('aria-pressed', 'true')
    expect(page()).toHaveAttribute('data-unmet', 'true')
    expect(document.querySelector('.kv-exhibit')).toHaveAttribute('data-unmet', 'true')
    expect(within(page()).getByRole('heading', { name: '？？？' })).toBeInTheDocument()
    expect(page().textContent).not.toMatch(/ミレイユ|ガーディアン|80/)
    expect(page().textContent).toContain('まだ出会っていないユニットです。')
    // 欄の種類（特性・クラス特性・戦技・奥義）だけが出て、初期デッキのボタンは出ない。
    expect([...page().querySelectorAll('.kv-ability__name')].map(node => node.textContent)).toEqual(['？？？', '？？？', '？？？', '？？？'])
    expect(within(page()).queryByRole('button', { name: /初期デッキ/ })).toBeNull()
  })
})
