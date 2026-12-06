import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountProvider } from '../context/AccountContext'
import { setActiveRunMember } from '../api/client'
import type { EventInstanceDto, RewardStateDto, RunPartyMemberStateDto, RunSnapshotDto } from '../api/types'
import { MapScreen } from './MapScreen'

vi.mock('./BattleScreen', () => ({
  BattleScreen: () => <div data-testid="battle-screen-stub" />,
}))

function reward(gold: number): RewardStateDto {
  return {
    gold, goldClaimed: false, potionId: null, potionClaimed: false,
    cardChoices: [], cardStatus: 'Claimed', relicId: null, relicClaimed: false,
    isBossReward: false, rerollUsed: false, rerollAvailable: false,
  }
}

function event(over: Partial<EventInstanceDto> = {}): EventInstanceDto {
  return {
    eventId: 'bandit_ambush', name: '盗賊の待ち伏せ', startMessage: '茂みから男が現れた。',
    choices: [
      { label: '戦う', conditionSummary: null, conditionMet: true, resultMessage: '剣を抜いた。' },
      { label: 'ゴールドを渡す', conditionSummary: null, conditionMet: true, resultMessage: '去っていった。' },
    ],
    chosenIndex: null,
    ...over,
  }
}

function member(slot: number, over: Partial<RunPartyMemberStateDto> = {}): RunPartyMemberStateDto {
  return {
    memberId: `player:${slot}`, slotIndex: slot,
    characterId: ['default', 'striker_shion', 'striker_cain'][slot],
    controlMode: 'Human', currentHp: 60 + slot, maxHp: 80, gold: 100 + slot,
    deck: [], potions: ['', '', ''], potionSlotCount: 3, relics: [],
    activeReward: null, activeMerchant: null, activeEvent: null,
    activeRestPending: false, activeRestCompleted: false, activeActStartRelicChoice: null,
    restHealPreview: null, discardUsesSoFar: 0,
    ...over,
  }
}

function snapshot(members: RunPartyMemberStateDto[]): RunSnapshotDto {
  const host = members[0]
  return {
    run: {
      schemaVersion: 10, currentAct: 1, currentNodeId: 0, visitedNodeIds: [0], unknownResolutions: {},
      characterId: host.characterId, currentHp: host.currentHp, maxHp: host.maxHp, gold: host.gold,
      deck: host.deck, relics: host.relics, potions: host.potions, potionSlotCount: 3,
      activeBattle: null, activeReward: host.activeReward, activeMerchant: host.activeMerchant,
      activeEvent: host.activeEvent, activeRestPending: host.activeRestPending,
      activeRestCompleted: host.activeRestCompleted, playSeconds: 0, savedAtUtc: '2026-12-06T00:00:00Z',
      progress: 'InProgress', activeActStartRelicChoice: host.activeActStartRelicChoice,
      hostMemberId: 'player:0', partyMembers: members.length > 1 ? members : [members[0]],
    },
    map: {
      startNodeId: 0, bossNodeId: 2,
      nodes: [
        { id: 0, row: 0, column: 0, kind: 'Start', outgoingNodeIds: [1] },
        { id: 1, row: 1, column: 0, kind: 'Enemy', outgoingNodeIds: [2] },
        { id: 2, row: 2, column: 0, kind: 'Boss', outgoingNodeIds: [] },
      ],
    },
  } as unknown as RunSnapshotDto
}

function renderMap(snap: RunSnapshotDto) {
  return render(
    <AccountProvider>
      <MapScreen snapshot={snap} onExitToMenu={() => {}} onAbandon={() => {}} />
    </AccountProvider>,
  )
}

const goldShown = (amount: number) =>
  screen.queryAllByText((_, el) => new RegExp(`^\\s*${amount}\\s*ゴールド`).test(el?.textContent ?? '')).length > 0

describe('MapScreen: 複数キャラのラン', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  const urls = () => fetchMock.mock.calls.map(args => String(args[0]))

  beforeEach(() => {
    localStorage.setItem('rcg.accountId', 'alice')
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    setActiveRunMember(null)
    vi.unstubAllGlobals()
  })

  it('1 人のランでは、切り替えバーを出さない', () => {
    renderMap(snapshot([member(0)]))
    expect(screen.queryByRole('group', { name: 'パーティ' })).toBeNull()
  })

  it('切り替えバーを出し、押すとその人の報酬に替わる。操作は memberId を付けて送る', async () => {
    renderMap(snapshot([member(0, { activeReward: reward(11) }), member(1, { activeReward: reward(22) }), member(2)]))

    expect(screen.getByRole('group', { name: 'パーティ' })).toBeInTheDocument()
    expect(goldShown(11)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /^striker_shion/ }))

    await waitFor(() => expect(goldShown(22)).toBe(true))
    expect(goldShown(11)).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /22\s*ゴールド/ }))
    await waitFor(() => expect(urls().some(url => url.includes('/runs/current/reward/gold?memberId=player%3A1'))).toBe(true))
  })

  it('デッキの「攻撃の基本」は、見ているメンバーの絵違いと、そのクラスの枠で出す', async () => {
    const deck = [{ id: 'universal_basic_attack', upgraded: false }]
    renderMap(snapshot([member(0, { deck }), member(1, { deck })]))
    const basic = () => document.querySelector('.topbar__deck-menu .card')
    const art = () => basic()?.querySelector('.card__art-content img')?.getAttribute('src')

    fireEvent.click(screen.getByRole('button', { name: /^デッキ/ }))
    expect(art()).toContain('universal_basic_attack__default.png')
    expect(basic()).toHaveAttribute('data-card-affiliation', 'striker')

    fireEvent.click(screen.getByRole('button', { name: /^striker_shion/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^striker_shion/ })).toHaveAttribute('aria-pressed', 'true'))
    if (!basic()) fireEvent.click(screen.getByRole('button', { name: /^デッキ/ }))
    expect(art()).toContain('universal_basic_attack__striker_shion.png')
    expect(basic()).toHaveAttribute('data-card-affiliation', 'striker')
  })

  it('報酬を閉じると、まだ見ていない次のメンバーへ自動で切り替わる', async () => {
    renderMap(snapshot([member(0, { activeReward: reward(11) }), member(1), member(2, { activeReward: reward(33) })]))
    expect(goldShown(11)).toBe(true)

    fireEvent.click(screen.getByText('閉じる'))

    await waitFor(() => expect(goldShown(33)).toBe(true))
    expect(screen.getByRole('button', { name: /^striker_cain/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('イベントをまだ選んでいない人がいる間は、次のマスを選べない', async () => {
    renderMap(snapshot([member(0), member(1, { activeEvent: event({ eventId: 'blessing_fountain' }) }), member(2)]))

    expect(screen.getByTestId('map-node-1')).toHaveAttribute('data-selectable', 'false')
    expect(screen.getByRole('button', { name: /striker_shion.*まだ選んでいません/ })).toBeInTheDocument()
  })

  it('進む時に、残っている全員の報酬を閉じてから移動する', async () => {
    renderMap(snapshot([member(0, { activeReward: reward(11) }), member(1, { activeReward: reward(22) }), member(2)]))
    fireEvent.click(screen.getByText('閉じる'))
    await waitFor(() => expect(goldShown(22)).toBe(true))
    fireEvent.click(screen.getByText('閉じる'))
    await waitFor(() => expect(screen.getByTestId('map-node-1')).toHaveAttribute('data-selectable', 'true'))

    fireEvent.click(screen.getByTestId('map-node-1'))

    await waitFor(() => expect(urls().some(url => url.includes('/runs/current/move'))).toBe(true))
    const sent = urls()
    const move = sent.findIndex(url => url.includes('/runs/current/move'))
    const proceeds = sent.slice(0, move).filter(url => url.includes('/reward/proceed'))
    expect(proceeds).toHaveLength(2)
    expect(proceeds.some(url => url.endsWith('/reward/proceed'))).toBe(true)
    expect(proceeds.some(url => url.includes('memberId=player%3A1'))).toBe(true)
    expect(sent[move]).not.toContain('memberId')
  })

  it('投票のイベント: 票を入れると次の人に替わり、誰が入れたかを選択肢に出す', async () => {
    const all = (vote0: number | null) => [
      member(0, { activeEvent: event({ sharedDecision: true, voteIndex: vote0 }) }),
      member(1, { activeEvent: event({ sharedDecision: true, voteIndex: null }) }),
    ]
    fetchMock.mockImplementation((input: unknown) => String(input).includes('/event/choose')
      ? Promise.resolve(new Response(JSON.stringify(snapshot(all(1))), { status: 200 }))
      : Promise.resolve(new Response(null, { status: 204 })))
    renderMap(snapshot(all(null)))

    fireEvent.click(screen.getByRole('button', { name: /ゴールドを渡す/ }))

    await waitFor(() => expect(screen.getByRole('button', { name: /^striker_shion/ })).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByRole('button', { name: /default.*ほかの人を待っています/ })).toBeInTheDocument()
    expect(screen.getByText(/全員の票がそろうと決まります/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ゴールドを渡す/ })).toHaveTextContent('default')
  })
})
