import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardCatalog } from '../api/catalog'
import type {
  BattleCardInstanceDto,
  BattleParticipantDto,
  BattleStateDto,
  CombatActorDto,
  RunSnapshotDto,
} from '../api/types'
import { TooltipHost } from '../components/Tooltip'
import { BattleScreen } from './BattleScreen'

// パーティの戦闘: 操作するキャラの切り替え、キャラごとの READY、CPU に任せる、全員 CPU の時の「進める」。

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

function snapshot(): RunSnapshotDto {
  return {
    run: {
      schemaVersion: 10, currentAct: 1, currentNodeId: 1, visitedNodeIds: [0, 1], unknownResolutions: {},
      characterId: 'sera', currentHp: 80, maxHp: 80, gold: 1000, deck: [], backpack: { width: 3, height: 3, items: [] },
      activeBattle: null, activeReward: null, activeMerchant: null, activeEvent: null,
      activeRestPending: false, activeRestCompleted: false, relics: [], playSeconds: 0,
      progress: 'InProgress', savedAtUtc: '2026-12-06T00:00:00Z', activeActStartRelicChoice: null,
    },
    map: { startNodeId: 0, bossNodeId: 2, nodes: [] },
  } as unknown as RunSnapshotDto
}

function renderBattle() {
  return render(
    <TooltipHost>
      <BattleScreen accountId="alice" snapshot={snapshot()} onBattleResolved={() => {}} />
    </TooltipHost>,
  )
}

type Sent = { url: string; body: Record<string, unknown> }

/** GET /battle は initial、ほかの POST は handler が返す状態を返す。送った内容を記録する。 */
function serve(initial: BattleStateDto, handler: (sent: Sent) => BattleStateDto | { state: BattleStateDto; steps: [] }) {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/runs/current/battle') && init?.method === 'GET') {
      return new Response(JSON.stringify(initial), { status: 200 })
    }
    const entry = { url: url.replace(/^.*\/runs\/current\/battle\//, ''), body: JSON.parse(String(init?.body ?? '{}')) }
    sent.push(entry)
    return new Response(JSON.stringify(handler(entry)), { status: 200 })
  }))
  return sent
}

function handNames(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.hand > .card')).map(el => el.textContent ?? '')
}

describe('BattleScreen: パーティの戦闘', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn()) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('1 人の戦闘には、パーティの帯を出さない', async () => {
    serve(battleState([participant(0)]), () => battleState([participant(0)]))
    renderBattle()
    await screen.findByRole('button', { name: 'READY' })
    expect(screen.queryByRole('group', { name: 'パーティ' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'READY ALL' })).toBeNull()
  })

  it('帯のキャラを押すと、そのキャラの手札に替わり、命令はそのキャラの名前で送る', async () => {
    const initial = battleState()
    const sent = serve(initial, () => ({
      state: battleState([participant(0), participant(1, { isReady: true })]), steps: [],
    }))
    const { container } = renderBattle()
    const strip = await screen.findByRole('group', { name: 'パーティ' })
    await waitFor(() => expect(handNames(container).join()).toContain('ホストの札'))
    expect(within(strip).getByRole('button', { name: 'セラ を操作する' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(within(strip).getByRole('button', { name: 'シオン を操作する' }))

    await waitFor(() => expect(handNames(container).join()).toContain('ゲストの札'))
    expect(handNames(container).join()).not.toContain('ホストの札')
    expect(screen.getByRole('button', { name: 'シオン を操作する' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'READY' }))

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].url).toBe('set-ready')
    expect(sent[0].body).toMatchObject({ participantId: 'player:1', isReady: true, actorInstanceId: 'hero_inst_1' })
  })

  it('「攻撃の基本」の絵は、操作中のキャラの絵違いで出す（1 人目の絵のままにしない）', async () => {
    const basic = (slot: number) => [card(`basic_${slot}`, 'universal_basic_attack')]
    const state = battleState([
      participant(0, { characterId: 'default', hand: basic(0) }),
      participant(1, { characterId: 'striker_shion', hand: basic(1) }),
    ])
    serve(state, () => state)
    const { container } = renderBattle()
    const strip = await screen.findByRole('group', { name: 'パーティ' })
    const handArt = () => container.querySelector('.hand > .card .card__art-content img')?.getAttribute('src')
    await waitFor(() => expect(handArt()).toContain('universal_basic_attack__default.png'))

    fireEvent.click(within(strip).getByRole('button', { name: /を操作する/, pressed: false }))

    await waitFor(() => expect(handArt()).toContain('universal_basic_attack__striker_shion.png'))
  })

  it('READY にすると、まだ READY でない次のキャラへ自動で替わる', async () => {
    serve(battleState(), () => ({
      state: battleState([participant(0, { isReady: true }), participant(1)]), steps: [],
    }))
    const { container } = renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'READY' }))

    await waitFor(() => expect(handNames(container).join()).toContain('ゲストの札'))
    expect(screen.getByRole('button', { name: 'シオン を操作する' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(screen.getByRole('group', { name: 'パーティ' })).getByText('READY')).toBeInTheDocument()
  })

  it('「全員 READY」は、READY でないキャラ全員を READY にする（操作中のキャラが最後）', async () => {
    let ready = new Set<string>()
    const sent = serve(battleState(), ({ body }) => {
      ready = new Set([...ready, String(body.participantId)])
      return {
        state: battleState([
          participant(0, { isReady: ready.has('player:0') }),
          participant(1, { isReady: ready.has('player:1') }),
        ], { actionRevision: 1 + ready.size }),
        steps: [],
      }
    })
    renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'READY ALL' }))

    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent.map(s => s.body.participantId)).toEqual(['player:1', 'player:0'])
    expect(sent.every(s => s.url === 'set-ready' && s.body.isReady === true)).toBe(true)
    // 2 つ目は、1 つ目の応答の行動番号で送る。
    expect(sent[1].body.expectedRevision).toBe(2)
  })

  it('AUTO は、このターンの残りを CPU に進めさせるだけ。操作は手動のまま（押した状態にならない）', async () => {
    // サーバーは READY と同じ形で返す。CPU は残りの手札を使って READY まで済ませ、操作は手動に戻っている。
    const sent = serve(battleState(), () => ({
      state: battleState([participant(0), participant(1, { isReady: true, hand: [] })]),
      steps: [],
    }))
    renderBattle()
    const auto = await screen.findByRole('button', { name: 'シオン を AUTO で進める' })
    expect(auto).toHaveTextContent('AUTO')
    expect(auto).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(auto)

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].url).toBe('auto-play')
    expect(sent[0].body.participantId).toBe('player:1')
    // 自分の命令として記録に残る（ルームで、同じ演出を二度流さないため）。
    expect(typeof sent[0].body.commandId).toBe('string')
    // AUTO は自動で外れる: 押した状態にならず、CPU の印も付かない。
    const strip = screen.getByRole('group', { name: 'パーティ' })
    await waitFor(() => expect(within(strip).getAllByText('READY').length).toBeGreaterThan(0))
    expect(screen.getByRole('button', { name: 'シオン を AUTO で進める' })).toHaveAttribute('aria-pressed', 'false')
    expect(strip.querySelectorAll('.battle-party__member.is-cpu')).toHaveLength(0)
  })

  it('CPU が動かしているキャラ（席を外していた人など）は、AUTO が押した状態で、押すとその場で手動に戻す', async () => {
    const sent = serve(
      battleState([participant(0), participant(1, { controllerKind: 'Cpu', isReady: true })]),
      () => ({ state: battleState(), steps: [] }))
    renderBattle()
    const on = await screen.findByRole('button', { name: 'シオン を手動に戻す' })
    expect(on).toHaveTextContent('AUTO')
    expect(on).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(on)

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].url).toBe('set-controller')
    expect(sent[0].body).toMatchObject({ participantId: 'player:1', controllerKind: 'Human' })
    expect(await screen.findByRole('button', { name: 'シオン を AUTO で進める' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('CPU のキャラとダウンしたキャラは操作に選べない。操作できるキャラから始まる', async () => {
    const initial = battleState([participant(0), participant(1), participant(2, { controllerKind: 'Cpu', isReady: true })])
    initial.allies[0].currentHp = 0
    serve(initial, () => initial)
    const { container } = renderBattle()
    const strip = await screen.findByRole('group', { name: 'パーティ' })

    await waitFor(() => expect(handNames(container).join()).toContain('ゲストの札'))
    const chips = within(strip).getAllByRole('button', { name: /を操作する$/ })
    expect(chips.map(chip => (chip as HTMLButtonElement).disabled)).toEqual([true, false, true])
    expect(within(strip).getByText('DOWN')).toBeInTheDocument()
    expect(within(strip).getByText('CPU')).toBeInTheDocument()
    expect(chips[1]).toHaveAttribute('aria-pressed', 'true')
  })

  it('全員 CPU の時は READY の代わりに「進める」で進める', async () => {
    const cpu = { controllerKind: 'Cpu' as const, isReady: true }
    const sent = serve(battleState([participant(0, cpu), participant(1, cpu)]), () => ({
      state: battleState([participant(0, cpu), participant(1, cpu)], { turn: 2 }), steps: [],
    }))
    renderBattle()
    fireEvent.click(await screen.findByRole('button', { name: 'NEXT' }))

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].url).toBe('advance')
    expect(screen.queryByRole('button', { name: 'READY' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'READY ALL' })).toBeNull()
  })
})
