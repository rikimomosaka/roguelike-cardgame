import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { AchievementsScreen } from './AchievementsScreen'
import * as bestiaryApi from '../api/bestiary'
import * as catalogApi from '../api/catalog'
import * as historyApi from '../api/history'
import type { BestiaryDto, RunResultDto } from '../api/types'
import { TooltipHost } from '../components/Tooltip'

const emptyBestiary: BestiaryDto = {
  schemaVersion: 1,
  discoveredCardBaseIds: ['strike', 'sample_summon'],
  discoveredRelicIds: [],
  discoveredPotionIds: [],
  encounteredEnemyIds: [],
  allKnownCardBaseIds: [
    // striker_basic_attack は、基本カードをユニバーサルにまとめる前（〜2026-12-05）の ID。古い記録に残っていても 1 枚にまとめる。
    'curse_brand', 'defend', 'enemy_bite', 'guardian_basic_foothold',
    'sample_summon', 'strike', 'striker_basic_attack', 'universal_basic_attack', 'zap',
  ],
  allKnownRelicIds: ['burning_blood'],
  allKnownPotionIds: ['fire_potion'],
  allKnownEnemyIds: ['jaw_worm'],
  playerCharacters: [{
    id: 'default', name: '見習い冒険者', kind: 'player', maxHp: 80,
    characterClass: 'Striker',
    imageId: 'player_stand', heightTier: 5, lifetimeTurns: null, isDiscovered: true,
    description: '駆け出しの冒険者。', traitDescription: '特性は未実装です。',
    actions: [
      { category: '戦技', name: '拡散の構え', description: '自身に[S:strength][N:1]と[S:omnistrike][N:1]を付与。', energyCost: 0, comboGaugeCost: 3 },
      { category: '奥義', name: '全力解放', description: '[N:3]枚引く。', energyCost: 0, comboGaugeCost: 6 },
    ],
    summonCards: [],
  }],
  allyCharacters: [{
    id: 'wisp', name: 'ウィスプ', kind: 'ally', maxHp: 30,
    imageId: 'wisp', heightTier: 3, lifetimeTurns: 3, isDiscovered: true,
    description: '', traitDescription: '',
    actions: [{ category: '毎ターンの行動', name: '行動', description: '敵単体に[N:4]アタック。', energyCost: 0, comboGaugeCost: 0 }],
    summonCards: [],
  }],
}

const oneRun: RunResultDto = {
  schemaVersion: 2, accountId: 'a', runId: 'r1', outcome: 'Cleared',
  actReached: 3, nodesVisited: 15, playSeconds: 900, characterId: 'default',
  finalHp: 40, finalMaxHp: 80, finalGold: 200,
  finalDeck: [{ id: 'strike', upgraded: false }], finalRelics: ['burning_blood'],
  endedAtUtc: '2026-04-20T12:00:00Z',
  seenCardBaseIds: ['strike'], acquiredRelicIds: ['burning_blood'],
  acquiredPotionIds: [], encounteredEnemyIds: ['jaw_worm'],
  journeyLog: [],
}

const only = (group: HTMLElement, name: string) => {
  // 絞り込みは複数選べる。全部選んである時に 1 つ押すと、それだけに絞られる。
  const all = within(group).getByRole('button', { name: '全て' })
  if (all.getAttribute('aria-pressed') !== 'true') fireEvent.click(all)
  fireEvent.click(within(group).getByRole('button', { name }))
  expect(within(group).getAllByRole('button', { pressed: true }).map(button => button.textContent)).toEqual([name])
}

describe('AchievementsScreen', () => {
  beforeEach(() => {
    vi.spyOn(bestiaryApi, 'getBestiary').mockResolvedValue(emptyBestiary)
    vi.spyOn(historyApi, 'getHistory').mockResolvedValue([oneRun])
    catalogApi.resetCardCatalogCacheForTests()
    catalogApi.resetRelicCatalogCacheForTests()
    catalogApi.resetPotionCatalogCacheForTests()
    vi.spyOn(catalogApi, 'getCardCatalog').mockResolvedValue({
      defend: {
        id: 'defend', name: '防御', displayName: null, rarity: 1, cardType: 'Skill',
        cost: 1, upgradedCost: 1, upgradable: true, description: '自身にブロックを得る。',
        upgradedDescription: null, poolClass: 'Universal', poolKinds: ['Reward'],
      },
      strike: {
        id: 'strike', name: 'ストライク', displayName: null, rarity: 1, cardType: 'Attack',
        cost: 1, upgradedCost: 1, upgradable: true, description: '敵単体にアタック。',
        upgradedDescription: null, poolClass: 'Striker', poolKinds: ['Reward'], code: 'SXWCA01',
      },
      zap: {
        id: 'zap', name: '気合溜め', displayName: null, rarity: 1, cardType: 'Power',
        cost: 1, upgradedCost: 1, upgradable: true, description: '自身を強化する。',
        upgradedDescription: null, poolClass: 'Guardian', poolKinds: ['Reward'],
      },
      sample_summon: {
        id: 'sample_summon', name: '試験用召喚', displayName: null,
        rarity: 1, cardType: 'Unit', cost: 3, upgradedCost: 3, upgradable: true,
        description: '[K:wild]\n味方を召喚。', upgradedDescription: null,
        poolClass: 'Universal', poolKinds: [],
      },
      curse_brand: {
        id: 'curse_brand', name: '烙印', displayName: null, rarity: 5, cardType: 'Curse',
        cost: null, upgradedCost: null, upgradable: false, description: '使用できない。',
        upgradedDescription: null, poolClass: null, poolKinds: [],
      },
      enemy_bite: {
        id: 'enemy_bite', name: '噛みつき', displayName: null, rarity: 1, cardType: 'Attack',
        cost: 1, upgradedCost: 1, upgradable: false, description: '敵単体にアタック。',
        upgradedDescription: null, poolClass: 'Enemy', poolKinds: [],
      },
      universal_basic_attack: {
        id: 'universal_basic_attack', name: '攻撃の基本', displayName: null, rarity: 1, cardType: 'Attack',
        cost: 1, upgradedCost: 1, upgradable: true, description: '敵単体にアタック。',
        upgradedDescription: null, poolClass: 'Universal', poolKinds: ['Basic'],
      },
      guardian_basic_foothold: {
        id: 'guardian_basic_foothold', name: '足固め', displayName: null, rarity: 1, cardType: 'Skill',
        cost: 1, upgradedCost: 1, upgradable: true, description: '自身にブロックを得る。',
        upgradedDescription: null, poolClass: 'Guardian', poolKinds: ['Basic'],
      },
    })
    vi.spyOn(catalogApi, 'getRelicCatalog').mockResolvedValue({
      burning_blood: {
        id: 'burning_blood', name: '燃える血', rarity: 'Common',
        description: '戦闘終了時に回復する。', effectText: '戦闘終了時に回復する。', flavor: '',
      },
    })
    vi.spyOn(catalogApi, 'getPotionCatalog').mockResolvedValue({
      fire_potion: {
        id: 'fire_potion', name: '火炎ポーション', rarity: 1,
        usableOutsideBattle: false, description: '敵単体にダメージ。',
      },
    })
    vi.spyOn(catalogApi, 'fetchEnemyCatalog').mockResolvedValue({
      jaw_worm: {
        id: 'jaw_worm', name: 'アギトムシ', imageId: 'jaw_worm', hp: 42,
        initialMoveId: 'chomp', heightTier: 3,
        attack: 7, defense: 5, energyPerTurn: 1, drawPerTurn: 3,
        act: 1, tier: 'Weak', description: '顎で噛みつく虫。',
        deck: [{ cardId: 'strike', count: 2, upgraded: false, priority: 0 }],
        openingActions: [],
      },
    })
  })

  afterEach(() => { vi.restoreAllMocks() })

  it('fetches bestiary and history on mount in parallel', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    await waitFor(() => expect(bestiaryApi.getBestiary).toHaveBeenCalledWith('a'))
    expect(historyApi.getHistory).toHaveBeenCalledWith('a')
  })

  it('キャラクターのタブは操作キャラだけを並べる（プレイヤー／味方の切り替えは無い）', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    expect(await screen.findByRole('tab', { name: /キャラクター/ })).toHaveAttribute(
      'aria-selected', 'true')
    expect(screen.getByText('見習い冒険者')).toBeInTheDocument()
    expect(screen.getByText('特性は未実装です。')).toBeInTheDocument()
    expect(screen.getByText('戦技：拡散の構え')).toBeInTheDocument()
    expect(screen.getByText('奥義：全力解放')).toBeInTheDocument()
    expect(screen.getByText('キャラクター説明')).toBeInTheDocument()
    expect(screen.queryByText(/strike|defend/)).not.toBeInTheDocument()

    // 味方専用のキャラは並べない。数にも入れない。
    expect(screen.queryByRole('tab', { name: '味方' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'プレイヤー' })).toBeNull()
    expect(screen.queryByText('ウィスプ')).toBeNull()
    expect(screen.getByText('1 / 1 発見')).toBeInTheDocument()
  })

  it('全タブの一覧見出しにタブと同じ日本語名を出す', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    for (const tab of await screen.findAllByRole('tab')) {
      fireEvent.click(tab)
      expect(screen.getByText(`▸ ${tab.textContent}`)).toHaveClass('achievements__panel-title')
    }
  })

  it.each([
    ['Striker', 'ストライカー', '先駆け', 'ゲージ+[N:1]。', 'ゲージ+1。'],
    ['Guardian', 'ガーディアン', 'かばう', 'ブロックを消費。', 'ブロックを消費。'],
    ['Tactician', 'タクティシャン', '号令', '[S:insight][N:1]を付与。', '洞察1を付与。'],
    ['Enhancer', 'エンハンサー', '救護', 'HP[N:1]で復活。', 'HP1で復活。'],
  ] as const)('%sのクラス特性はHPの上のクラス名にカーソルを合わせた時に表示する', async (
    characterClass, label, classTraitName, classTraitEffects, expected,
  ) => {
    vi.mocked(bestiaryApi.getBestiary).mockResolvedValueOnce({
      ...emptyBestiary,
      playerCharacters: [{
        ...emptyBestiary.playerCharacters[0], characterClass, classTraitName, classTraitEffects,
        traitName: '個人特性', traitEffects: '自身にブロック[N:2]。',
      }],
    })
    const { container } = render(<TooltipHost><AchievementsScreen accountId="a" onBack={() => { }} /></TooltipHost>)
    const stats = await screen.findByLabelText('能力値')
    expect(stats.children[0]).toHaveTextContent(`クラス${label}`)
    expect(stats.children[1]).toHaveTextContent('HP80')
    expect(container.querySelector('.achievements__nameplate')).not.toHaveTextContent(label)
    const details = container.querySelector('.achievements__character-details')
    expect(details).toHaveTextContent('特性：個人特性自身にブロック2。')
    expect(details).not.toHaveTextContent(classTraitName)
    expect(details).not.toHaveTextContent(expected)
    const value = within(stats).getByText(label)
    fireEvent.mouseEnter(value)
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent(`クラス特性：${classTraitName}`)
    expect(tip).toHaveTextContent(expected)
    fireEvent.mouseLeave(value)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('どのタブも検索・絞り込みをたためて、名前のほか効果の文でも探せる', async () => {
    window.localStorage.removeItem('achievements.filtersOpen')
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    await screen.findByText('見習い冒険者')
    const search = (label: string, value: string) =>
      fireEvent.change(screen.getByRole('searchbox', { name: label + 'を検索' }), { target: { value } })

    // キャラクター: 戦技・奥義の文で当たる（印はカードの上の言葉に直してから探す）。
    search('キャラクター', '枚引く')
    expect(screen.getByText('見習い冒険者')).toBeInTheDocument()
    search('キャラクター', 'どこにも無い言葉')
    expect(screen.getByText('該当するキャラクターはいません。')).toBeInTheDocument()
    search('キャラクター', '')

    for (const [tabName, label] of [[/キャラクター/, 'キャラクター'], [/レリック/, 'レリック'], [/消耗品/, '消耗品'], [/モンスター/, 'モンスター']] as const) {
      fireEvent.click(screen.getByRole('tab', { name: tabName }))
      const toggle = await screen.findByRole('button', { name: /^絞り込み/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('searchbox', { name: label + 'を検索' })).toBeInTheDocument()
      fireEvent.click(toggle)
      expect(screen.queryByRole('searchbox', { name: label + 'を検索' })).toBeNull()
      expect(screen.queryByRole('group', { name: '発見状態で絞り込み' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /^絞り込み/ }))
    }
    window.localStorage.removeItem('achievements.filtersOpen')
  })

  it('コレクションのタブに、持ち帰ったサモンカードが同じ物も 1 枚ずつ並ぶ', async () => {
    vi.spyOn(bestiaryApi, 'getBestiary').mockResolvedValue({
      ...emptyBestiary,
      summonCollection: ['summon.wisp.r1.c1.hf', 'summon.wisp.r1.c1.hf', 'summon.jaw_worm.r2.c1.hf'],
    })
    const { container } = render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: 'コレクション' }))
    expect(screen.getByText('3 枚')).toBeInTheDocument()
    await waitFor(() => expect(container.querySelectorAll('.achievements__card-cell')).toHaveLength(3))
  })

  it('持ち帰ったサモンカードが無い時は、コレクションにその旨を出す', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /コレクション/ }))
    expect(await screen.findByText(/まだ持ち帰ったサモンカードはありません/)).toBeInTheDocument()
  })

  it('places the card archive between characters and relics and filters summon cards', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map(tab => tab.textContent)).toEqual([
      'キャラクター', 'カード', 'レリック', '消耗品', 'モンスター', 'コレクション', '履歴',
    ])

    fireEvent.click(screen.getByRole('tab', { name: /^カード/ }))
    only(await screen.findByRole('group', { name: 'カードタイプで絞り込み' }), 'サモン')
    expect(await screen.findByText('試験用召喚')).toBeInTheDocument()
    expect(screen.queryByText(/sample_summon/)).not.toBeInTheDocument()
  })

  it('全表示でも絞り込み後でも、レアリティごとにクラス順で並び、同じクラス内の順は保つ', async () => {
    const card = (id: string, poolClass: catalogApi.CardPoolClass, rarity = 1): catalogApi.CardCatalogEntry => ({
      id, name: id, displayName: null, poolClass, poolKinds: ['Reward'], rarity, cardType: 'Attack',
      cost: 1, upgradedCost: 1, upgradable: true, description: '', upgradedDescription: null,
    })
    const cards = [
      { ...card('カース', 'Universal', 5), poolClass: null, poolKinds: [], cardType: 'Curse' },
      card('戦術・レジェンダリー', 'Tactician', 4), card('防御・エピック', 'Guardian', 3),
      card('強化・レア', 'Enhancer', 2), card('強化', 'Enhancer'), card('防御', 'Guardian'),
      card('攻撃1', 'Striker'), card('攻撃・レア', 'Striker', 2), card('攻撃2', 'Striker'),
      card('戦術', 'Tactician'), card('共通', 'Universal'),
    ]
    const ids = cards.map(entry => entry.id)
    vi.mocked(bestiaryApi.getBestiary).mockResolvedValue({
      ...emptyBestiary, allKnownCardBaseIds: ids, discoveredCardBaseIds: ids,
    })
    vi.mocked(catalogApi.getCardCatalog).mockResolvedValue(Object.fromEntries(cards.map(entry => [entry.id, entry])))

    const { container } = render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: 'カード' }))
    const names = () => Array.from(container.querySelectorAll('.achievements__card-grid .card__name'), el => el.textContent)
    await waitFor(() => expect(names()).toEqual([
      '攻撃1', '攻撃2', '防御', '戦術', '強化', '共通',
      '攻撃・レア', '強化・レア', '防御・エピック', '戦術・レジェンダリー', 'カース',
    ]))

    const pools = screen.getByRole('group', { name: 'カードのクラスで絞り込み' })
    only(pools, 'エンハンサー')
    fireEvent.click(within(pools).getByRole('button', { name: 'ストライカー' }))
    await waitFor(() => expect(names()).toEqual(['攻撃1', '攻撃2', '強化', '攻撃・レア', '強化・レア']))
    fireEvent.change(screen.getByRole('searchbox', { name: 'カードを検索' }), { target: { value: 'レア' } })
    expect(names()).toEqual(['攻撃・レア', '強化・レア'])
  })

  it('クラスを 1 つだけ選ぶと、クラスの行とタイプの行の間にキャラクターの行が出て、選ぶとそのキャラのプールに絞る', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /^カード/ }))
    await screen.findByText('ストライク')
    expect(screen.queryByRole('group', { name: 'キャラクターのカードプールで絞り込み' })).toBeNull()

    const poolFilters = screen.getByRole('group', { name: 'カードのクラスで絞り込み' })
    only(poolFilters, 'ストライカー')
    const characterRow = screen.getByRole('group', { name: 'キャラクターのカードプールで絞り込み' })
    expect(screen.getAllByRole('group').map(group => group.getAttribute('aria-label')).filter(Boolean).slice(1, 4))
      .toEqual(['カードのクラスで絞り込み', 'キャラクターのカードプールで絞り込み', 'カードタイプで絞り込み'])
    const pick = within(characterRow).getByRole('button', { name: '見習い冒険者のカードプール' })
    expect(pick).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(pick)
    expect(pick).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('ストライク')).toBeInTheDocument()

    // ユニバーサルを足しても行は残る。クラスを 2 つにすると消える。
    fireEvent.click(within(poolFilters).getByRole('button', { name: 'ユニバーサル' }))
    expect(screen.getByRole('group', { name: 'キャラクターのカードプールで絞り込み' })).toBeInTheDocument()
    fireEvent.click(within(poolFilters).getByRole('button', { name: 'ガーディアン' }))
    expect(screen.queryByRole('group', { name: 'キャラクターのカードプールで絞り込み' })).toBeNull()
  })

  it('filters cards by exact pool membership and combines it with the type filter', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /^カード/ }))
    await screen.findByText('ストライク')

    const poolFilters = screen.getByRole('group', { name: 'カードのクラスで絞り込み' })
    only(poolFilters, 'ストライカー')
    expect(screen.getByText('ストライク')).toBeInTheDocument()
    expect(screen.queryByText('防御')).not.toBeInTheDocument()

    // 複数選べる: ユニバーサルを足すと、両方が並ぶ。ストライカーを外すとユニバーサルだけになる。
    fireEvent.click(within(poolFilters).getByRole('button', { name: 'ユニバーサル' }))
    expect(screen.getByText('防御')).toBeInTheDocument()
    expect(screen.getByText('ストライク')).toBeInTheDocument()
    fireEvent.click(within(poolFilters).getByRole('button', { name: 'ストライカー' }))
    expect(screen.getByText('防御')).toBeInTheDocument()
    expect(screen.queryByText('ストライク')).not.toBeInTheDocument()

    only(poolFilters, 'プール外')
    expect(screen.getByText('試験用召喚')).toBeInTheDocument()
    const typeFilters = screen.getByRole('group', { name: 'カードタイプで絞り込み' })
    only(typeFilters, 'スキル')
    expect(screen.getByText('該当するカードはありません。')).toBeInTheDocument()
  })

  it('「全て」は全部選び、もう一度押すと全部外す。レアリティでも絞れて、カードの下に管理番号が出る', async () => {
    const { container } = render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /^カード/ }))
    await screen.findByText('ストライク')
    const cells = () => container.querySelectorAll('.achievements__card-cell').length
    // カタログを読み込み終えた状態（基本カードを除いた 5 枚）から数える。
    await waitFor(() => expect(cells()).toBe(5))
    const total = cells()
    // 発見済みのカードの下に管理番号。未発見のカードには出さない。
    expect(screen.getByText('ストライク').closest('.achievements__card-cell')!.querySelector('.achievements__card-code'))
      .toHaveTextContent('SXWCA01')
    for (const hidden of container.querySelectorAll('.achievements__card-cell.is-undiscovered .achievements__card-code'))
      expect(hidden.textContent?.trim()).toBe('')

    for (const name of ['カードタイプで絞り込み', 'カードのクラスで絞り込み', 'カードのレアリティで絞り込み']) {
      const group = screen.getByRole('group', { name })
      const all = within(group).getByRole('button', { name: '全て' })
      // 最初は全部選んである。
      for (const button of within(group).getAllByRole('button')) expect(button).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(all)
      for (const button of within(group).getAllByRole('button')) expect(button).toHaveAttribute('aria-pressed', 'false')
      expect(cells()).toBe(0)
      fireEvent.click(all)
      for (const button of within(group).getAllByRole('button')) expect(button).toHaveAttribute('aria-pressed', 'true')
      expect(cells()).toBe(total)
    }

    // レアリティ: 全部選んである時に 1 つ押すと、それだけに絞る。その後は、押した物を足したり外したりする。
    const rarity = screen.getByRole('group', { name: 'カードのレアリティで絞り込み' })
    expect(within(rarity).getAllByRole('button').map(button => button.textContent))
      .toEqual(['全て', 'コモン', 'レア', 'エピック', 'レジェンダリー', 'レアリティなし'])
    const pressed = () => within(rarity).getAllByRole('button', { pressed: true }).map(button => button.textContent)
    fireEvent.click(within(rarity).getByRole('button', { name: 'コモン' }))
    expect(pressed()).toEqual(['コモン'])
    expect(cells()).toBeLessThan(total)
    expect(container.querySelector('.achievements__rarity-heading--c')).not.toBeNull()
    expect(container.querySelector('.achievements__rarity-heading--r')).toBeNull()
    fireEvent.click(within(rarity).getByRole('button', { name: 'レア' }))
    expect(pressed()).toEqual(['コモン', 'レア'])
    fireEvent.click(within(rarity).getByRole('button', { name: 'コモン' }))
    expect(pressed()).toEqual(['レア'])
    expect(container.querySelector('.achievements__rarity-heading--c')).toBeNull()
  })

  it('絞り込みは 所属 → タイプ → レアリティ の順に並び、たたむと消えて、絞り込んだ内容はそのまま残る', async () => {
    window.localStorage.removeItem('achievements.filtersOpen')
    const { container } = render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /^カード/ }))
    await screen.findByText('ストライク')
    const rows = () => [...container.querySelectorAll('.achievements__filter-row[role="group"]')]
      .map(row => row.getAttribute('aria-label'))
    expect(rows().filter(label => label?.startsWith('カード')))
      .toEqual(['カードのクラスで絞り込み', 'カードタイプで絞り込み', 'カードのレアリティで絞り込み'])

    only(screen.getByRole('group', { name: 'カードのクラスで絞り込み' }), 'ストライカー')
    const count = container.querySelectorAll('.achievements__card-cell').length
    const toggle = screen.getByRole('button', { name: /^絞り込み/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'カードのクラスで絞り込み' })).toBeNull()
    // 検索と発見状態の絞り込みも一緒にたたむ。各タブの「メニューへ戻る」は無い（右上の「戻る」を使う）。
    expect(screen.queryByRole('searchbox', { name: 'カードを検索' })).toBeNull()
    expect(screen.queryByRole('group', { name: '発見状態で絞り込み' })).toBeNull()
    expect(screen.queryByRole('button', { name: /メニューへ戻る/ })).toBeNull()
    // たたんでも絞り込みは効いたまま。ボタンで分かる。
    expect(container.querySelectorAll('.achievements__card-cell').length).toBe(count)
    expect(toggle).toHaveTextContent('設定中')
    fireEvent.click(toggle)
    expect(screen.getByRole('group', { name: 'カードのクラスで絞り込み' })).toBeInTheDocument()
    window.localStorage.removeItem('achievements.filtersOpen')
  })

  it('プール外にはカースとイベント限定のカードが入り、カースでカースだけに絞れる。敵専用のカードは並ばない', async () => {
    const { container } = render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /^カード/ }))
    await screen.findByText('ストライク')
    // 敵専用のカードは、所属が「全て」でも並ばない。
    expect(screen.queryByText('噛みつき')).toBeNull()

    const poolFilters = screen.getByRole('group', { name: 'カードのクラスで絞り込み' })
    const cells = () => container.querySelectorAll('.achievements__card-cell').length
    only(poolFilters, 'プール外')
    // 烙印（カース・未発見）と試験用召喚（イベント限定）の 2 枚。
    expect(cells()).toBe(2)
    expect(screen.getByText('試験用召喚')).toBeInTheDocument()
    // プール外のカードは、枠がユニバーサルでも「ユニバーサル」には入れない。
    only(poolFilters, 'ユニバーサル')
    expect(screen.queryByText('試験用召喚')).toBeNull()

    fireEvent.click(within(poolFilters).getByRole('button', { name: '全て' }))
    const typeFilters = screen.getByRole('group', { name: 'カードタイプで絞り込み' })
    const labels = within(typeFilters).getAllByRole('button').map(button => button.textContent)
    expect(labels.slice(-2)).toEqual(['サモン', 'カース'])
    only(typeFilters, 'カース')
    expect(cells()).toBe(1)
  })

  it('基本カードはチェックを入れた時だけ並び、攻撃の基本は古い ID の分もまとめて 1 枚、ユニバーサルの枠で出す', async () => {
    const { container } = render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: 'カード' }))
    await screen.findByText('ストライク')
    const cells = () => container.querySelectorAll('.achievements__card-cell').length
    // カードのカタログを読み込むまでは基本カードかどうか分からない（一瞬 7 枚並ぶ）ので、読み込みを待つ。
    await waitFor(() => expect(cells()).toBe(5))

    fireEvent.click(screen.getByRole('checkbox', { name: '基本カードを表示' }))
    // 攻撃の基本（古い ID の分も 1 枚に）と足固めが増える。
    expect(cells()).toBe(7)
    expect(screen.getByText('2 / 7 発見')).toBeInTheDocument()
    const poolFilters = screen.getByRole('group', { name: 'カードのクラスで絞り込み' })
    only(poolFilters, 'ユニバーサル')
    // 防御（ユニバーサル）と、まとめた攻撃の基本。
    expect(cells()).toBe(2)
    // それ以外の初期デッキ用カードは、キャラクターの所属の枠のまま。
    only(poolFilters, 'ガーディアン')
    expect(cells()).toBe(2)
    only(poolFilters, 'ストライカー')
    expect(cells()).toBe(1)
  })

  it('カードを名称と発見状態で絞り込める', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /^カード/ }))
    await screen.findByText('ストライク')
    fireEvent.change(screen.getByRole('searchbox', { name: 'カードを検索' }), { target: { value: 'ストライク' } })
    expect(screen.getByText('ストライク')).toBeInTheDocument()
    expect(screen.queryByText('試験用召喚')).toBeNull()
    const search = (value: string) =>
      fireEvent.change(screen.getByRole('searchbox', { name: 'カードを検索' }), { target: { value } })
    // 名前の途中からでも当たる。
    search('ライク')
    expect(screen.getByText('ストライク')).toBeInTheDocument()
    expect(screen.queryByText('試験用召喚')).toBeNull()
    // カードに見えている説明文でも当たる（印はカードの上の言葉に直してから探す）。
    search('を召喚')
    expect(screen.getByText('試験用召喚')).toBeInTheDocument()
    expect(screen.queryByText('ストライク')).toBeNull()
    search('ワイルド')
    expect(screen.getByText('試験用召喚')).toBeInTheDocument()
    expect(screen.queryByText('ストライク')).toBeNull()
    // 印の中身（内部の名前）では当たらない。
    search('wild')
    expect(screen.getByText('該当するカードはありません。')).toBeInTheDocument()
    search('ストライク')
    fireEvent.click(screen.getByRole('button', { name: '未発見' }))
    expect(screen.getByText('該当するカードはありません。')).toBeInTheDocument()
  })

  it('filters player characters by class', async () => {
    vi.spyOn(bestiaryApi, 'getBestiary').mockResolvedValueOnce({
      ...emptyBestiary,
      playerCharacters: [...emptyBestiary.playerCharacters, {
        id: 'guardian', name: '鉄衛騎士', kind: 'player', maxHp: 96,
        characterClass: 'Guardian',
        imageId: null, heightTier: 5, lifetimeTurns: null, isDiscovered: true,
        description: '味方を守る騎士。', traitDescription: 'ブロックを維持する。',
        actions: [], summonCards: [],
      }],
    })
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    await screen.findByText('見習い冒険者')

    const classFilters = screen.getByRole('group', { name: 'キャラクタークラスで絞り込み' })
    fireEvent.click(within(classFilters).getByRole('button', { name: 'ガーディアン' }))
    expect(screen.getByText('鉄衛騎士')).toBeInTheDocument()
    expect(screen.queryByText('見習い冒険者')).not.toBeInTheDocument()
  })

  it('obscures undiscovered artwork without replacing it or exposing hover details', async () => {
    const { container } = render(
      <TooltipHost>
        <AchievementsScreen accountId="a" onBack={() => { }} />
      </TooltipHost>,
    )
    fireEvent.click(await screen.findByRole('tab', { name: /^カード/ }))

    await waitFor(() => {
      expect(container.querySelectorAll('.achievements__card-cell.is-undiscovered')).toHaveLength(3)
    })
    const hiddenCard = container.querySelector('.achievements__card-cell.is-undiscovered .card')!
    expect(screen.getAllByRole('img', { name: '未発見カード' })).toHaveLength(3)
    expect(hiddenCard).toHaveAttribute('aria-hidden', 'true')
    expect(hiddenCard).not.toHaveClass('is-locked')
    expect(hiddenCard.querySelector('.card__name')?.textContent).not.toMatch(/^\?/)
    fireEvent.mouseEnter(hiddenCard)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /^レリック/ }))
    await waitFor(() => {
      const image = container.querySelector(
        '.achievements__tile-cell.is-locked img[src="/assets/icons/relics/burning_blood.png"]',
      )
      expect(image).not.toBeNull()
    })
    const relicImage = container.querySelector(
      '.achievements__tile-cell.is-locked img[src="/assets/icons/relics/burning_blood.png"]',
    )!
    fireEvent.mouseEnter(relicImage.closest('.achievements__tile-cell')!)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /^消耗品/ }))
    await waitFor(() => expect(container.querySelector(
      '.achievements__tile-cell.is-locked img[src="/assets/icons/potions/fire_potion.png"]',
    )).not.toBeNull())
  })

  it('shows status definitions when character ability terms are hovered', async () => {
    render(
      <TooltipHost>
        <AchievementsScreen accountId="a" onBack={() => { }} />
      </TooltipHost>,
    )
    const strength = await screen.findByText('攻勢')
    fireEvent.mouseEnter(strength.closest('[data-term="strength"]')!)
    const tooltip = await screen.findByRole('tooltip')
    expect(within(tooltip).getByText('攻勢')).toBeInTheDocument()
    expect(tooltip).toHaveTextContent('アタックで与えるダメージがX増加する。')

    fireEvent.mouseLeave(strength.closest('[data-term="strength"]')!)
    const omnistrike = screen.getByText('拡散')
    fireEvent.mouseEnter(omnistrike.closest('[data-term="omnistrike"]')!)
    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toHaveTextContent(
        '全ての攻撃を全体攻撃に変更する。ターン終了時に拡散が1減少する。',
      )
    })
  })

  it('uses dedicated bust-up portraits for characters and reveals enemy art only after discovery', async () => {
    const discoveredBestiary: BestiaryDto = {
      ...emptyBestiary,
      encounteredEnemyIds: ['jaw_worm'],
    }
    vi.spyOn(bestiaryApi, 'getBestiary').mockResolvedValueOnce(discoveredBestiary)
    const { container } = render(
      <TooltipHost>
        <AchievementsScreen accountId="a" onBack={() => { }} />
      </TooltipHost>,
    )

    const playerPortrait = await waitFor(() => {
      const image = container.querySelector<HTMLImageElement>(
        '.achievements__character-portrait img',
      )
      expect(image).not.toBeNull()
      return image!
    })
    // 顔絵は原画をなめらかに縮めたきれいな版。読めなければドット絵の顔絵に戻す。
    expect(playerPortrait).toHaveAttribute('src', '/assets/portraits_hd/default.webp')
    expect(playerPortrait).toHaveAttribute('data-hd')
    fireEvent.error(playerPortrait)
    expect(playerPortrait).toHaveAttribute('src', '/assets/portraits/default.png')
    expect(playerPortrait).not.toHaveAttribute('data-hd')

    fireEvent.click(screen.getByRole('tab', { name: /^モンスター/ }))
    expect(await screen.findByText('アギトムシ')).toBeInTheDocument()
    expect(container.querySelector(
      '.achievements__character-cell--monster img[src="/assets/actors/enemies/jaw_worm/stand.png"]',
    )).toBeInTheDocument()
  })

  it('shows monster stats, habitat, description, opening actions and a deck list modal', async () => {
    vi.spyOn(bestiaryApi, 'getBestiary').mockResolvedValueOnce({
      ...emptyBestiary,
      encounteredEnemyIds: ['jaw_worm'],
    })
    const { container } = render(
      <TooltipHost>
        <AchievementsScreen accountId="a" onBack={() => { }} />
      </TooltipHost>,
    )
    fireEvent.click(await screen.findByRole('tab', { name: /^モンスター/ }))
    expect(await screen.findByText('アギトムシ')).toBeInTheDocument()

    const cell = container.querySelector('.achievements__character-cell--monster')!
    expect(cell.querySelector('.actor-stats__item--attack')).toHaveTextContent('攻撃力7')
    expect(cell).toHaveTextContent('生息地：Act 1')
    expect(cell).toHaveTextContent('ポジション：通常（弱）')
    expect(cell).toHaveTextContent('顎で噛みつく虫。')
    expect(cell).toHaveTextContent('登場時行動')

    fireEvent.click(screen.getByRole('button', { name: 'アギトムシの行動デッキ（2枚）を表示' }))
    expect(screen.getByRole('dialog', { name: 'アギトムシの行動デッキ (2枚)' })).toBeInTheDocument()
    // 登場時行動なしの時は、カードを確認するボタンを出さない。
    expect(screen.queryByRole('button', { name: /登場時行動/ })).not.toBeInTheDocument()
  })

  it('opens opening actions as a card list when the monster has them', async () => {
    vi.spyOn(bestiaryApi, 'getBestiary').mockResolvedValueOnce({
      ...emptyBestiary,
      encounteredEnemyIds: ['jaw_worm'],
    })
    const enemies = await catalogApi.fetchEnemyCatalog()
    vi.spyOn(catalogApi, 'fetchEnemyCatalog').mockResolvedValue({
      jaw_worm: { ...enemies.jaw_worm, openingActions: ['strike'] },
    })
    render(
      <TooltipHost>
        <AchievementsScreen accountId="a" onBack={() => { }} />
      </TooltipHost>,
    )
    fireEvent.click(await screen.findByRole('tab', { name: /^モンスター/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'アギトムシの登場時行動（1枚）を表示' }))
    expect(screen.getByRole('dialog', { name: 'アギトムシの登場時行動 (1枚)' })).toBeInTheDocument()
  })

  it('does not expose an undiscovered enemy name or image', async () => {
    const { container } = render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    fireEvent.click(await screen.findByRole('tab', { name: /^モンスター/ }))

    expect(screen.getByText('???')).toBeInTheDocument()
    expect(screen.queryByText('アギトムシ')).not.toBeInTheDocument()
    expect(container.querySelector(
      'img[src="/assets/actors/enemies/jaw_worm/stand.png"]',
    )).not.toBeInTheDocument()
  })

  it('history tab shows empty message when no history', async () => {
    vi.spyOn(historyApi, 'getHistory').mockResolvedValueOnce([])
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    await screen.findByRole('tab', { name: /履歴/ })
    fireEvent.click(screen.getByRole('tab', { name: /履歴/ }))
    await screen.findByText('履歴なし')
    expect(screen.getByText('▸ 履歴')).toBeInTheDocument()
  })

  it('history row expands on click to show acquired/encountered sets', async () => {
    render(<AchievementsScreen accountId="a" onBack={() => { }} />)
    await screen.findByRole('tab', { name: /履歴/ })
    fireEvent.click(screen.getByRole('tab', { name: /履歴/ }))
    const row = await screen.findByText(/Cleared.*Act3/)
    fireEvent.click(row)
    expect(screen.getByText(/jaw_worm/)).toBeInTheDocument()
    expect(screen.getByText(/burning_blood/)).toBeInTheDocument()
  })

  it('back button fires onBack', async () => {
    const onBack = vi.fn()
    render(<AchievementsScreen accountId="a" onBack={onBack} />)
    const back = await screen.findByRole('button', { name: '戻る' })
    fireEvent.click(back)
    expect(onBack).toHaveBeenCalled()
  })
})
