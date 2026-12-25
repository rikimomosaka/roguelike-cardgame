import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCharacterCatalog, getCardCatalog } from '../api/catalog'
import { startNewRun } from '../api/runs'
import { fetchPartyLimit } from '../api/party'
import type { RunSnapshotDto } from '../api/types'
import { TooltipHost } from '../components/Tooltip'
import { CharacterPickScreen } from './CharacterPickScreen'

vi.mock('../api/catalog', () => ({
  fetchCharacterCatalog: vi.fn(),
  fetchUnitCatalog: vi.fn().mockResolvedValue({}),
  peekUnitCatalog: vi.fn(() => null),
  peekCharacterCatalog: vi.fn(() => null),
  peekEnemyCatalog: vi.fn(() => null),
  getCardCatalog: vi.fn(),
  subscribeCardCatalog: vi.fn(() => () => {}),
}))

vi.mock('../api/runs', () => ({
  startNewRun: vi.fn(),
}))

vi.mock('../api/party', () => ({
  fetchPartyLimit: vi.fn(),
}))

const characters = {
  default: {
    id: 'default',
    name: '冒険者',
    maxHp: 80,
    startingGold: 1000,
    potionSlotCount: 3,
    heightTier: 1,
    characterClass: 'Striker' as const,
    deck: ['strike', 'strike', 'defend'],
    description: '攻撃を得意とする冒険者。',
    traitName: '連閃',
    classTraitName: '先駆け',
    classTraitEffects: '味方のゲージ+[N:1]。',
    traitDescription: '最大コンボ4で残光を得る。',
    traitEffects: '自身の最大コンボが[N:4]以上になった時、自身に[S:afterimage][N:1]を付与する。',
    energyPerTurn: 3,
    drawPerTurn: 5,
    skills: [
      {
        id: 'tactical',
        name: '刃風展開',
        energyCost: 0,
        comboGaugeCost: 3,
        oncePerTurn: true,
        usesPerTurn: 1,
        description: '[N:1]枚引く。自身に[S:omnistrike][N:1]を付与する。',
        requiresCardsInHand: false,
      },
      {
        id: 'ultimate',
        name: '一気呵成',
        energyCost: 0,
        comboGaugeCost: 6,
        oncePerTurn: true,
        usesPerTurn: 1,
        description: '自身に[S:vigor][N:1]、[S:afterimage][N:1]を付与する。',
        requiresCardsInHand: false,
      },
    ],
  },
}

const cards = {
  strike: {
    id: 'strike',
    name: 'strike',
    displayName: 'ストライク',
    rarity: 0,
    cardType: 'Attack',
    cost: 1,
    upgradedCost: 1,
    upgradable: true,
    description: '敵単体に6アタック。',
    upgradedDescription: '敵単体に9アタック。',
  },
  defend: {
    id: 'defend',
    name: 'defend',
    displayName: '防御',
    rarity: 0,
    cardType: 'Skill',
    cost: 1,
    upgradedCost: 1,
    upgradable: true,
    description: '自身に5ブロック。',
    upgradedDescription: '自身に8ブロック。',
  },
}

const snapshot = {
  run: { schemaVersion: 8, progress: 'InProgress', currentNodeId: 0 },
  map: { startNodeId: 0, bossNodeId: 1, nodes: [] },
} as unknown as RunSnapshotDto

function renderPicker(overrides: Partial<React.ComponentProps<typeof CharacterPickScreen>> = {}) {
  const props: React.ComponentProps<typeof CharacterPickScreen> = {
    accountId: 'alice',
    force: false,
    onStarted: vi.fn(),
    onBack: vi.fn(),
    ...overrides,
  }
  return {
    props,
    ...render(
      <TooltipHost>
        <CharacterPickScreen {...props} />
      </TooltipHost>,
    ),
  }
}

describe('CharacterPickScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchCharacterCatalog).mockResolvedValue(characters)
    vi.mocked(getCardCatalog).mockResolvedValue(cards)
    vi.mocked(startNewRun).mockResolvedValue(snapshot)
    vi.mocked(fetchPartyLimit).mockResolvedValue(1)
  })

  it('全員からクラスを絞ってもカタログ順を保ち、準備中と非表示を区別する', async () => {
    vi.mocked(fetchCharacterCatalog).mockResolvedValue({
      ...characters,
      guardian_mireille: { ...characters.default, id: 'guardian_mireille', name: 'ミレイユ', characterClass: 'Guardian', playable: false },
      striker_cain: { ...characters.default, id: 'striker_cain', name: 'カイン', releaseWave: 3 },
      tactician_arle: { ...characters.default, id: 'tactician_arle', name: 'アルル', characterClass: 'Tactician', releaseWave: 2 },
      tutorial_tsukasa: { ...characters.default, id: 'tutorial_tsukasa', name: 'つかさ', hidden: true },
    })
    const { container } = renderPicker()
    await screen.findByLabelText('ミレイユ（準備中・選択できません）')
    const ids = () => Array.from(container.querySelectorAll('[data-portrait]'), item => item.getAttribute('data-portrait'))
    expect(ids()).toEqual(['default', 'guardian_mireille', 'striker_cain', 'tactician_arle'])
    fireEvent.click(screen.getByRole('tab', { name: /ストライカー/ }))
    expect(ids()).toEqual(['default', 'striker_cain'])
    fireEvent.click(screen.getByRole('tab', { name: /全員/ }))
    expect(ids()).toHaveLength(4)
  })

  it('練習のつかさは選択枠と選択後の表示にピック専用の絵を使う', async () => {
    const id = 'tutorial_tsukasa'
    vi.mocked(fetchCharacterCatalog).mockResolvedValue({
      ...characters,
      [id]: { ...characters.default, id, name: '歌言つかさ', hidden: true },
    })
    const { container } = renderPicker({
      tutorial: { heroId: id, onSelect: vi.fn(), onOther: vi.fn(), onStart: vi.fn(), onSkip: vi.fn() },
    })
    const tile = await screen.findByRole('button', { name: '歌言つかさを選択' })
    expect(container.querySelector('.character-pick__tile')).toBe(tile)
    expect(screen.queryByRole('tab', { name: /全員/ })).toBeNull()
    const image = tile.querySelector('.achievements__character-portrait img')!
    const pick = '/assets/portraits_hd/tutorial_tsukasa_pick.webp'
    expect(image).toHaveAttribute('src', pick)
    fireEvent.click(tile)
    expect(container.querySelector('.character-pick__party-member img')).toHaveAttribute('src', pick)
    fireEvent.error(image)
    expect(image).toHaveAttribute('src', '/assets/portraits/tutorial_tsukasa.png')
  })

  // 複数キャラのラン（2026-12-06〜）: 押した順がスロット順。
  describe('複数キャラを選ぶ', () => {
    const trio = {
      ...characters,
      striker_shion: { ...characters.default, id: 'striker_shion', name: 'シオン' },
      striker_cain: { ...characters.default, id: 'striker_cain', name: 'カイン' },
    }
    beforeEach(() => {
      vi.mocked(fetchCharacterCatalog).mockResolvedValue(trio)
    })

    it('押した順に番号が付き、その順で characterIds を送る', async () => {
      renderPicker({ selectionLimit: 4 })
      await screen.findByRole('button', { name: 'シオンを選択' })

      fireEvent.click(screen.getByRole('button', { name: 'シオンを選択' }))
      fireEvent.click(screen.getByRole('button', { name: '冒険者を選択' }))

      expect(screen.getByRole('button', { name: 'シオンを選択解除' })).toHaveTextContent('1 人目')
      expect(screen.getByRole('button', { name: '冒険者を選択解除' })).toHaveTextContent('2 人目')
      fireEvent.click(screen.getByRole('button', { name: 'この 2 人で開始' }))
      await waitFor(() => expect(startNewRun).toHaveBeenCalledWith('alice', false, ['striker_shion', 'default']))
    })

    it('外すと、後ろの人の番号が詰まる', async () => {
      renderPicker({ selectionLimit: 4 })
      await screen.findByRole('button', { name: 'シオンを選択' })
      fireEvent.click(screen.getByRole('button', { name: 'シオンを選択' }))
      fireEvent.click(screen.getByRole('button', { name: 'カインを選択' }))

      fireEvent.click(screen.getByRole('button', { name: 'シオンを選択解除' }))

      expect(screen.getByRole('button', { name: 'カインを選択解除' })).toHaveTextContent('1 人目')
      expect(screen.getByRole('button', { name: 'このキャラクターで開始' })).toBeEnabled()
    })

    it('上限を超えては選べない', async () => {
      renderPicker({ selectionLimit: 2 })
      await screen.findByRole('button', { name: 'シオンを選択' })
      fireEvent.click(screen.getByRole('button', { name: 'シオンを選択' }))
      fireEvent.click(screen.getByRole('button', { name: 'カインを選択' }))

      fireEvent.click(screen.getByRole('button', { name: '冒険者を選択' }))

      expect(screen.getByRole('button', { name: '冒険者を選択' })).toBeInTheDocument()
      expect(screen.getByText('2/2')).toBeInTheDocument()
    })

    it('上限を渡さない時は、サーバーに聞く', async () => {
      vi.mocked(fetchPartyLimit).mockResolvedValue(3)
      renderPicker()
      await screen.findByRole('button', { name: 'シオンを選択' })

      await waitFor(() => expect(screen.getByText('0/3')).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'シオンを選択' }))
      fireEvent.click(screen.getByRole('button', { name: 'カインを選択' }))
      expect(screen.getByRole('button', { name: 'この 2 人で開始' })).toBeEnabled()
    })

    it('上限が 1 の時は、選び直すと入れ替わる（今までどおり）', async () => {
      renderPicker()
      await screen.findByRole('button', { name: 'シオンを選択' })
      fireEvent.click(screen.getByRole('button', { name: 'シオンを選択' }))

      fireEvent.click(screen.getByRole('button', { name: 'カインを選択' }))

      expect(screen.getByRole('button', { name: 'シオンを選択' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'カインを選択解除' })).toHaveTextContent('選択中')
      expect(screen.getByText('1/1')).toBeInTheDocument()
    })
  })

  it('クラス名にフォーカスするとクラス特性を表示し、選択状態は変えない', async () => {
    renderPicker()
    const tile = await screen.findByRole('button', { name: '冒険者を選択' })
    expect(tile).not.toHaveTextContent('先駆け')
    const target = tile.querySelector('.actor-stats__item--class [tabindex="0"]')!
    expect(target).toHaveTextContent('ストライカー')
    fireEvent.focus(target)
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent('クラス特性：先駆け')
    expect(tip).toHaveTextContent('味方のゲージ+1。')
    fireEvent.blur(target)
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(tile).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows character identity, class, descriptions, and aggregated starting deck', async () => {
    const { container } = renderPicker()

    expect(await screen.findByRole('button', { name: '冒険者を選択' })).toBeInTheDocument()
    // 能力値: HP・攻撃力・守備力・ドロー・エナジー（2026-11-28 に 体力・知力・行動力 から改名）。
    expect(container.querySelector('.actor-stats__item--hp')).toHaveTextContent('HP80')
    expect(container.querySelector('.actor-stats__item--energyPerTurn')).toHaveTextContent('エナジー3')
    expect(container.querySelector('.actor-stats__item--drawPerTurn')).toHaveTextContent('ドロー5')
    expect(container.querySelector('.actor-stats__item--attack')).toHaveTextContent('攻撃力')
    expect(container.querySelector('.actor-stats__item--defense')).toHaveTextContent('守備力')
    expect(screen.getByText('攻撃を得意とする冒険者。')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '特性：連閃' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '戦技：刃風展開' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '奥義：一気呵成' })).toBeInTheDocument()
    expect(document.querySelector('[data-term="afterimage"]')).toBeInTheDocument()
    expect(document.querySelector('.character-pick__tile')).toHaveTextContent(
      '自身の最大コンボが4以上になった時、自身に残光1を付与する。',
    )
    expect(document.querySelector('.character-pick__tile')).not.toHaveTextContent('最大コンボ4で残光を得る。')
    expect(document.querySelector('.character-pick__tile')).toHaveTextContent('ゲージ3')
    expect(screen.getByText('ストライク')).toBeInTheDocument()
    expect(screen.getByText('×2')).toBeInTheDocument()
    expect(screen.getByText('防御')).toBeInTheDocument()
    expect(container.querySelector('.achievements__character-portrait img')).toHaveAttribute(
      'src', '/assets/portraits_hd/default.webp',
    )
    expect(screen.getByRole('button', { name: '冒険者を選択' })).toHaveClass(
      'character-pick__tile',
    )
  })

  it('shows keyword and status explanations from trait and skill rich text', async () => {
    renderPicker()
    await screen.findByRole('button', { name: '冒険者を選択' })

    const afterimage = document.querySelector<HTMLElement>('[data-term="afterimage"]')
    expect(afterimage).not.toBeNull()
    fireEvent.mouseEnter(afterimage!)

    const tooltip = screen.getByRole('tooltip')
    expect(within(tooltip).getAllByText('残光').length).toBeGreaterThan(0)
    expect(tooltip).toHaveTextContent('このターン最後のアタックカード')
  })

  it('opens the starting deck as inspectable cards and closes the pile modal', async () => {
    renderPicker()
    await screen.findByRole('button', { name: '冒険者を選択' })

    fireEvent.click(screen.getByRole('button', { name: '冒険者の初期デッキ（3枚）を表示' }))

    const dialog = screen.getByRole('dialog', { name: '冒険者の初期デッキ (3枚)' })
    expect(dialog.querySelector('.character-pick__deck-modal-list')).toBeInTheDocument()
    expect(within(dialog).getAllByText('ストライク')).toHaveLength(2)
    expect(within(dialog).getByText('防御')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps unimplemented class tabs visible with an explicit empty state', async () => {
    renderPicker()
    await screen.findByRole('button', { name: '冒険者を選択' })

    fireEvent.click(screen.getByRole('tab', { name: /ガーディアン/ }))

    expect(screen.getByText('このクラスのキャラクターはまだ実装されていません。')).toBeInTheDocument()
  })

  it('準備中のキャラは見せるが、選べず、初期デッキも見せない', async () => {
    vi.mocked(fetchCharacterCatalog).mockResolvedValue({
      ...characters,
      guardian_mireille: {
        ...characters.default, id: 'guardian_mireille', name: '鉄衛騎士ミレイユ',
        characterClass: 'Guardian' as const, deck: [], playable: false,
      },
    })
    renderPicker()
    await screen.findByRole('button', { name: '冒険者を選択' })
    fireEvent.click(screen.getByRole('tab', { name: /ガーディアン/ }))

    const tile = screen.getByLabelText('鉄衛騎士ミレイユ（準備中・選択できません）')
    expect(within(tile).getByText('準備中')).toBeInTheDocument()
    expect(within(tile).getByText('準備中のため非公開です。')).toBeInTheDocument()
    expect(within(tile).queryByRole('button', { name: /初期デッキ/ })).toBeNull()
    // 押しても選ばれない。
    fireEvent.click(tile)
    expect(screen.getByRole('button', { name: 'このキャラクターで開始' })).toBeDisabled()
  })

  it('starts the selected character with the preserved overwrite flag', async () => {
    const onStarted = vi.fn()
    renderPicker({ force: true, onStarted })
    await screen.findByRole('button', { name: '冒険者を選択' })

    fireEvent.click(screen.getByRole('button', { name: '冒険者を選択' }))
    fireEvent.click(screen.getByRole('button', { name: 'このキャラクターで開始' }))

    await waitFor(() => expect(startNewRun).toHaveBeenCalledWith('alice', true, ['default']))
    expect(onStarted).toHaveBeenCalledWith(snapshot)
  })

  it('prevents a second start request while the first request is pending', async () => {
    let resolveStart!: (value: RunSnapshotDto) => void
    vi.mocked(startNewRun).mockReturnValue(new Promise(resolve => { resolveStart = resolve }))
    renderPicker()
    await screen.findByRole('button', { name: '冒険者を選択' })
    fireEvent.click(screen.getByRole('button', { name: '冒険者を選択' }))

    const startButton = screen.getByRole('button', { name: 'このキャラクターで開始' })
    fireEvent.click(startButton)
    fireEvent.click(startButton)

    expect(startNewRun).toHaveBeenCalledTimes(1)
    resolveStart(snapshot)
    await waitFor(() => expect(startButton).toBeEnabled())
  })

  it('offers retry after catalog loading fails', async () => {
    vi.mocked(fetchCharacterCatalog).mockRejectedValueOnce(new Error('offline'))
    renderPicker()

    expect(await screen.findByRole('alert')).toHaveTextContent('キャラクターデータを読み込めませんでした。')
    fireEvent.click(screen.getByRole('button', { name: '再試行' }))

    expect(await screen.findByRole('button', { name: '冒険者を選択' })).toBeInTheDocument()
    expect(fetchCharacterCatalog).toHaveBeenCalledTimes(2)
  })

  it('returns without creating a run', async () => {
    const onBack = vi.fn()
    renderPicker({ onBack })
    await screen.findByRole('button', { name: '冒険者を選択' })

    fireEvent.click(screen.getByRole('button', { name: '戻る' }))

    expect(onBack).toHaveBeenCalledOnce()
    expect(startNewRun).not.toHaveBeenCalled()
  })
})
