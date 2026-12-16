import { describe, expect, it } from 'vitest'
import type { EventInstanceDto, RunPartyMemberStateDto, RunSnapshotDto } from '../api/types'
import {
  destinationVotesByNode, hostGraceSecondsLeft, isMyMemberHandedOver, isRoomHost, isRoomRun, myMemberId,
  roomEventPicksByChoice, seatName, waitingOn,
} from './roomView'

type Run = RunSnapshotDto['run']

function event(over: Partial<EventInstanceDto> = {}): EventInstanceDto {
  return { eventId: 'e', name: 'e', startMessage: '', choices: [], chosenIndex: null, ...over }
}

function member(slot: number, over: Partial<RunPartyMemberStateDto> = {}): RunPartyMemberStateDto {
  return {
    memberId: `player:${slot}`, slotIndex: slot, characterId: 'default', controlMode: 'Human',
    currentHp: 50, maxHp: 80, gold: 0, deck: [], backpack: { width: 3, height: 3, items: [] }, relics: [],
    activeReward: null, activeMerchant: null, activeEvent: null, activeRestPending: false,
    activeRestCompleted: false, activeActStartRelicChoice: null, restHealPreview: null, discardUsesSoFar: 0,
    ...over,
  }
}

function run(members: RunPartyMemberStateDto[], room: Partial<NonNullable<Run['room']>> | null = {}): Run {
  return {
    hostMemberId: 'player:0',
    partyMembers: members,
    room: room === null ? null : {
      code: '123456', myMemberId: 'player:1', hostAccountId: 'alice',
      seats: members.map((m, i) => ({ memberId: m.memberId, accountId: ['alice', 'bob', 'carol', 'dave'][i], connected: true })),
      destinationVotes: {}, hostGraceEndsAtUtc: null,
      ...room,
    },
  } as unknown as Run
}

describe('roomView', () => {
  it('isRoomRun・myMemberId・seatName・isRoomHost', () => {
    const r = run([member(0), member(1)])
    expect(isRoomRun(r)).toBe(true)
    expect(myMemberId(r)).toBe('player:1')
    expect(seatName(r, 'player:0')).toBe('alice')
    expect(isRoomHost(r)).toBe(false)
    expect(isRoomHost(run([member(0), member(1)], { myMemberId: 'player:0' }))).toBe(true)

    const solo = run([member(0), member(1)], null)
    expect(isRoomRun(solo)).toBe(false)
    expect(myMemberId(solo)).toBe('player:0')
  })

  it('destinationVotesByNode は、マスごとに票を入れた人を返す', () => {
    const r = run([member(0), member(1), member(2)], {
      destinationVotes: { 'player:2': 4, 'player:0': 4, 'player:1': 7 },
    })
    const votes = destinationVotesByNode(r)
    expect(votes.get(4)).toEqual(['player:0', 'player:2'])
    expect(votes.get(7)).toEqual(['player:1'])
    expect(votes.get(9)).toBeUndefined()
  })

  it('waitingOn は、選び残しのある人と、票を入れていない人を返す（CPU の人は入れない）', () => {
    // 選び残し: イベントをまだ選んでいない人（仮の選択を入れた人は待たれていない）。
    const picking = run([
      member(0, { activeEvent: event() }),
      member(1, { activeEvent: event({ voteIndex: 1 }) }),
      member(2, { activeEvent: event(), controlMode: 'Cpu' }),
    ])
    expect(waitingOn(picking)).toEqual(['player:0'])

    // 票: 誰かが入れたら、まだの人を待つ。
    const voting = run([member(0), member(1), member(2), member(3, { controlMode: 'Cpu' })], {
      destinationVotes: { 'player:1': 3 },
    })
    expect(waitingOn(voting)).toEqual(['player:0', 'player:2'])

    // 誰も票を入れていなければ、誰も待たれていない。
    expect(waitingOn(run([member(0), member(1)]))).toEqual([])
  })

  it('hostGraceSecondsLeft は、期限が無ければ null', () => {
    expect(hostGraceSecondsLeft(run([member(0), member(1)]), Date.now())).toBeNull()
    const now = Date.parse('2026-12-07T00:00:00Z')
    const r = run([member(0), member(1)], { hostGraceEndsAtUtc: '2026-12-07T00:02:05Z' })
    expect(hostGraceSecondsLeft(r, now)).toBe(125)
    expect(hostGraceSecondsLeft(r, now + 500_000)).toBe(0)
  })

  it('isMyMemberHandedOver は、自分の席が CPU に替わっている時だけ true', () => {
    expect(isMyMemberHandedOver(run([member(0), member(1)]))).toBe(false)
    expect(isMyMemberHandedOver(run([member(0), member(1, { controlMode: 'Cpu' })]))).toBe(true)
  })

  it('roomEventPicksByChoice は、仮の選択を入れた人を選択肢ごとに返す', () => {
    const r = run([
      member(0, { activeEvent: event({ voteIndex: 0 }) }),
      member(1, { activeEvent: event({ voteIndex: 1 }) }),
      member(2, { activeEvent: event({ chosenIndex: 0, voteIndex: null }) }),
    ])
    expect(roomEventPicksByChoice(r)).toEqual({ 0: ['player:0'], 1: ['player:1'] })
  })
})
