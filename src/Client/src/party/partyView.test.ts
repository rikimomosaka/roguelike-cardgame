import { describe, expect, it } from 'vitest'
import type { BattleStateDto, RunPartyMemberStateDto, RunSnapshotDto } from '../api/types'
import {
  eventVotesByChoice,
  isPartyRun,
  liveBattleViewOf,
  membersBlockingMove,
  membersNeedingAction,
  membersWithReward,
  projectSnapshotToMember,
  unsettledMemberIds,
} from './partyView'

function member(slot: number, over: Partial<RunPartyMemberStateDto> = {}): RunPartyMemberStateDto {
  return {
    memberId: `player:${slot}`,
    slotIndex: slot,
    characterId: ['default', 'striker_shion', 'striker_cain'][slot] ?? 'default',
    controlMode: 'Human',
    currentHp: 60 + slot,
    maxHp: 80,
    gold: 100 + slot,
    deck: [{ id: `card_${slot}`, upgraded: false }],
    backpack: { width: 3, height: 3, items: [] },
    relics: [`relic_${slot}`],
    activeReward: null,
    activeMerchant: null,
    activeEvent: null,
    activeRestPending: false,
    activeRestCompleted: false,
    activeActStartRelicChoice: null,
    restHealPreview: null,
    discardUsesSoFar: 0,
    ...over,
  } as RunPartyMemberStateDto
}

function snapshot(members: RunPartyMemberStateDto[]): RunSnapshotDto {
  const host = members[0]
  return {
    run: {
      ...host,
      currentNodeId: 3,
      currentAct: 1,
      progress: 'InProgress',
      hostMemberId: 'player:0',
      partyMembers: members,
    },
    map: { startNodeId: 0, bossNodeId: 9, nodes: [] },
  } as unknown as RunSnapshotDto
}

const reward = { gold: 10, goldClaimed: false, potionId: null, potionClaimed: true, cardChoices: [], cardStatus: 'Pending' }
const event = (over: object = {}) => ({
  eventId: 'e', name: 'e', startMessage: '', choices: [], chosenIndex: null, ...over,
})

describe('partyView', () => {
  it('1 人のランはパーティではなく、写し替えもしない', () => {
    const solo = snapshot([member(0)])
    expect(isPartyRun(solo.run)).toBe(false)
    expect(projectSnapshotToMember(solo, 'player:0')).toBe(solo)
    expect(unsettledMemberIds(solo.run)).toEqual([])
  })

  it('ホストを見る時は、そのままの状態を返す', () => {
    const trio = snapshot([member(0), member(1), member(2)])
    expect(isPartyRun(trio.run)).toBe(true)
    expect(projectSnapshotToMember(trio, 'player:0')).toBe(trio)
  })

  it('ほかのメンバーを見る時は、その人のデッキ・HP・報酬などを直下に写す（マップなど共有の物はそのまま）', () => {
    const trio = snapshot([
      member(0),
      member(1, { activeReward: reward as never, heroStats: { attack: 7, defense: 3, energyPerTurn: 3, drawPerTurn: 5 } }),
      member(2),
    ])

    const view = projectSnapshotToMember(trio, 'player:1')

    expect(view.run.characterId).toBe('striker_shion')
    expect(view.run.currentHp).toBe(61)
    expect(view.run.gold).toBe(101)
    expect(view.run.deck).toEqual([{ id: 'card_1', upgraded: false }])
    expect(view.run.relics).toEqual(['relic_1'])
    expect(view.run.heroStats).toEqual({ attack: 7, defense: 3, energyPerTurn: 3, drawPerTurn: 5 })
    expect(view.run.activeReward).toEqual(reward)
    expect(view.run.currentNodeId).toBe(3)
    expect(view.run.partyMembers).toBe(trio.run.partyMembers)
    expect(view.map).toBe(trio.map)
    // 元の状態は書き換えない。
    expect(trio.run.characterId).toBe('default')
  })

  it('知らないメンバーを指定したら、ホストのまま', () => {
    const trio = snapshot([member(0), member(1)])
    expect(projectSnapshotToMember(trio, 'player:9')).toBe(trio)
  })

  it('選び残し: 報酬・まだ選んでいないイベント・まだ選んでいない休憩・層の最初のレリック（商人と不在の人は数えない）', () => {
    const run = snapshot([
      member(0, { activeMerchant: { cards: [], relics: [], potions: [] } as never }),
      member(1, { activeReward: reward as never }),
      member(2, { activeEvent: event() as never }),
      member(3, { activeEvent: event({ chosenIndex: 0 }) as never, activeRestPending: true, activeRestCompleted: true }),
    ]).run
    expect(unsettledMemberIds(run)).toEqual(['player:1', 'player:2'])

    const rest = snapshot([
      member(0, { activeRestPending: true }),
      member(1, { activeActStartRelicChoice: { relicIds: ['a'] } as never }),
      member(2, { activeReward: reward as never, controlMode: 'Cpu' }),
    ]).run
    expect(unsettledMemberIds(rest)).toEqual(['player:0', 'player:1'])
  })

  it('投票のイベントで票を入れた人は、選び残しだが「操作待ち」ではない', () => {
    const run = snapshot([
      member(0, { activeEvent: event({ sharedDecision: true, voteIndex: 1 }) as never }),
      member(1, { activeEvent: event({ sharedDecision: true, voteIndex: null }) as never }),
    ]).run
    expect(unsettledMemberIds(run)).toEqual(['player:0', 'player:1'])
    expect(membersNeedingAction(run)).toEqual(['player:1'])
  })

  it('報酬を見終わった（閉じた）人は、操作待ちから外れる。報酬は移動を止めない（移動の時にまとめて閉じる）', () => {
    const run = snapshot([
      member(0, { activeReward: reward as never }),
      member(1, { activeReward: reward as never }),
      member(2, { activeEvent: event() as never }),
    ]).run
    expect(membersNeedingAction(run)).toEqual(['player:0', 'player:1', 'player:2'])
    expect(membersNeedingAction(run, new Set(['player:0']))).toEqual(['player:1', 'player:2'])
    expect(membersBlockingMove(run)).toEqual(['player:2'])
    expect(membersWithReward(run)).toEqual(['player:0', 'player:1'])
  })

  it('投票の様子: 選択肢ごとに、票を入れたメンバーを並べる', () => {
    const run = snapshot([
      member(0, { activeEvent: event({ sharedDecision: true, voteIndex: 1 }) as never }),
      member(1, { activeEvent: event({ sharedDecision: true, voteIndex: null }) as never }),
      member(2, { activeEvent: event({ sharedDecision: true, voteIndex: 1 }) as never }),
    ]).run
    expect(eventVotesByChoice(run)).toEqual({ 1: ['player:0', 'player:2'] })
  })
})

describe('liveBattleViewOf（戦闘中にマップを覗いた時の、上のバーの中身）', () => {
  const battle = {
    allies: [
      { instanceId: 'hero_inst', definitionId: 'hero', currentHp: 31, maxHp: 80 },
      { instanceId: 'hero_inst_1', definitionId: 'hero', currentHp: 12, maxHp: 70 },
    ],
    // 直下は「戦闘で操作していたキャラ」の写しで、見ているメンバーの物とは限らない。
    backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'root_potion', origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] }, ownedRelicIds: ['root_relic'],
    participants: [
      { participantId: 'player:0', actorInstanceId: 'hero_inst', backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'p0', origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] }, ownedRelicIds: ['r0'] },
      { participantId: 'player:1', actorInstanceId: 'hero_inst_1', backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'p1', origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] }, ownedRelicIds: ['r1'] },
    ],
  } as unknown as BattleStateDto

  it('見ているメンバーの主人公の HP・ポーション・レリックを出す', () => {
    expect(liveBattleViewOf(battle, 'player:1')).toEqual({ hp: 12, maxHp: 70, backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'p1', origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] }, relics: ['r1'] })
    expect(liveBattleViewOf(battle, 'player:0')).toEqual({ hp: 31, maxHp: 80, backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'p0', origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] }, relics: ['r0'] })
  })

  it('参加者の記録が無い（古い・1 人の戦闘）時は、最初の主人公と直下の物', () => {
    const solo = { ...battle, participants: undefined } as unknown as BattleStateDto
    expect(liveBattleViewOf(solo, 'player:0')).toEqual({ hp: 31, maxHp: 80, backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'root_potion', origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] }, relics: ['root_relic'] })
  })

  it('戦闘の状態が無ければ null', () => {
    expect(liveBattleViewOf(null, 'player:0')).toBeNull()
  })
})
