import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardCatalog } from '../api/catalog'
import type {
  BattleCardInstanceDto,
  BattleParticipantDto,
  BattleReplayEntryDto,
  BattleStateDto,
  CombatActorDto,
  RunSnapshotDto,
} from '../api/types'
import { TooltipHost } from '../components/Tooltip'
import { PresentationContext, type PresentationContextValue } from '../presentation/PresentationContext'
import { DEFAULT_PRESENTATION_SETTINGS } from '../presentation/presentationSettings'
import type { RoomContextValue } from '../room/RoomContext'
import { BattleScreen } from './BattleScreen'

// ルームのランの戦闘: 操作するキャラは自分の席に固定。ほかの人の行動は、知らせ（BattleChanged）から
// 行動の記録を取って流す。自分が受けたカード・ポーションは、誰の何かをすぐ出す。

const roomHub = vi.hoisted(() => ({
  listeners: { run: new Set<(n?: number) => void>(), battle: new Set<(n?: number) => void>() },
}))

vi.mock('../room/RoomContext', () => ({
  useRoom: (): RoomContextValue => ({
    room: null,
    connectionState: 'connected',
    pins: {},
    strokes: [],
    drawStroke: () => {},
    undoStroke: () => {},
    clearStrokes: () => {},
    refresh: async () => null,
    setRoom: () => {},
    sendPin: () => {},
    back: () => {},
    subscribe: (signal, listener) => {
      roomHub.listeners[signal].add(listener as (n?: number) => void)
      return () => { roomHub.listeners[signal].delete(listener as (n?: number) => void) }
    },
  }),
}))

const cardCatalog: CardCatalog = {
  host_card: {
    id: 'host_card', name: 'ホストの札', displayName: 'ホストの札', rarity: 1, cardType: 'attack',
    cost: 1, upgradedCost: 1, upgradable: true, description: '5ダメージ。', upgradedDescription: '7ダメージ。',
  },
  universal_basic_attack: {
    id: 'universal_basic_attack', name: '攻撃の基本', displayName: '攻撃の基本', rarity: 0, cardType: 'attack',
    cost: 1, upgradedCost: 1, upgradable: true, description: '5ダメージ。', upgradedDescription: '7ダメージ。',
  },
  guest_card: {
    id: 'guest_card', name: 'ゲストの札', displayName: 'ゲストの札', rarity: 1, cardType: 'skill',
    cost: 1, upgradedCost: 1, upgradable: true, description: '4ブロック。', upgradedDescription: '6ブロック。',
  },
}

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ catalog: cardCatalog, names: { host_card: 'ホストの札', guest_card: 'ゲストの札' } }),
  usePotionCatalog: () => ({ catalog: null, names: {} }),
}))
vi.mock('../hooks/useRelicCatalog', () => ({ useRelicCatalog: () => ({ catalog: null, names: {} }) }))
vi.mock('../hooks/useCharacterCatalog', () => ({
  useCharacterCatalog: () => ({
    catalog: {
      sera: { id: 'sera', name: 'セラ', skills: [] },
      shion: { id: 'shion', name: 'シオン', skills: [] },
    },
    names: { sera: 'セラ', shion: 'シオン' },
    loading: false,
  }),
}))
vi.mock('../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ catalog: null, names: {}, loading: false }) }))
vi.mock('../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ catalog: {}, names: {}, loading: false }) }))

function actor(instanceId: string, definitionId: string, side: 'Ally' | 'Enemy', slotIndex: number, hp = 80): CombatActorDto {
  return {
    instanceId, definitionId, side, slotIndex, currentHp: hp, maxHp: 80,
    blockDisplay: 0, attackSingleDisplay: 0, attackRandomDisplay: 0, attackAllDisplay: 0,
    statuses: {}, currentMoveId: null, remainingLifetimeTurns: null,
    associatedSummonHeldInstanceId: null, intent: null,
  }
}

function card(instanceId: string, cardDefinitionId: string): BattleCardInstanceDto {
  return {
    instanceId, cardDefinitionId, isUpgraded: false, originalCost: 1, currentCost: 1,
    costOverride: null, adjustedDescription: null, adjustedUpgradedDescription: null,
  }
}

function participant(slot: number, overrides: Partial<BattleParticipantDto> = {}): BattleParticipantDto {
  return {
    participantId: `player:${slot}`,
    actorInstanceId: slot === 0 ? 'hero_inst' : `hero_inst_${slot}`,
    controllerKind: 'Human', ownerPlayerSlot: slot, characterId: slot === 0 ? 'sera' : 'shion',
    targetAllyIndex: slot, targetEnemyIndex: 0, energy: 3, energyPerTurn: 3, drawPerTurn: 5,
    drawPile: [], hand: [card(`hand_${slot}`, slot === 0 ? 'host_card' : 'guest_card')],
    discardPile: [], exhaustPile: [], summonHeld: [], powerCards: [],
    comboCount: 0, maxComboThisTurn: 0, comboGauge: 0, lastPlayedOrigCost: null,
    nextCardComboFreePass: false, wildUsedInCurrentCombo: false,
    usedCharacterSkillIdsThisTurn: [], characterSkillUsesThisTurn: {}, cardUsesThisTurn: {},
    cardUseLockedThisTurn: false, ownedRelicIds: [], backpack: { width: 3, height: 3, items: [] }, potionUsesThisTurn: {},
    pendingCardPlay: null, characterSkillsRestricted: false, cpuCardPlaysThisTurn: 0,
    isReady: false, humanOwned: true, pendingControllerKind: null,
    ...overrides,
  }
}

function battleState(
  participants: BattleParticipantDto[] = [participant(0), participant(1)],
  overrides: Partial<BattleStateDto> = {},
): BattleStateDto {
  const host = participants[0]
  return {
    turn: 1, phase: 'PlayerInput', outcome: 'Pending',
    allies: participants.map((p, i) => actor(p.actorInstanceId, 'hero', 'Ally', i)),
    enemies: [actor('enemy-1', 'slime', 'Enemy', 0, 30)],
    targetAllyIndex: 0, targetEnemyIndex: 0, energy: host.energy, energyPerTurn: 3,
    drawPile: [], hand: host.hand, discardPile: [], exhaustPile: [], summonHeld: [], powerCards: [],
    comboCount: 0, maxComboThisTurn: 0, comboGauge: 0, usedCharacterSkillIdsThisTurn: [],
    lastPlayedOrigCost: null, nextCardComboFreePass: false, ownedRelicIds: [], backpack: { width: 3, height: 3, items: [] },
    encounterId: 'test-encounter', pendingCardPlay: null, participants, actionRevision: 1,
    ...overrides,
  }
}

/** ルームのラン。alice がホスト（player:0）、bob がゲスト（player:1）。 */
function snapshot(myMemberId: string | null = 'player:1'): RunSnapshotDto {
  return {
    run: {
      schemaVersion: 10, currentAct: 1, currentNodeId: 1, visitedNodeIds: [0, 1], unknownResolutions: {},
      characterId: 'sera', currentHp: 80, maxHp: 80, gold: 1000, deck: [], backpack: { width: 3, height: 3, items: [] },
      activeBattle: null, activeReward: null, activeMerchant: null, activeEvent: null,
      activeRestPending: false, activeRestCompleted: false, relics: [], playSeconds: 0,
      progress: 'InProgress', savedAtUtc: '2026-12-06T00:00:00Z', activeActStartRelicChoice: null,
      partyMembers: [0, 1].map(slot => ({
        memberId: `player:${slot}`, slotIndex: slot, characterId: slot === 0 ? 'sera' : 'shion',
        controlMode: 'Human', currentHp: 80, maxHp: 80, gold: 100 + slot,
        deck: [{ id: 'universal_basic_attack', upgraded: false }], backpack: { width: 3, height: 3, items: [] }, relics: [],
        activeReward: null, activeMerchant: null, activeEvent: null,
        activeRestPending: false, activeRestCompleted: false, activeActStartRelicChoice: null,
        restHealPreview: null, discardUsesSoFar: 0,
      })),
      ...(myMemberId ? {
        room: {
          code: '123456', myMemberId, hostAccountId: 'alice',
          seats: [
            { memberId: 'player:0', accountId: 'alice', connected: true },
            { memberId: 'player:1', accountId: 'bob', connected: true },
          ],
          destinationVotes: {}, hostGraceEndsAtUtc: null,
        },
      } : {}),
    },
    map: { startNodeId: 0, bossNodeId: 2, nodes: [] },
  } as unknown as RunSnapshotDto
}

/** 設定の「戦闘UI」を「従来」にした時の表示・演出設定（ほかは既定のまま）。 */
const classicPresentation: PresentationContextValue = {
  settings: { ...DEFAULT_PRESENTATION_SETTINGS, battleTheme: 'classic', artTheme: 'original' },
  systemReducedMotion: false,
  effectiveMotionLevel: DEFAULT_PRESENTATION_SETTINGS.motionLevel,
  screenShakeEnabled: DEFAULT_PRESENTATION_SETTINGS.screenShake,
  flashesEnabled: DEFAULT_PRESENTATION_SETTINGS.flashes,
  updatePresentationSettings: () => undefined,
  resetPresentationSettings: () => undefined,
}

function renderBattle(myMemberId: string | null = 'player:1', battleTheme: 'gilded' | 'classic' = 'gilded') {
  const battle = (
    <TooltipHost>
      <BattleScreen accountId={myMemberId === 'player:0' ? 'alice' : 'bob'} snapshot={snapshot(myMemberId)} onBattleResolved={() => {}} />
    </TooltipHost>
  )
  return render(battleTheme === 'classic'
    ? <PresentationContext.Provider value={classicPresentation}>{battle}</PresentationContext.Provider>
    : battle)
}

type Sent = { url: string; body: Record<string, unknown> }
type Server = {
  /** GET /battle が返す状態（書き換えると、次の取り直しから変わる）。 */
  state: BattleStateDto
  /** 行動の記録（GET /battle/replay が、afterSequence より後の物を返す）。 */
  entries: BattleReplayEntryDto[]
  sent: Sent[]
  gets: string[]
  /** POST への返事。Promise を返すと、返事を待たせられる。 */
  handler: (sent: Sent) => unknown
}

function serve(initial: BattleStateDto): Server {
  const server: Server = {
    state: initial, entries: [], sent: [], gets: [],
    handler: () => ({ state: server.state, steps: [] }),
  }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'GET') {
      server.gets.push(url.replace(/^.*\/runs\/current\//, ''))
      if (url.includes('/battle/replay')) {
        const after = Number(new URL(url, 'http://x').searchParams.get('afterSequence') ?? 0)
        const latest = server.entries.reduce((max, e) => Math.max(max, e.sequence), 0)
        return new Response(JSON.stringify({
          fromSequenceExclusive: after, latestSequence: latest, returnedThroughSequence: latest,
          turn: null, participantId: null, actorInstanceId: null, feedState: 'live',
          isReady: false, isComplete: false, participantFeeds: [],
          entries: server.entries.filter(e => e.sequence > after),
        }), { status: 200 })
      }
      return new Response(JSON.stringify(server.state), { status: 200 })
    }
    const entry = { url: url.replace(/^.*\/runs\/current\/battle\//, ''), body: JSON.parse(String(init?.body ?? '{}')) }
    server.sent.push(entry)
    return new Response(JSON.stringify(await server.handler(entry)), { status: 200 })
  }))
  return server
}

function replayEntry(sequence: number, overrides: Partial<BattleReplayEntryDto> = {}): BattleReplayEntryDto {
  return {
    sequence, turn: 1, commandId: `cmd-alice-${sequence}`, kind: 'playCard', viewKind: 'action',
    participantId: 'player:0', actorInstanceId: 'hero_inst', revisionBefore: 1, revisionAfter: 2,
    card: {
      cardInstanceId: 'hand_0', definitionId: 'host_card', displayName: 'ホストの札', cardType: 'attack',
      rarity: 'Common', isUpgraded: false, originalCost: 1, currentCost: 1, paidCost: 1,
      description: '5ダメージ。', costChanges: [],
    },
    targetActorInstanceIds: [], effects: [], intents: [], feedChanges: [], isResolution: false, note: null,
    ability: null, stateBefore: battleState(), stateAfter: battleState(undefined, { actionRevision: 2 }),
    ...overrides,
  }
}

/** ほかの人が動いた知らせ（BattleChanged）を届ける。 */
async function battleChanged(lastSequence: number) {
  await act(async () => { roomHub.listeners.battle.forEach(listener => listener(lastSequence)) })
}

function handNames(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.hand > .card')).map(el => el.textContent ?? '')
}

/** 「ほかの人が使ったカード」の演出が一度でも出たかを見張る。 */
function watchRemoteCard(container: HTMLElement): () => boolean {
  let seen = false
  const check = () => { if (container.querySelector('[data-remote-action="card"]')) seen = true }
  const observer = new MutationObserver(check)
  observer.observe(container, { childList: true, subtree: true })
  return () => { check(); return seen }
}

const replayGets = (server: Server) => server.gets.filter(url => url.startsWith('battle/replay'))
const battleGets = (server: Server) => server.gets.filter(url => url === 'battle')

async function ready(container: HTMLElement) {
  await screen.findByRole('group', { name: 'パーティ' })
  await waitFor(() => expect(handNames(container).length).toBeGreaterThan(0))
}

describe('BattleScreen: ルームの戦闘', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    roomHub.listeners.run.clear()
    roomHub.listeners.battle.clear()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('頭上の追加の予約表示を出さず、予告の合計とHIT数は維持する', async () => {
    const state = battleState()
    for (const ally of state.allies) {
      ally.intent = {
        attackSingle: 9, attackSingleHits: 2, attackHits: 2,
        attackRandom: null, attackRandomHits: null, attackAll: null, attackAllHits: null,
        block: null, hasBuff: false, hasDebuff: false, hasHeal: false,
      }
    }
    serve(state)
    const { container } = renderBattle()
    await ready(container)
    const own = container.querySelector(`[data-actor-id="${participant(1).actorInstanceId}"]`)
    expect(container.querySelector('.attack-reservation')).toBeNull()
    expect(own?.querySelector('.intent__num')).toHaveTextContent('9')
    expect(own?.querySelector('.intent__hit-count')).toHaveTextContent('2HIT')
  })

  it('使用域を出入りすると案内が切り替わり、ドラッグの中断では送らない', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const card = container.querySelector<HTMLElement>('.hand .card[role="button"]')!
    const start = { pointerId: 1, button: 0, clientX: 400, clientY: 500 }
    fireEvent.pointerDown(card, start)
    fireEvent.pointerMove(card, { ...start, clientY: 419 })
    expect(card).not.toHaveClass('is-in-play-zone')
    fireEvent.pointerMove(card, { ...start, clientY: 418 })
    expect(card).toHaveClass('is-in-play-zone')
    fireEvent.pointerMove(card, { ...start, clientY: 430 })
    expect(card).not.toHaveClass('is-in-play-zone')
    fireEvent.pointerMove(card, { ...start, clientY: 350 })
    fireEvent.pointerCancel(card, start)
    expect(card).not.toHaveClass('is-dragging')
    expect(card).not.toHaveClass('is-in-play-zone')
    expect(sentUrls(server)).not.toContain('play-card')
  })

  it('金縁の上部に進行をまとめ、手札一覧を開くボタンは表示しない', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    expect(container.querySelector('.battle-screen')).toHaveAttribute('data-battle-theme', 'gilded')
    expect(container.querySelector('.topbar .battle-state-ribbon')).not.toBeNull()
    expect(screen.queryByRole('button', { name: '手札の詳細' })).toBeNull()
    expect(container.querySelector('.hand')).toHaveTextContent('ゲストの札')
    expect(container.querySelector('.hand')).not.toHaveTextContent('ホストの札')
    expect(sentUrls(server)).not.toContain('play-card')
  })

  it('戦闘UIを「従来」にすると、高速表示の部品（離すと使う）を出さず、予告は元のまま出る', async () => {
    const state = battleState()
    for (const ally of state.allies) {
      ally.intent = {
        attackSingle: 9, attackSingleHits: 2, attackHits: 2,
        attackRandom: null, attackRandomHits: null, attackAll: null, attackAllHits: null,
        block: null, hasBuff: false, hasDebuff: false, hasHeal: false,
      }
    }
    serve(state)
    const { container } = renderBattle('player:1', 'classic')
    await ready(container)
    expect(container.querySelector('.battle-screen')).toHaveAttribute('data-battle-theme', 'classic')
    expect(container.querySelector('.attack-reservation')).toBeNull()
    expect(screen.queryByRole('button', { name: '手札の詳細' })).toBeNull()
    for (const probe of container.querySelectorAll('.hand__probe')) expect(probe).toBeEmptyDOMElement()
    const own = container.querySelector(`.battle__slot[data-actor-id="${participant(1).actorInstanceId}"]`)
    expect(own?.querySelector('.intent__num')).toHaveTextContent('9')
    expect(own?.querySelector('.intent__hit-count')).toHaveTextContent('2HIT')
  })

  it('自分の席のキャラの手札で始まり、帯のキャラは押せない', async () => {
    serve(battleState())
    const { container } = renderBattle()
    const strip = await screen.findByRole('group', { name: 'パーティ' })
    await waitFor(() => expect(handNames(container).join()).toContain('ゲストの札'))
    expect(handNames(container).join()).not.toContain('ホストの札')
    expect(within(strip).queryByRole('button', { name: /を操作する/ })).toBeNull()
    // 一覧には席の名前が出る。自分の行は顔の枠で見分ける（「あなた」の字・READY の印・HP は出さない）。
    expect(within(strip).getByText('alice')).toBeInTheDocument()
    expect(within(strip).queryByText('あなた')).toBeNull()
    expect(strip.querySelectorAll('.room-member.is-self')).toHaveLength(1)
    expect(strip.textContent).not.toMatch(/[0-9]+[/][0-9]+/)
  })

  it('参加者は左に縦に並び、ほかの人の「行動」はそこから見る（足元には出さない）', async () => {
    serve(battleState())
    const { container } = renderBattle()
    await ready(container)

    const strip = screen.getByRole('group', { name: 'パーティ' })
    // マップと同じ部品。
    expect(strip).toHaveClass('room-members')
    // ほかの人（alice）の分だけ。自分の分は無い。
    expect(within(strip).getByRole('button', { name: 'alice の行動を見る' })).toBeInTheDocument()
    expect(within(strip).queryByRole('button', { name: 'bob の行動を見る' })).toBeNull()
    expect(container.querySelector('.battle__side--player .status-replay-button')).toBeNull()
    // 顔と HP も出す。
    expect(strip.querySelectorAll('img.room-member__portrait')).toHaveLength(2)
    expect(strip.querySelectorAll('.room-member')).toHaveLength(2)
  })

  it('「行動」は押した状態になり、もう一度押すと元の戦闘へ戻る', async () => {
    serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const button = screen.getByRole('button', { name: 'alice の行動を見る' })
    expect(button).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(button)

    await screen.findByLabelText('セラの行動再生')
    const pressed = screen.getByRole('button', { name: 'alice の行動を見る' })
    expect(pressed).toHaveAttribute('aria-pressed', 'true')
    expect(pressed).toBeEnabled()

    fireEvent.click(pressed)

    await waitFor(() => expect(screen.queryByLabelText('セラの行動再生')).toBeNull())
    expect(screen.getByRole('button', { name: 'alice の行動を見る' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('ほかの人の「行動」を見ている間、手札の絵違いはその人のキャラの物で出す（自分のキャラの絵にしない）', async () => {
    serve(battleState([
      participant(0, { characterId: 'striker_shion', hand: [card('hand_0', 'universal_basic_attack')] }),
      participant(1, { characterId: 'striker_cain', hand: [card('hand_1', 'universal_basic_attack')] }),
    ]))
    const { container } = renderBattle()
    await ready(container)
    const handArt = () => container.querySelector<HTMLImageElement>('.hand .card__art-content img')?.getAttribute('src')
    expect(handArt()).toContain('universal_basic_attack__striker_cain.png')

    fireEvent.click(screen.getByRole('button', { name: 'alice の行動を見る' }))
    await screen.findByLabelText(/の行動再生$/)

    await waitFor(() => expect(handArt()).toContain('universal_basic_attack__striker_shion.png'))
  })

  it('AUTO を押すと、CPU が使ったカードを 1 枚ずつ再生してから READY になり、操作は手動のまま', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const auto = screen.getByRole('button', { name: 'シオン を AUTO で進める' })
    expect(auto).toHaveTextContent('AUTO')
    expect(auto).toHaveAttribute('aria-pressed', 'false')
    // 画面に出たカードの名前を、出た順に覚える。
    const shown: string[] = []
    let seatShown = false
    const observer = new MutationObserver(() => {
      if (container.querySelector('.replay-playing-card__seat')) seatShown = true
      const text = container.querySelector('[data-remote-action="card"]')?.textContent ?? ''
      for (const name of ['一枚目', '二枚目']) if (text.includes(name) && !shown.includes(name)) shown.push(name)
    })
    observer.observe(container, { childList: true, subtree: true, characterData: true })

    const cpu = (over: Partial<BattleParticipantDto>) => participant(1, { controllerKind: 'Cpu', pendingControllerKind: 'Human', ...over })
    const s0 = battleState([participant(0), cpu({})])
    const s1 = battleState([participant(0), cpu({ energy: 2 })], { actionRevision: 2 })
    const s2 = battleState([participant(0), cpu({ energy: 1, hand: [] })], { actionRevision: 3 })
    const done = battleState([participant(0), participant(1, { energy: 1, hand: [], isReady: true })], { actionRevision: 4 })
    const autoCard = (sequence: number, name: string, before: BattleStateDto, after: BattleStateDto) => replayEntry(sequence, {
      commandId: `cmd:auto:pre-ready:cpu:${sequence}`, participantId: 'player:1', actorInstanceId: 'hero_inst_1',
      card: { ...replayEntry(1).card!, cardInstanceId: `auto_${sequence}`, displayName: name },
      stateBefore: before, stateAfter: after,
    })
    server.handler = () => {
      server.state = done
      return { state: done, steps: [], autoEntries: [autoCard(1, '一枚目', s0, s1), autoCard(2, '二枚目', s1, s2)] }
    }
    fireEvent.click(auto)

    await waitFor(() => expect(shown).toEqual(['一枚目', '二枚目']), { timeout: 6000 })
    observer.disconnect()
    expect(seatShown).toBe(false)
    expect(server.sent[0].url).toBe('auto-play')
    expect(server.sent[0].body).toMatchObject({ participantId: 'player:1' })
    expect(typeof server.sent[0].body.commandId).toBe('string')
    // 終わったら READY。AUTO は自動で外れている（押した状態でなく、CPU の印も無い）。
    const strip = screen.getByRole('group', { name: 'パーティ' })
    // READY は頭上に出る（一覧には出さない）。
    await waitFor(() => expect(container.querySelector('[data-actor-id="hero_inst_1"] .status-readiness.is-ready')).not.toBeNull(), { timeout: 4000 })
    expect(within(strip).queryByText('READY')).toBeNull()
    expect(strip.querySelector('.room-member.is-self.is-cpu')).toBeNull()
    expect(screen.getByRole('button', { name: 'シオン を AUTO で進める' })).toHaveAttribute('aria-pressed', 'false')
  }, 15000)

  it('CPU 扱いの間に始まった戦闘（持ち主が人間でない）でも、自分の行に AUTO が出る', async () => {
    serve(battleState([participant(0), participant(1, { humanOwned: false })]))
    const { container } = renderBattle()
    await ready(container)
    expect(screen.getByRole('button', { name: 'シオン を AUTO で進める' })).toBeInTheDocument()
  })

  it('CPU が動かしている自分のキャラは、AUTO が押した状態で、押すとその場で手動に戻す', async () => {
    const server = serve(battleState([participant(0), participant(1, { controllerKind: 'Cpu', isReady: true })]))
    renderBattle()
    const on = await screen.findByRole('button', { name: 'シオン を手動に戻す' })
    expect(on).toHaveAttribute('aria-pressed', 'true')
    server.handler = () => { server.state = battleState(); return { state: server.state, steps: [] } }

    fireEvent.click(on)

    await waitFor(() => expect(server.sent).toHaveLength(1))
    expect(server.sent[0]).toMatchObject({ url: 'set-controller', body: { controllerKind: 'Human' } })
  })

  it('対象を選んでいる間、READY・AUTO・「行動」は消えも止まりもしない（点滅しない）', async () => {
    const two = { enemies: [actor('enemy-1', 'slime', 'Enemy', 0, 30), actor('enemy-2', 'slime', 'Enemy', 1, 30)] }
    const server = serve(battleState(undefined, two))
    const { container } = renderBattle()
    await ready(container)
    let answer: (value: unknown) => void = () => {}
    server.handler = () => new Promise(resolve => { answer = resolve })

    const enemySlots = container.querySelectorAll<HTMLElement>('.battle__side--enemy .battle__slot[data-occupied="1"]')
    fireEvent.click(enemySlots[1])
    await waitFor(() => expect(server.sent.map(sent => sent.url)).toEqual(['set-target']))

    // 返事を待っている間。
    expect(screen.getByRole('button', { name: 'READY' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'シオン を AUTO で進める' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'alice の行動を見る' })).toBeEnabled()

    await act(async () => { answer(battleState(undefined, { ...two, targetEnemyIndex: 1 })) })
  })

  it('一覧の行を押すと、マップと同じ「様子を見る」窓が開く（HP は戦闘の今の値）', async () => {
    const hurt = battleState()
    hurt.allies[0] = { ...hurt.allies[0], currentHp: 41 }
    serve(hurt)
    const { container } = renderBattle()
    await ready(container)

    fireEvent.click(screen.getByRole('button', { name: 'alice（セラ）の様子を見る' }))

    const dialog = await screen.findByRole('dialog', { name: /alice/ })
    expect(dialog).toHaveTextContent('41/80')
    expect(within(dialog).getByRole('list', { name: 'デッキ (1枚)' }).children).toHaveLength(1)
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /alice/ })).toBeNull())
  })

  it('ほかの人の戦技・奥義は、全面のカットインではなく小さな知らせで出す', async () => {
    const server = serve(battleState())
    server.entries = [replayEntry(1)]
    const { container } = renderBattle()
    await ready(container)
    let fullCutinSeen = false
    const observer = new MutationObserver(() => {
      if (container.querySelector('.character-skill-burst')) fullCutinSeen = true
    })
    observer.observe(container, { childList: true, subtree: true })

    const after = battleState(undefined, { actionRevision: 2 })
    server.entries.push(replayEntry(2, {
      kind: 'useCharacterSkill', card: null,
      ability: {
        definitionId: 'ultimate', displayName: '残光一閃', kind: 'ultimate', description: '',
        energyCost: 0, comboGaugeCost: 0, usesBefore: 0, usesPerTurn: 1,
      },
      effects: [{
        kind: 'UseCharacterSkill', sourceActorInstanceId: 'hero_inst', targetParticipantId: null,
        targetActorInstanceId: null, amount: null, statusId: null, description: 'ultimate',
        actualHpLoss: null, blockedAmount: null, hitIndex: null, hitLanded: null,
      }],
      stateAfter: after,
    }))
    server.state = after
    await battleChanged(2)

    const notice = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('.skill-notice')
      expect(element).not.toBeNull()
      return element!
    }, { timeout: 4000 })
    expect(notice).toHaveAttribute('data-skill-kind', 'ultimate')
    // 使ったキャラの頭上に出す。
    expect(notice).toHaveAttribute('data-anchor-actor', 'hero_inst')
    expect(notice).toHaveTextContent('alice')
    expect(notice).toHaveTextContent('奥義')
    observer.disconnect()
    expect(fullCutinSeen).toBe(false)
  })

  it('ほかの人が使ったカードは、画面の中央ではなく、使ったキャラの頭上に出す', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    let anchor: string | null | undefined
    const observer = new MutationObserver(() => {
      const el = container.querySelector('[data-remote-action="card"]')
      if (el) anchor = el.getAttribute('data-overhead-actor')
    })
    observer.observe(container, { childList: true, subtree: true })

    const after = battleState(undefined, { actionRevision: 2 })
    server.entries = [replayEntry(1, { stateAfter: after })]
    server.state = after
    await battleChanged(1)

    await waitFor(() => expect(anchor).toBe('hero_inst'), { timeout: 4000 })
    observer.disconnect()
  })

  it('ほかの人の位相（静・動）は、その人がカードを使った所で自分の画面にも出る（オーラと、静の止まった姿）', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const slot = () => container.querySelector<HTMLElement>('[data-actor-id="hero_inst"]')!
    expect(slot()).not.toHaveClass('has-phase')

    // alice が「静」になるカードを使った。
    const withPhase = (phase: 'calm' | 'motion', revision: number) => {
      const next = battleState(undefined, { actionRevision: revision })
      next.allies = next.allies.map(ally => ally.instanceId === 'hero_inst' ? { ...ally, phase } : ally)
      return next
    }
    const calm = withPhase('calm', 2)
    server.entries = [replayEntry(1, { stateAfter: calm })]
    server.state = calm
    await battleChanged(1)

    await waitFor(() => expect(slot()).toHaveClass('has-phase--calm'), { timeout: 4000 })
    expect(slot()).toHaveClass('is-still')
    // 自分のキャラには付かない。
    expect(container.querySelector('[data-actor-id="hero_inst_1"]')).not.toHaveClass('has-phase')

    // 続けて「動」へ。
    const motion = withPhase('motion', 3)
    server.entries.push(replayEntry(2, { revisionBefore: 2, revisionAfter: 3, stateBefore: calm, stateAfter: motion }))
    server.state = motion
    await battleChanged(2)

    await waitFor(() => expect(slot()).toHaveClass('has-phase--motion'), { timeout: 4000 })
    expect(slot()).not.toHaveClass('is-still')
  })

  it('位相でブロックが変わっている間は、ブロックの数字を位相の色で出す（位相が無い・変わっていない時は普通の色）', async () => {
    const state = battleState()
    state.allies = state.allies.map(ally => ally.instanceId === 'hero_inst'
      // alice: 静でブロック 12 → 18。
      ? { ...ally, phase: 'calm' as const, blockDisplay: 18, blockBase: 12 }
      // bob: 位相なしでブロック 5。
      : { ...ally, blockDisplay: 5, blockBase: 5 })
    // 敵: 動だが、攻撃を受けた後の残り（確定したブロック）なので倍率は掛かっていない。
    state.enemies = state.enemies.map(enemy => ({ ...enemy, phase: 'motion' as const, blockDisplay: 4, blockBase: 4, blockFixed: 4 }))
    serve(state)
    const { container } = renderBattle()
    await ready(container)

    const block = (actorId: string) => container.querySelector<HTMLElement>(`[data-actor-id="${actorId}"] .status-block`)!
    expect(block('hero_inst')).toHaveAttribute('data-phase', 'calm')
    expect(block('hero_inst').querySelector('.status-block__num')).toHaveTextContent('18')
    expect(block('hero_inst_1')).not.toHaveAttribute('data-phase')
    expect(block('enemy-1')).not.toHaveAttribute('data-phase')
  })

  it('READY にしている間は、戦技・奥義を押せない（READY でなければ押せる）', async () => {
    const charged = { comboGauge: 10 }
    const server = serve(battleState([participant(0), participant(1, charged)]))
    const { container } = renderBattle()
    await ready(container)
    const tactical = () => screen.getAllByRole('button', { name: /^戦技/ })[0]
    const ultimate = () => screen.getAllByRole('button', { name: /^奥義/ })[0]
    await waitFor(() => expect(tactical()).toBeEnabled())
    expect(ultimate()).toBeEnabled()

    server.state = battleState([participant(0), participant(1, { ...charged, isReady: true })])
    await battleChanged(0)

    await waitFor(() => expect(tactical()).toBeDisabled())
    expect(ultimate()).toBeDisabled()
  })

  /**
   * alice がカードを count 枚続けて使った（1 枚の再生に 0.9 秒ほど掛かるので、3 枚なら流し終わるまで 2.7 秒ほど）。
   * 1 枚ごとに敵の HP が 5 減る（30 → 25 → 20 → 15）。知らせを届けて、1 枚目が画面に出た所で戻る。
   */
  async function whileAliceCardsPlay(server: Server, container: HTMLElement, count = 3) {
    const at = (revision: number) => battleState(undefined, {
      actionRevision: revision,
      enemies: [actor('enemy-1', 'slime', 'Enemy', 0, 30 - 5 * (revision - 1))],
    })
    server.entries = Array.from({ length: count }, (_, i) => replayEntry(i + 1, {
      revisionBefore: i + 1, revisionAfter: i + 2, stateBefore: at(i + 1), stateAfter: at(i + 2),
    }))
    server.state = at(count + 1)
    const remoteCardSeen = watchRemoteCard(container)
    await battleChanged(count)
    await waitFor(() => expect(remoteCardSeen()).toBe(true), { timeout: 4000 })
  }
  const sentUrls = (server: Server) => server.sent.map(sent => sent.url)
  /** 流し終わるのを待っていたら間に合わない早さ。 */
  const PROMPT_MS = 600

  it('ほかの人の行動を流している間でも READY を押せて、流し終わるのを待たずに送る', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    await whileAliceCardsPlay(server, container)

    const button = screen.getByRole('button', { name: 'READY' })
    expect(button).toBeEnabled()
    fireEvent.click(button)

    await waitFor(() => expect(sentUrls(server)).toContain('set-ready'), { timeout: PROMPT_MS })
    // 流していたカードは片付いている（打ち切った分を、後から流し直さない）。
    expect(container.querySelector('[data-remote-action="card"]')).toBeNull()
    const replayed = watchRemoteCard(container)
    await new Promise(resolve => setTimeout(resolve, 400))
    expect(replayed()).toBe(false)
  })

  it('ほかの人の行動を流している間でも手札のカードを使えて、流し終わるのを待たずに送る', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    await whileAliceCardsPlay(server, container)

    const handCard = container.querySelector<HTMLElement>('.hand .card[role="button"]')
    expect(handCard).not.toBeNull()
    fireEvent.click(handCard!)

    await waitFor(() => expect(sentUrls(server)).toContain('play-card'), { timeout: PROMPT_MS })
    expect(server.sent.find(sent => sent.url === 'play-card')!.body)
      .toMatchObject({ cardInstanceId: 'hand_1', participantId: 'player:1' })
  })

  it('打ち切った時は、取ってある記録の最後の状態へ進めてから操作を送る（古い画面のまま送らない）', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    await whileAliceCardsPlay(server, container)
    // 流している途中は、敵の HP がまだ減り切っていない姿。
    const enemyHp = () => container.querySelector('[data-actor-id="enemy-1"] .status-hp__num')?.textContent
    expect(enemyHp()).toBe('30/80')
    let hpWhenSent: string | null | undefined = null
    server.handler = () => {
      hpWhenSent = enemyHp()
      return { state: server.state, steps: [] }
    }

    fireEvent.click(screen.getByRole('button', { name: 'READY' }))

    await waitFor(() => expect(sentUrls(server)).toContain('set-ready'), { timeout: PROMPT_MS })
    // 3 枚使った後の姿まで進んでいる。
    expect(hpWhenSent).toBe('15/80')
  })

  it('ほかの人の行動を流している間でも、自分の AUTO は押せる（流し終わるのを待たずに実行する）', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    await whileAliceCardsPlay(server, container)

    // 流している最中に押す。
    const auto = screen.getByRole('button', { name: /AUTO で進める/ })
    expect(auto).toBeEnabled()
    fireEvent.click(auto)

    await waitFor(() => expect(sentUrls(server)).toContain('auto-play'), { timeout: PROMPT_MS })
  })

  it('打ち切っている間に決着していたら、押された操作は送らない', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    // alice のカードで敵を倒し切った。
    const won = battleState(undefined, { actionRevision: 2, outcome: 'Victory', enemies: [] })
    server.entries = [replayEntry(1, { stateAfter: won })]
    server.state = won
    const remoteCardSeen = watchRemoteCard(container)
    await battleChanged(1)
    await waitFor(() => expect(remoteCardSeen()).toBe(true), { timeout: 4000 })

    fireEvent.click(screen.getByRole('button', { name: 'READY' }))

    await new Promise(resolve => setTimeout(resolve, PROMPT_MS))
    expect(sentUrls(server)).not.toContain('set-ready')
  })

  it('ほかの人の行動を流しているだけの間は、「待機中」を出さない（操作できるので）', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    await whileAliceCardsPlay(server, container)

    expect(container.querySelector('.battle-wait')).toBeNull()
  })

  it('ターンの解決を流している間は操作できず、「待機中」を出す。流し終わったら消える', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const next = battleState(undefined, { actionRevision: 3, turn: 2 })
    server.entries = [
      replayEntry(1),
      replayEntry(2, {
        commandId: 'cmd-alice-1:resolution', kind: 'resolution', viewKind: 'resolution', isResolution: true,
        participantId: null, actorInstanceId: null, card: null, revisionBefore: 2, revisionAfter: 3,
        stateBefore: battleState(undefined, { actionRevision: 2 }), stateAfter: next,
      }),
    ]
    server.state = next
    await battleChanged(2)

    const wait = await waitFor(() => {
      const el = container.querySelector('.battle-wait')
      expect(el).not.toBeNull()
      return el!
    }, { timeout: 2000 })
    expect(wait).toHaveAttribute('role', 'status')
    expect(wait).toHaveTextContent('WAITING')
    expect(wait).toHaveTextContent('Resolving turn')
    expect(screen.getByRole('button', { name: 'READY' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'READY' }))
    expect(sentUrls(server)).not.toContain('set-ready')

    await waitFor(() => expect(container.querySelector('.battle-wait')).toBeNull(), { timeout: 6000 })
    expect(screen.getByRole('button', { name: 'READY' })).toBeEnabled()
  }, 10000)

  it('READY にして、ほかの人を待っている間は、そのことを出す（解除すれば操作に戻れる）', async () => {
    serve(battleState([participant(0), participant(1, { isReady: true })]))
    const { container } = renderBattle()
    await ready(container)

    const wait = await waitFor(() => {
      const el = container.querySelector('.battle-wait')
      expect(el).not.toBeNull()
      return el!
    })
    expect(wait).toHaveTextContent('For other players')
    // 待っている間も「解除」は押せる。
    expect(screen.getByRole('button', { name: 'READY 解除' })).toBeEnabled()
  })

  it('操作できる間は、「待機中」を出さない', async () => {
    serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    expect(container.querySelector('.battle-wait')).toBeNull()
  })

  it('キャラ別装飾では足元に名札を出さず影を残す', async () => {
    serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    expect(container.querySelector('.status-name')).toBeNull()
    expect(container.querySelector('.battle__side--player .sprite-shadow')).not.toBeNull()
    expect(container.querySelector('.pile--draw img')).toHaveAttribute('src', '/assets/ui/battle/common/pile_draw.png')
  })

  it('従来版では各席の名前を味方の足元に出す', async () => {
    serve(battleState())
    const { container } = renderBattle('player:1', 'classic')
    await ready(container)
    const names = Array.from(container.querySelectorAll('.battle__side--player .battle__slot'))
      .map(slot => slot.textContent ?? '')
    expect(names.some(text => text.includes('alice'))).toBe(true)
    expect(names.some(text => text.includes('bob'))).toBe(true)
  })

  it('命令は participantId を自分の席で送る', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)

    fireEvent.click(screen.getByRole('button', { name: 'READY' }))

    await waitFor(() => expect(server.sent).toHaveLength(1))
    expect(server.sent[0].url).toBe('set-ready')
    expect(server.sent[0].body).toMatchObject({ participantId: 'player:1', isReady: true, actorInstanceId: 'hero_inst_1' })
    // ほかの人の操作で版が進むので、「この版の続き」という指定は付けない。
    expect(server.sent[0].body).not.toHaveProperty('expectedRevision')
  })

  it('「全員 READY」を出さない。AUTO は自分のキャラにだけ出る', async () => {
    serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    expect(screen.queryByRole('button', { name: 'READY ALL' })).toBeNull()
    const toggles = screen.getAllByRole('button', { name: /AUTO で進める/ })
    expect(toggles).toHaveLength(1)
    expect(toggles[0]).toHaveAccessibleName('シオン を AUTO で進める')
  })

  it('BattleChanged が来たら、ほかの人の行動の記録を取って流し、状態を合わせる', async () => {
    const server = serve(battleState())
    server.entries = [replayEntry(1), replayEntry(2), replayEntry(3)]
    const { container } = renderBattle()
    await ready(container)
    const remoteCardSeen = watchRemoteCard(container)

    // alice がカードを使って READY にした。
    const after = battleState([participant(0, { isReady: true, hand: [] }), participant(1)], { actionRevision: 3 })
    server.entries.push(replayEntry(4, { revisionBefore: 1, revisionAfter: 3, stateAfter: after }))
    server.state = after
    await battleChanged(4)

    // 見た最後の番号（3）より後だけを取りに行く。
    await waitFor(() => expect(replayGets(server).some(url => url.includes('afterSequence=3'))).toBe(true))
    await waitFor(() => expect(remoteCardSeen()).toBe(true), { timeout: 4000 })
    const strip = screen.getByRole('group', { name: 'パーティ' })
    await waitFor(() => expect(container.querySelector('[data-actor-id="hero_inst"] .status-readiness.is-ready')).not.toBeNull(), { timeout: 4000 })
    expect(within(strip).queryByText('READY')).toBeNull()
    // 自分の手札はそのまま。
    expect(handNames(container).join()).toContain('ゲストの札')

    // 見た番号以下の知らせでは、取りに行かない。
    const before = replayGets(server).length
    await battleChanged(4)
    await new Promise(resolve => setTimeout(resolve, 60))
    expect(replayGets(server)).toHaveLength(before)
  })

  /** カードの生成（AddCard）の演出が一度でも出たかを見張る。 */
  function watchCardSpawn(container: HTMLElement): () => boolean {
    let seen = false
    const check = () => { if (container.querySelector('[data-card-spawn]')) seen = true }
    const observer = new MutationObserver(check)
    observer.observe(container, { childList: true, subtree: true })
    return () => { check(); return seen }
  }
  const addCardEffect = (sourceActorInstanceId: string) => ({
    kind: 'AddCard', sourceActorInstanceId, targetParticipantId: null, targetActorInstanceId: null,
    amount: 1, statusId: null, description: 'curse_card:discard',
  })

  it('ほかの人が自分の山にカードを加えても、自分の画面ではカードが増える演出を出さない', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const remoteCardSeen = watchRemoteCard(container)
    const spawnSeen = watchCardSpawn(container)

    // alice が、自分の捨札にカースを加えるカードを使った。
    const after = battleState(
      [participant(0, { hand: [], discardPile: [card('curse_new', 'curse_card')] }), participant(1)],
      { actionRevision: 2 },
    )
    server.entries = [replayEntry(1, { effects: [addCardEffect('hero_inst')], stateAfter: after })]
    server.state = after
    await battleChanged(1)

    await waitFor(() => expect(remoteCardSeen()).toBe(true), { timeout: 4000 })
    await waitFor(() => expect(container.querySelector('[data-remote-action="card"]')).toBeNull(), { timeout: 4000 })
    expect(spawnSeen()).toBe(false)
  })

  it('自分の山に加えられたカード（敵が押し付けた分など）は、増える演出を出す', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const spawnSeen = watchCardSpawn(container)

    // 敵の行動で、bob（自分）の捨札にカースが入った。
    const after = battleState(
      [participant(0), participant(1, { discardPile: [card('curse_new', 'curse_card')] })],
      { actionRevision: 2 },
    )
    server.entries = [replayEntry(1, {
      kind: 'resolution', participantId: null, actorInstanceId: 'enemy-1', card: null, isResolution: true,
      effects: [addCardEffect('enemy-1')], stateAfter: after,
    })]
    server.state = after
    await battleChanged(1)

    await waitFor(() => expect(spawnSeen()).toBe(true), { timeout: 4000 })
  })

  it('状態を合わせている間にほかの人が動いていたら、その行動を流してから状態を合わせる（再生を飛ばさない）', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const remoteCardSeen = watchRemoteCard(container)

    // 古い番号の知らせ（自分の操作の分など）で状態を取りに行った時には、もう alice のカードが入っている。
    const after = battleState([participant(0, { hand: [] }), participant(1)], { actionRevision: 3 })
    server.entries = [replayEntry(1, { revisionBefore: 1, revisionAfter: 3, stateAfter: after })]
    server.state = after
    await battleChanged(0)

    await waitFor(() => expect(remoteCardSeen()).toBe(true), { timeout: 4000 })
    // 後から届く本来の知らせでは、同じ物を取り直さない。
    await waitFor(() => expect(screen.getByRole('button', { name: 'READY' })).toBeEnabled(), { timeout: 4000 })
    const before = replayGets(server).length
    await battleChanged(1)
    await new Promise(resolve => setTimeout(resolve, 60))
    expect(replayGets(server)).toHaveLength(before)
  })

  it('行動の記録が増えない変化（操作の切り替えなど）の知らせでも、状態を合わせる', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const strip = screen.getByRole('group', { name: 'パーティ' })
    expect(within(strip).queryByText('NEXT · CPU')).toBeNull()

    // alice が「CPU に任せる」を押した（行動の記録は増えない）。
    server.state = battleState([participant(0, { pendingControllerKind: 'Cpu' }), participant(1)])
    const replaysBefore = replayGets(server).length
    await battleChanged(0)

    await waitFor(() => expect(within(strip).getByText('NEXT · CPU')).toBeInTheDocument())
    expect(replayGets(server)).toHaveLength(replaysBefore)
  })

  it('流す行動が無い知らせ（対象の指定など）で状態を合わせる間、READY・AUTO・「行動」を止めない（点滅しない）', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const changes: string[] = []
    const observer = new MutationObserver(records => records.forEach(record => {
      if (record.type === 'attributes') changes.push((record.target as HTMLElement).textContent ?? '')
    }))
    observer.observe(container, { subtree: true, attributes: true, attributeFilter: ['disabled'] })

    // 自分が対象を替えた後に届く知らせ（行動の記録は増えない）。
    server.state = battleState(undefined, { targetAllyIndex: 1 })
    const getsBefore = battleGets(server).length
    await battleChanged(0)
    await waitFor(() => expect(battleGets(server).length).toBeGreaterThan(getsBefore))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })

    observer.disconnect()
    expect(changes).toEqual([])
  })

  it('自分の操作で届いた BattleChanged では、同じ演出を二度流さない', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)
    const remoteCardSeen = watchRemoteCard(container)

    fireEvent.click(screen.getByRole('button', { name: 'READY' }))
    await waitFor(() => expect(server.sent).toHaveLength(1))
    // 自分の命令の記録が、知らせで戻ってくる。
    server.entries = [replayEntry(1, { commandId: String(server.sent[0].body.commandId), participantId: 'player:1' })]
    const getsBefore = battleGets(server).length
    await battleChanged(1)

    await waitFor(() => expect(battleGets(server).length).toBeGreaterThan(getsBefore))
    await new Promise(resolve => setTimeout(resolve, 80))
    expect(remoteCardSeen()).toBe(false)
  })

  it('ほかの人のカードが自分のキャラに効いたら、誰の何を受けたかをすぐ出す', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)

    server.entries = [replayEntry(1, { targetActorInstanceIds: ['hero_inst_1'] })]
    await battleChanged(1)

    const notice = await screen.findByText('alice の「ホストの札」を受けた')
    // 使われたカードの絵も一緒に出る。
    expect(notice.closest('.room-received__item')?.querySelector('.room-received__art .card')).not.toBeNull()
  })

  it('受けたカードの絵は、使った人のキャラの絵違いで出す（自分のキャラの絵にしない）', async () => {
    const state = battleState([
      participant(0, { characterId: 'striker_shion' }),
      participant(1, { characterId: 'default' }),
    ])
    const server = serve(state)
    const { container } = renderBattle()
    await ready(container)

    const used = replayEntry(1, { targetActorInstanceIds: ['hero_inst_1'], stateBefore: state, stateAfter: state })
    used.card = { ...used.card!, definitionId: 'universal_basic_attack', displayName: '攻撃の基本' }
    server.entries = [used]
    await battleChanged(1)

    const notice = await screen.findByText('alice の「攻撃の基本」を受けた')
    const art = notice.closest('.room-received__item')?.querySelector<HTMLImageElement>('.card__art-content img')
    expect(art?.getAttribute('src')).toContain('universal_basic_attack__striker_shion.png')
  })

  it('ほかの人のポーションを受けた時も出す', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)

    server.entries = [replayEntry(1, {
      kind: 'usePotion', card: null, targetActorInstanceIds: ['hero_inst_1'],
      ability: {
        definitionId: 'heal_potion', displayName: '回復ポーション', kind: 'potion', description: '',
        energyCost: 0, comboGaugeCost: 0, usesBefore: 0, usesPerTurn: 0,
      },
    })]
    await battleChanged(1)

    const notice = await screen.findByText('alice の「回復ポーション」を受けた')
    const icon = notice.closest('.room-received__item')?.querySelector<HTMLImageElement>('.room-received__art img')
    expect(icon?.getAttribute('src')).toContain('heal_potion')
  })

  it('自分に効いていない、ほかの人の行動では知らせを出さない', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)

    server.entries = [replayEntry(1, { targetActorInstanceIds: ['enemy-1'] })]
    const getsBefore = battleGets(server).length
    await battleChanged(1)

    await waitFor(() => expect(battleGets(server).length).toBeGreaterThan(getsBefore), { timeout: 4000 })
    expect(screen.queryByText(/を受けた/)).toBeNull()
  })

  it('自分の演出の途中に届いても、受けた知らせは待たせない', async () => {
    const server = serve(battleState())
    const { container } = renderBattle()
    await ready(container)

    // 自分の READY の返事を待たせておく（操作の途中）。
    let release: (value: unknown) => void = () => {}
    server.handler = () => new Promise(resolve => { release = resolve })
    fireEvent.click(screen.getByRole('button', { name: 'READY' }))
    await waitFor(() => expect(server.sent).toHaveLength(1))

    server.entries = [replayEntry(1, { targetActorInstanceIds: ['hero_inst_1'] })]
    await battleChanged(1)

    expect(await screen.findByText('alice の「ホストの札」を受けた')).toBeInTheDocument()
    // 返事はまだ来ていない（= 待たずに出た）。
    expect(battleGets(server)).toHaveLength(1)
    await act(async () => { release({ state: server.state, steps: [] }) })
  })

  it('自分のキャラがダウンしても、ほかのキャラの操作に替わらない', async () => {
    const down = battleState()
    down.allies[1] = { ...down.allies[1], currentHp: 0 }
    serve(down)
    const { container } = renderBattle()
    await screen.findByRole('group', { name: 'パーティ' })
    await screen.findByText('DOWN', { selector: '.battle-room-lock' })
    await new Promise(resolve => setTimeout(resolve, 60))
    expect(handNames(container).join()).not.toContain('ホストの札')
    expect(screen.getByRole('button', { name: 'READY' })).toBeDisabled()
  })

  it('自分のキャラを CPU が動かしている間は、その表示を出す', async () => {
    serve(battleState([participant(0), participant(1, { controllerKind: 'Cpu' })]))
    renderBattle()
    await screen.findByRole('group', { name: 'パーティ' })
    expect(await screen.findByText('CPU CONTROL')).toBeInTheDocument()
  })

  it('全員 CPU の時の「進める」は、ホストにだけ出る', async () => {
    const allCpu = () => battleState([participant(0, { controllerKind: 'Cpu' }), participant(1, { controllerKind: 'Cpu' })])
    serve(allCpu())
    const guest = renderBattle('player:1')
    await screen.findByRole('group', { name: 'パーティ' })
    await screen.findByText('CPU CONTROL')
    expect(screen.queryByRole('button', { name: 'NEXT' })).toBeNull()
    guest.unmount()

    serve(allCpu())
    renderBattle('player:0')
    await screen.findByRole('group', { name: 'パーティ' })
    expect(await screen.findByRole('button', { name: 'NEXT' })).toBeInTheDocument()
  })

  it('ルームでないパーティの戦闘は、今までどおり帯で切り替えられる', async () => {
    const server = serve(battleState())
    const { container } = renderBattle(null)
    const strip = await screen.findByRole('group', { name: 'パーティ' })
    await waitFor(() => expect(handNames(container).join()).toContain('ホストの札'))

    fireEvent.click(within(strip).getByRole('button', { name: 'シオン を操作する' }))

    await waitFor(() => expect(handNames(container).join()).toContain('ゲストの札'))
    expect(screen.getByRole('button', { name: 'READY ALL' })).toBeInTheDocument()
    // 行動の記録は取りに行かない。
    expect(replayGets(server)).toHaveLength(0)
  })
})
