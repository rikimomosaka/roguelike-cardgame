// ランの画面の、場面ごとの決まり（店で足りない品・イベントで手に入れた物・戦いの途中で見る地図・返事を失った時）。
// 差し替えるのは、サーバーへの命令・図鑑・戦場の中身・音だけ。動きは止めて、待たずに確かめる。
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import type { EventInstanceDto, MerchantInventoryDto, PackItem, RunSnapshotDto, RunStateDto, TileKind } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { MERCHANT_LINES } from '../../presentation/merchantLines'
import { forgetPen } from './penLines'
import { RunScreen } from './RunScreen'

const { server, stand } = vi.hoisted(() => ({
  server: {
    skipActForDebug: vi.fn(),
    getCurrentRun: vi.fn(), moveToNode: vi.fn(), abandonRun: vi.fn(), heartbeat: vi.fn(async () => undefined),
    buyFromMerchant: vi.fn(), discardAtMerchant: vi.fn(), leaveMerchant: vi.fn(), chooseEvent: vi.fn(), chooseEventRelic: vi.fn(), selectEventCards: vi.fn(),
  },
  stand: { potionsLoading: false, sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } },
}))
vi.mock('../../api/debug', () => ({ skipActForDebug: server.skipActForDebug }))
vi.mock('../../api/runs', async original => ({
  ...await original<typeof import('../../api/runs')>(),
  getCurrentRun: server.getCurrentRun, moveToNode: server.moveToNode, abandonRun: server.abandonRun, heartbeat: server.heartbeat,
}))
vi.mock('../../api/merchant', async original => ({
  ...await original<typeof import('../../api/merchant')>(),
  buyFromMerchant: server.buyFromMerchant, discardAtMerchant: server.discardAtMerchant, leaveMerchant: server.leaveMerchant,
}))
vi.mock('../../api/event', () => ({ chooseEvent: server.chooseEvent, chooseEventRelic: server.chooseEventRelic, selectEventCards: server.selectEventCards }))
vi.mock('../../context/AccountContext', () => ({ useAccount: () => ({ accountId: 'alice' }) }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: 'off', settings: { motionLevel: 'off', screenShake: true, flashes: true, uiScale: 100 }, updatePresentationSettings: vi.fn() }),
}))
vi.mock('../../hooks/useCardCatalog', () => {
  const card = (name: string, cardType = 'Attack') => ({ name, rarity: 1, cardType, cost: 1, description: '', effects: [] })
  const catalog = { jab: card('小突き'), wall: card('鉄壁', 'Skill'), ache: { ...card('鈍痛', 'Curse'), rarity: 5 } }
  const names = Object.fromEntries(Object.entries(catalog).map(([id, { name }]) => [id, name]))
  const potions = { tonic: { name: '強壮薬', description: '攻勢を得る', rarity: 1 } }
  return {
    useCardCatalog: () => ({ names, catalog }),
    usePotionCatalog: () => stand.potionsLoading
      ? { names: {}, catalog: null, loading: true }
      : { names: { tonic: '強壮薬' }, catalog: potions, loading: false },
  }
})
vi.mock('../../hooks/useRelicCatalog', () => {
  const catalog = { lens: { name: '賢者のレンズ', rarity: 'Rare', effectText: '候補が増える' }, ember: { name: '残り火', rarity: 'Epic', effectText: '火が残る' } }
  return { useRelicCatalog: () => ({ names: {}, catalog }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
vi.mock('../../hooks/useCharacterCatalog', () => {
  const sera = {
    id: 'default', name: 'セラ', description: '剣士', characterClass: 'Striker', maxHp: 80, attack: 5, defense: 4, energyPerTurn: 3, drawPerTurn: 5,
    traitName: '残光の軌跡', traitEffects: '終撃を使うと[N:1]枚引く。', skills: [{ id: 'tactical', name: '瞬歩', effects: '[N:2]枚引く。' }],
  }
  return { useCharacterCatalog: () => ({ catalog: { default: sera }, names: { default: 'セラ' }, loading: false }) }
})
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))
/** 戦場の代わり。付け直されると、数え直しになる（途中で地図を見ても、戦場は作り直さない）。 */
vi.mock('../battle/BattleView', () => ({
  BattleView: ({ onReady }: { onReady: () => void }) => {
    const [plays, setPlays] = useState(0)
    useEffect(onReady, [onReady])
    return <button type="button" className="kv-battle" onClick={() => setPlays(value => value + 1)}>戦場 {plays}</button>
  },
}))

const node = (id: number, kind: TileKind, row: number, outgoingNodeIds: number[]) => ({ id, kind, row, column: 1, outgoingNodeIds })

function trip(kind: TileKind, over: Partial<RunStateDto> = {}): RunSnapshotDto {
  return {
    run: {
      schemaVersion: 10, currentAct: 1, currentNodeId: 2, visitedNodeIds: [1, 2], unknownResolutions: {}, characterId: 'default', currentHp: 61, maxHp: 80, gold: 600,
      deck: [{ id: 'jab', upgraded: false }], backpack: { width: 3, height: 3, items: [] }, activeBattle: null, activeReward: null, activeMerchant: null, activeEvent: null,
      activeRestPending: false, activeRestCompleted: false, relics: ['lens'], playSeconds: 0, progress: 'InProgress', savedAtUtc: 'x', activeActStartRelicChoice: null, ...over,
    },
    map: { startNodeId: 1, bossNodeId: 4, nodes: [node(1, 'Start', 0, [2]), node(2, kind, 1, [3]), node(3, 'Enemy', 2, [4]), node(4, 'Boss', 3, [])] },
  } as unknown as RunSnapshotDto
}

function open(snapshot: RunSnapshotDto) {
  const onAbandoned = vi.fn()
  const onExitToHub = vi.fn()
  render(<TooltipHost><RunScreen snapshot={snapshot} onExitToHub={onExitToHub} onFinished={vi.fn()} onAbandoned={onAbandoned} /></TooltipHost>)
  return { onAbandoned, onExitToHub }
}
const press = (target: HTMLElement) => act(async () => { fireEvent.click(target) })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const relicsInHeader = () => within(screen.getByRole('group', { name: 'レリック' })).queryAllByRole('img').map(badge => badge.getAttribute('aria-label'))

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  for (const command of Object.values(server)) command.mockReset()
  server.heartbeat.mockResolvedValue(undefined)
  stand.potionsLoading = false
  Object.values(stand.sound).forEach(cue => cue.mockClear())
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('層をスキップ（開発用）', () => {
  const skip = '層をスキップ（開発用）'
  it('出発前でも押せる。確認でやめた時は送らず、進めた時は返事の地図を開く', async () => {
    const start = (currentAct: number) => trip('Enemy', { currentAct, currentNodeId: 1, visitedNodeIds: [] })
    open(start(1))
    await press(button(skip))
    await press(button('やめる'))
    expect(server.skipActForDebug).not.toHaveBeenCalled()
    server.skipActForDebug.mockResolvedValueOnce(start(2)).mockResolvedValueOnce(start(3))
    await press(button(skip))
    await press(button('次の層へ進む'))
    expect(server.skipActForDebug).toHaveBeenCalledExactlyOnceWith('alice')
    expect(document.querySelector('.kv-map')).toHaveAttribute('data-act', '2')
    await press(button(skip))
    await press(button('次の層へ進む'))
    expect(document.querySelector('.kv-map')).toHaveAttribute('data-act', '3')
    expect(screen.queryByText(skip)).toBeNull()
    expect(server.getCurrentRun).not.toHaveBeenCalled()
  })

  it('商人を開いている間も、地図を覗いている間も出さない', async () => {
    open(trip('Merchant', { activeMerchant: { cards: [], relics: [], potions: [], discardSlotUsed: false, discardPrice: 500 } }))
    expect(screen.queryByText(skip)).toBeNull()
    await press(button('地図（第1層）'))
    expect(screen.queryByText(skip)).toBeNull()
  })
})

describe('上の帯の、主人公の顔', () => {
  it('重ねると能力値と特性が、押すと技まで書いた頁が開く。能力値は、旅で変わった今の値', async () => {
    open(trip('Enemy', { heroStats: { attack: 7, defense: 4, energyPerTurn: 3, drawPerTurn: 6 }, maxHp: 91 }))
    const face = button('セラの様子を見る')
    fireEvent.mouseEnter(face)
    const tip = document.querySelector('[role="tooltip"]')
    expect(tip).toHaveTextContent('残光の軌跡')
    expect(tip).toHaveTextContent('91')

    await press(face)
    const page = within(screen.getByRole('dialog', { name: '主人公' }))
    expect(page.getByRole('tab', { name: '主人公' })).toHaveAttribute('aria-selected', 'true')
    expect(page.getByRole('heading', { name: 'セラ' })).toBeInTheDocument()
    expect(page.getByText('瞬歩')).toBeInTheDocument()
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })

  it('同じ窓から、デッキとレリックにも移れる。デッキのボタンからは、デッキが先に開く', async () => {
    open(trip('Enemy'))
    await press(button('セラの様子を見る'))
    await press(screen.getByRole('tab', { name: 'レリック 1個' }))
    expect(within(screen.getByRole('dialog', { name: '持ち物' })).getByText('賢者のレンズ')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    await press(button(/^デッキ 1枚/))
    expect(screen.getByRole('tab', { name: 'デッキ 1枚' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('ひと休みのキー', () => {
  const key = (value: string, over: KeyboardEventInit = {}) => act(async () => { fireEvent.keyDown(window, { key: value, ...over }) })

  it('S で設定、X であきらめる確認、Q でメニューへ。メニューを開いていない時は、何も起きない', async () => {
    const { onAbandoned, onExitToHub } = open(trip('Enemy'))
    for (const name of ['s', 'x', 'q']) await key(name)
    expect(screen.queryByRole('dialog')).toBeNull()

    await key('Escape')
    expect(screen.getByRole('dialog', { name: 'ひと休み' })).not.toHaveTextContent('従来')
    await key('x')
    expect(screen.getByRole('dialog', { name: '旅をあきらめる' })).toBeInTheDocument()
    // 確認の窓では、もう一度 X を押しても、Q を押しても、何も決まらない。
    await key('x')
    await key('q')
    expect([onAbandoned.mock.calls.length, onExitToHub.mock.calls.length, server.abandonRun.mock.calls.length]).toEqual([0, 0, 0])
    await key('Escape')
    // 設定からは、Esc でひと休みへ戻る。設定を見ている間は、Q も効かない。
    await key('s')
    expect(screen.getByRole('heading', { name: '設定' })).toBeInTheDocument()
    await key('q')
    await key('Escape')
    expect(screen.getByRole('dialog', { name: 'ひと休み' })).toBeInTheDocument()
    // 修飾キーと組み合わせた時（保存など）と、押しっぱなしは、数えない。
    await key('q', { ctrlKey: true })
    await key('q', { repeat: true })
    expect(onExitToHub).not.toHaveBeenCalled()
    await key('Q')
    expect(onExitToHub).toHaveBeenCalledTimes(1)
  })

  it('ひと休みの窓の隅に、版の印が出る（Vitest には埋め込みが無いので「不明」）', async () => {
    open(trip('Enemy'))
    await key('Escape')
    expect(within(screen.getByRole('dialog', { name: 'ひと休み' })).getByText('版 不明')).toHaveClass('kv-stamp')
  })
})

describe('商人', () => {
  const offer = (kind: string, id: string, price: number, sold = false) => ({ kind, id, price, sold })
  const inventory = (over: Partial<MerchantInventoryDto> = {}): MerchantInventoryDto => ({
    cards: [offer('card', 'jab', 500), offer('card', 'wall', 750)], relics: [offer('relic', 'ember', 1500), offer('relic', 'lens', 200, true)],
    potions: [offer('potion', 'tonic', 600)], discardSlotUsed: false, discardPrice: 500, ...over,
  })
  const shop = (over: Partial<MerchantInventoryDto> = {}, gold = 600) => trip('Merchant', { gold, activeMerchant: inventory(over) })
  const words = () => document.querySelector('.kv-counter__say')
  /** 図鑑の名前で引く札の、値札ごとの枠。 */
  const frameOf = (name: string) => button(name).closest<HTMLElement>('.kv-shop__card')!

  it('ゴールドが足りない品だけが暗い。暗い品も手に取って、説明と、あといくら足りないかを見られる', async () => {
    open(shop())
    expect(frameOf('小突き')).not.toHaveAttribute('data-poor')
    expect(frameOf('鉄壁')).toHaveAttribute('data-poor', 'true')
    expect(button('強壮薬 600ゴールド')).not.toHaveAttribute('data-poor')
    const ember = button('残り火 1500ゴールド（ゴールド不足）')
    expect(ember).toHaveAttribute('data-poor', 'true')
    expect(ember).toBeEnabled()

    await press(ember)
    expect(ember).toHaveAttribute('aria-pressed', 'true')
    expect(words()).toHaveTextContent('火が残る')
    expect(button(/あと900ゴールド不足/)).toBeDisabled()
    expect(server.buyFromMerchant).not.toHaveBeenCalled()

    await press(button('強壮薬 600ゴールド'))
    expect(button(/^購入する/)).toBeEnabled()
  })

  it('売り切れた品は選べず、足りない印も付けない', () => {
    open(shop())
    const sold = button('賢者のレンズ（売切）')
    expect(sold).toBeDisabled()
    expect(sold).not.toHaveAttribute('data-poor')
  })

  it('買うと、その品の命令だけを送り、残りのゴールドで足りなくなった品が暗くなる', async () => {
    server.buyFromMerchant.mockResolvedValue(trip('Merchant', {
      gold: 100, deck: [{ id: 'jab', upgraded: false }, { id: 'jab', upgraded: false }], activeMerchant: inventory({ cards: [offer('card', 'jab', 500, true), offer('card', 'wall', 750)] }),
    } as Partial<RunStateDto>))
    open(shop())
    await press(button('小突き'))
    await press(button(/^購入する/))
    expect(server.buyFromMerchant).toHaveBeenCalledExactlyOnceWith('alice', { kind: 'card', id: 'jab' })
    expect(stand.sound.se).toHaveBeenCalledWith('purchase')
    expect(screen.getByRole('group', { name: 'ゴールド 100' })).toBeInTheDocument()
    expect(button('強壮薬 600ゴールド（ゴールド不足）')).toHaveAttribute('data-poor', 'true')
    expect(screen.queryByRole('button', { name: /^購入する/ })).toBeNull()
  })

  it('消耗品の形を読み込む間は消耗品だけ購入を待つ', async () => {
    stand.potionsLoading = true
    open(shop())
    await press(button('tonic 600ゴールド'))
    expect(button(/^購入する/)).toBeDisabled()
    await press(button('小突き'))
    expect(button(/^購入する/)).toBeEnabled()
    expect(server.buyFromMerchant).not.toHaveBeenCalled()
  })

  it('空きに入った購入品はすぐに容量へ反映し、整理を挟まず退店できる', async () => {
    const tonic: PackItem = { id: 1, definitionId: 'tonic', shape: '#', origin: 'Stored', position: { x: 0, y: 0 }, consumable: false }
    server.buyFromMerchant.mockResolvedValue(trip('Merchant', {
      gold: 0, activeMerchant: inventory({ potions: [offer('potion', 'tonic', 600, true)] }),
      backpack: { width: 3, height: 3, items: [tonic] },
    }))
    open(shop())
    await press(button('強壮薬 600ゴールド'))
    await press(button(/^購入する/))
    expect(server.buyFromMerchant).toHaveBeenCalledExactlyOnceWith('alice', { kind: 'potion', id: 'tonic' })
    expect(button('バックパック 1/9マス')).toBeInTheDocument()
    expect(button('強壮薬（売切）')).toBeDisabled()
    expect(button('立ち去る')).toBeEnabled()
    expect(document.querySelector('.pack-layer')).toBeNull()
  })

  it('サーバーで初めて満杯と判明した時も購入の確認に戻り、キャンセルできる', async () => {
    const title = 'バックパックがいっぱいですが購入しますか？'
    server.buyFromMerchant.mockRejectedValueOnce(new ApiError(409, JSON.stringify({ title })))
    server.getCurrentRun.mockResolvedValue(shop())
    open(shop())
    await press(button('強壮薬 600ゴールド'))
    await press(button(/^購入する/))
    expect(screen.getByRole('dialog', { name: '消耗品の購入' })).toHaveTextContent(title)
    expect(stand.sound.se).not.toHaveBeenCalledWith('purchase')
    expect(screen.queryByText(/取引に失敗/)).toBeNull()
    await press(button('キャンセル'))
    expect(server.buyFromMerchant).toHaveBeenCalledExactlyOnceWith('alice', { kind: 'potion', id: 'tonic' })
    expect(button('強壮薬 600ゴールド')).toBeEnabled()
    expect(screen.getByRole('group', { name: 'ゴールド 600' })).toBeInTheDocument()
  })

  it('満杯以外の409で廃棄欄への購入を提案しない', async () => {
    server.buyFromMerchant.mockRejectedValueOnce(new ApiError(409, JSON.stringify({ title: '売り切れ' })))
    server.getCurrentRun.mockResolvedValue(shop({ potions: [offer('potion', 'tonic', 600, true)] }))
    open(shop())
    await press(button('強壮薬 600ゴールド'))
    await press(button(/^購入する/))
    expect(screen.queryByRole('dialog', { name: '消耗品の購入' })).toBeNull()
    expect(document.querySelector('.kv-toast')).toHaveTextContent('取引に失敗')
    expect(button('強壮薬（売切）')).toBeDisabled()
  })

  it('満杯を了承して買った品は、上の帯へ飛び終えてから整理を開く。その間はほかの物を押せない', async () => {
    const full: PackItem = { id: 1, definitionId: 'box', shape: '###/###/###', origin: 'Stored', position: { x: 0, y: 0 }, consumable: false }
    const tonic: PackItem = { id: 2, definitionId: 'tonic', shape: '#', origin: 'Purchased', position: null, consumable: false }
    server.buyFromMerchant.mockResolvedValue(trip('Merchant', {
      gold: 0, activeMerchant: inventory({ potions: [offer('potion', 'tonic', 600, true)] }),
      backpack: { width: 3, height: 3, items: [full, tonic] },
    }))
    open(trip('Merchant', { activeMerchant: inventory(), backpack: { width: 3, height: 3, items: [full] } }))
    const flyer = document.createElement('div')
    flyer.className = 'kv-flyer'
    document.body.append(flyer)
    const pack = () => document.querySelector('.pack-board')
    const pass = (ms: number) => act(async () => { await new Promise(resolve => { setTimeout(resolve, ms) }) })
    await press(button('強壮薬 600ゴールド'))
    await press(button(/^購入する/))
    expect(server.buyFromMerchant).not.toHaveBeenCalled()
    await press(button('購入する（600ゴールド）'))
    expect(server.buyFromMerchant).toHaveBeenCalledExactlyOnceWith('alice', { kind: 'potion', id: 'tonic', confirmFull: true })
    await pass(260)
    expect(pack()).toBeNull()
    expect(button(/^立ち去る/)).toBeDisabled()

    flyer.remove()
    await pass(420)
    expect(pack()).not.toBeNull()
  })

  it('カードの削除も、足りなければ暗い。押すと、選ぶ窓は開かずに、いくら足りないかを言う', async () => {
    open(shop({}, 350))
    const discard = button(/カードを1枚削除する/)
    expect(discard).toHaveAttribute('data-poor', 'true')
    expect(discard).toBeEnabled()
    await press(discard)
    expect(screen.queryByRole('dialog', { name: 'カードを削除する' })).toBeNull()
    expect(words()).toHaveTextContent('あと150ゴールド足りない')
    expect(stand.sound.se).toHaveBeenCalledWith('error')
  })

  it('足りていれば、削除するカードを選ぶ窓が開く。この店でもう頼んだ後は、暗くせずに押せなくする', async () => {
    open(shop({}, 500))
    const discard = button(/カードを1枚削除する/)
    expect(discard).not.toHaveAttribute('data-poor')
    await press(discard)
    expect(screen.getByRole('dialog', { name: 'カードを削除する' })).toBeInTheDocument()
    cleanup()

    open(shop({ discardSlotUsed: true }))
    expect(button(/カードを1枚削除する/)).toBeDisabled()
    expect(button(/カードを1枚削除する/)).not.toHaveAttribute('data-poor')
  })

  describe('店員の言葉は、今いる層の地図で決まる', () => {
    const { human, machine } = MERCHANT_LINES
    const secondFloor = (patternId: string | null, over: Partial<MerchantInventoryDto> = {}, gold = 600): RunSnapshotDto => {
      const { run, map } = shop(over, gold)
      return { run: { ...run, currentAct: 2 }, map: { ...map, patternId } }
    }

    it('虚飾の廃都では機械の店員。カードを削除した後の言葉も替わる', async () => {
      server.discardAtMerchant.mockResolvedValue(secondFloor('kyoshoku', { discardSlotUsed: true }, 100))
      open(secondFloor('kyoshoku'))
      expect(words()).toHaveTextContent(machine.greeting)
      await press(button(/カードを1枚削除する/))
      const sheet = within(screen.getByRole('dialog', { name: 'カードを削除する' }))
      await press(sheet.getByRole('button', { name: '小突き' }))
      await press(sheet.getByRole('button', { name: '削除する' }))
      expect(server.discardAtMerchant).toHaveBeenCalledExactlyOnceWith('alice', 0)
      expect(words()).toHaveTextContent(machine.thanks)
      expect(document.querySelector('.kv-discard')).toHaveTextContent(machine.discardUsed)
    })

    it('第1層と、パターンの無い旧セーブの第2層では、今までの商人', () => {
      open(shop())
      expect(words()).toHaveTextContent(human.greeting)
      cleanup()
      open(secondFloor(null))
      expect(words()).toHaveTextContent(human.greeting)
    })
  })
})

describe('イベント', () => {
  const event = (over: Partial<EventInstanceDto> = {}): EventInstanceDto => ({
    eventId: 'altar', name: '黒い祭壇', startMessage: '祭壇に、炎がともっている。', chosenIndex: null,
    choices: [
      { index: 0, label: '炎に触れる', conditionSummary: null, conditionMet: true, resultMessage: '炎が、手に移った。' },
      { index: 1, label: 'ゴールドを捧げる', conditionSummary: '1000ゴールドが必要', conditionMet: false, resultMessage: '' },
    ], ...over,
  })
  const before = () => trip('Event', { activeEvent: event() })
  /** レリックと、カースを同時に手に入れた後。 */
  const after = () => trip('Event', {
    activeEvent: event({ chosenIndex: 0 }), relics: ['lens', 'ember'], deck: [{ id: 'jab', upgraded: false }, { id: 'ache', upgraded: false }] as RunStateDto['deck'],
  })

  it('地図に戻ってもイベントが残っている間は開発用の層スキップを出さない', async () => {
    open(after())
    await press(button('地図に戻る'))
    expect(document.querySelector('.kv-run')).not.toHaveAttribute('data-layer')
    expect(screen.queryByText('層をスキップ（開発用）')).toBeNull()
  })

  it('条件を満たさない選択肢は、わけを添えて選べなくする', async () => {
    open(before())
    const closed = button(/ゴールドを捧げる/)
    expect(closed).toBeDisabled()
    expect(closed).toHaveAttribute('data-unmet', 'true')
    expect(closed).toHaveTextContent('1000ゴールドが必要')
    expect(button('炎に触れる')).toBeEnabled()
    expect(button('炎に触れる')).not.toHaveAttribute('data-unmet')
  })

  it('レリックとカースを同時に手に入れたら、レリック → カースの順に、1 つずつ見せる。見せるまでは、上の帯にも出さない', async () => {
    server.chooseEvent.mockResolvedValue(after())
    open(before())
    await press(button('炎に触れる'))
    expect(server.chooseEvent).toHaveBeenCalledExactlyOnceWith('alice', 0)

    const relic = button('レリックを手に入れた：残り火。閉じる')
    expect(relic).toHaveTextContent('火が残る')
    expect(screen.queryByRole('button', { name: /デッキに加わりました/ })).toBeNull()
    expect(relicsInHeader()).toEqual(['賢者のレンズ'])

    await press(relic)
    expect(relicsInHeader()).toEqual(['賢者のレンズ', '残り火'])
    const curse = button('デッキに加わりました。閉じる')
    expect(within(curse).getByText('鈍痛')).toBeInTheDocument()

    await press(curse)
    expect(screen.queryByRole('button', { name: /閉じる$/ })).toBeNull()
    expect(button('地図に戻る')).toBeEnabled()
  })

  it('命令がうまくいかなければ知らせて、サーバーの今の状態に合わせ直す（返事だけを失った時も、先へ進める）', async () => {
    server.chooseEvent.mockRejectedValue(new Error('offline'))
    server.getCurrentRun.mockResolvedValue(after())
    open(before())
    await press(button('炎に触れる'))
    expect(document.querySelector('.kv-toast')).toHaveTextContent('選択を確定できませんでした')
    expect(server.getCurrentRun).toHaveBeenCalledTimes(1)
    expect(button('地図に戻る')).toBeEnabled()
    expect(relicsInHeader()).toEqual(['賢者のレンズ', '残り火'])
  })

  it('ほかの所でランが終わっていたら、メニューへ戻す', async () => {
    server.chooseEvent.mockRejectedValue(new Error('gone'))
    server.getCurrentRun.mockResolvedValue(null)
    const { onAbandoned } = open(before())
    await press(button('炎に触れる'))
    expect(onAbandoned).toHaveBeenCalledExactlyOnceWith(null, expect.objectContaining({ run: expect.objectContaining({ characterId: 'default' }) as unknown }))
  })
})

describe('戦い・場面の途中で、地図を見る', () => {
  const map = () => button('地図（第1層）')
  const screenOf = () => document.querySelector<HTMLElement>('.kv-run')!
  const fighting = () => trip('Enemy', { activeBattle: { encounterId: 'x' } as unknown as RunStateDto['activeBattle'] })

  it('戦いの途中でも今いる場所が見られ、戻っても戦場はそのまま続く', async () => {
    open(fighting())
    await press(button('戦場 0'))
    expect(document.querySelector('.kv-map')).toBeNull()

    await press(map())
    expect(map()).toHaveAttribute('aria-pressed', 'true')
    expect(screenOf()).toHaveAttribute('data-peek', 'true')
    expect(screen.queryByText('層をスキップ（開発用）')).toBeNull()
    expect(document.querySelector('[aria-current="location"]')).toHaveAttribute('data-node-id', '2')
    // 眺めるだけ。先のマスを押しても進まない。
    const ahead = button('戦闘（3段目・進める）')
    expect(ahead).toHaveAttribute('aria-disabled', 'true')
    await press(ahead)
    expect(server.moveToNode).not.toHaveBeenCalled()

    await press(button('戦いに戻る'))
    expect(document.querySelector('.kv-map')).toBeNull()
    expect(screenOf()).not.toHaveAttribute('data-peek')
    expect(button('戦場 1')).toBeInTheDocument()
  })

  it('M キーで開け閉めできる。Esc は地図を閉じるだけで、メニューは開かない', () => {
    open(fighting())
    const key = (name: string) => fireEvent.keyDown(document.body, { key: name })
    key('m')
    expect(map()).toHaveAttribute('aria-pressed', 'true')
    key('m')
    expect(map()).toHaveAttribute('aria-pressed', 'false')
    key('M')
    key('Escape')
    expect(map()).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('dialog')).toBeNull()
    key('Escape')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // 窓を開いている間は、M では替わらない。
    key('m')
    expect(map()).toHaveAttribute('aria-pressed', 'false')
  })

  it('店などの場面でも同じ。地図を歩いている間は、もう見えているので出さない', async () => {
    open(trip('Merchant', { activeMerchant: { cards: [], relics: [], potions: [], discardSlotUsed: false, discardPrice: 500 } }))
    await press(map())
    await press(button('元の場面に戻る'))
    expect(button(/^立ち去る/)).toBeInTheDocument()
    cleanup()

    open(trip('Enemy'))
    expect(document.querySelector('.kv-map')).not.toBeNull()
    expect(screen.queryByRole('button', { name: '地図（第1層）' })).toBeNull()
  })
})

describe('地図のペン', () => {
  const pen = () => button('ペン')
  const next = () => button('戦闘（3段目・進める）')
  const lines = () => document.querySelector('.kv-map__ink')!.getAttribute('data-lines')
  const paper = () => document.querySelector('.kv-map__sheet')
  const key = (name: string) => fireEvent.keyDown(document.body, { key: name })
  const draw = (from: Element, right = false) => {
    const mouse = { pointerId: 1, pointerType: 'mouse', buttons: right ? 2 : 1 }
    fireEvent.pointerDown(from, { ...mouse, button: right ? 2 : 0, clientX: 300, clientY: 300 })
    fireEvent.pointerMove(window, { ...mouse, clientX: 400, clientY: 320 })
    fireEvent.pointerUp(window, { ...mouse, buttons: 0, clientX: 420, clientY: 330 })
  }
  beforeEach(forgetPen)
  afterEach(() => { vi.useRealTimers() })

  it('持っている間はマスを選べず、線だけが引ける。置いた直後の一押しでも進まない', async () => {
    vi.useFakeTimers()
    open(trip('Enemy'))
    expect(next()).not.toHaveAttribute('aria-disabled')
    expect(button(/^全部消す/)).toBeDisabled()

    await press(pen())
    expect(pen()).toHaveAttribute('aria-pressed', 'true')
    expect(next()).toHaveAttribute('aria-disabled', 'true')
    draw(paper()!)
    expect(lines()).toBe('1')
    await press(next())
    expect(server.moveToNode).not.toHaveBeenCalled()

    await press(pen())
    expect(paper()).not.toBeNull()
    act(() => { vi.advanceTimersByTime(300) })
    expect(paper()).toBeNull()
    await press(next())
    expect(server.moveToNode).toHaveBeenCalledTimes(1)
  })

  it('右ボタンなら、ペンを持たずに、マスの上からでも引ける。戻す・全消で消える', () => {
    open(trip('Enemy'))
    draw(next(), true)
    draw(document.querySelector('.kv-map')!, true)
    // 左ボタンでは引けない。ボタンの上から右で引き始めることもない。
    draw(document.querySelector('.kv-map')!)
    draw(pen(), true)
    expect(lines()).toBe('2')
    expect(server.moveToNode).not.toHaveBeenCalled()
    expect(pen()).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(button('線をひとつ戻す'))
    expect(lines()).toBe('1')
    draw(next(), true)
    fireEvent.click(button(/^全部消す/))
    expect(lines()).toBeNull()
    expect(button('線をひとつ戻す')).toBeDisabled()
  })

  it('歩く地図で引いた線は、戦いの途中で開く地図にも出て、そこでも引ける。閉じるとペンは置かれる', () => {
    open(trip('Enemy'))
    draw(document.querySelector('.kv-map')!, true)
    cleanup()

    open(trip('Enemy', { activeBattle: { encounterId: 'x' } as unknown as RunStateDto['activeBattle'] }))
    key('m')
    expect(lines()).toBe('1')
    fireEvent.click(pen())
    draw(paper()!)
    expect(lines()).toBe('2')
    // ペンを持っていても、M で戦いに戻れる。
    key('m')
    expect(document.querySelector('.kv-map')).toBeNull()
    key('m')
    expect(lines()).toBe('2')
    expect(pen()).toHaveAttribute('aria-pressed', 'false')
  })

  it('Esc は、まずペンを置く。地図を閉じたりメニューを開いたりするのは、その次', () => {
    open(trip('Enemy'))
    fireEvent.click(pen())
    key('Escape')
    expect(pen()).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('dialog')).toBeNull()
    key('Escape')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
