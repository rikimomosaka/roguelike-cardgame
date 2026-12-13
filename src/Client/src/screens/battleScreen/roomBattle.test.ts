import { describe, expect, it } from 'vitest'
import type { BattleReplayEntryDto, BattleStateDto } from '../../api/types'
import {
  canInterruptRemotePlayback,
  isOtherPlayersAction,
  isOwnEntry,
  mergeRemoteState,
  myActorIds,
  pendingRemoteSequences,
  receivedFrom,
  shouldPlayRemoteEntry,
} from './roomBattle'

// ルームの戦闘: ほかの人の行動の記録を、流すか・自分が受けた物かを決める純粋な部分。

function actor(instanceId: string, hp = 80, block = 0, statuses: Record<string, number> = {}) {
  return { instanceId, definitionId: 'hero', side: 'Ally', slotIndex: 0, currentHp: hp, maxHp: 80, blockDisplay: block, statuses }
}

function participant(slot: number, overrides: Record<string, unknown> = {}) {
  return {
    participantId: `player:${slot}`, actorInstanceId: `hero_${slot}`, ownerPlayerSlot: slot,
    controllerKind: 'Human', hand: [], energy: 3, ...overrides,
  }
}

function state(overrides: Record<string, unknown> = {}): BattleStateDto {
  return {
    actionRevision: 1,
    allies: [actor('hero_0'), actor('hero_1')],
    enemies: [],
    participants: [participant(0), participant(1)],
    ...overrides,
  } as unknown as BattleStateDto
}

function entry(overrides: Partial<BattleReplayEntryDto> = {}): BattleReplayEntryDto {
  return {
    sequence: 1, turn: 1, commandId: 'cmd-other', kind: 'playCard', viewKind: 'action',
    participantId: 'player:0', actorInstanceId: 'hero_0', revisionBefore: 1, revisionAfter: 2,
    card: { definitionId: 'cheer', displayName: '声援' } as BattleReplayEntryDto['card'],
    targetActorInstanceIds: [], effects: [], intents: [], feedChanges: [], isResolution: false, note: null,
    ability: null, stateBefore: state(), stateAfter: state(),
    ...overrides,
  }
}

describe('roomBattle', () => {
  it('ほかの人が AUTO で CPU に使わせたカードも、その場の行動として流す（自分の AUTO の分は流さない）', () => {
    // AUTO の間、その参加者は CPU の扱いになっている。命令 ID の印で見分ける。
    const cpuState = state({ participants: [participant(0), participant(1, { controllerKind: 'Cpu' })] })
    const auto = entry({ commandId: 'x-1:auto:pre-ready:cpu:0', participantId: 'player:1', stateBefore: cpuState })
    expect(isOtherPlayersAction(auto, 'player:0')).toBe(true)
    expect(shouldPlayRemoteEntry(auto, 'player:0', new Set())).toBe(true)
    expect(isOtherPlayersAction(auto, 'player:1')).toBe(false)
    expect(shouldPlayRemoteEntry(auto, 'player:0', new Set(['x-1']))).toBe(false)
    // ターンの始めの CPU の計画（印が無い）は、今までどおり流さない。
    const planned = entry({ commandId: 'y:next-turn:cpu:0', participantId: 'player:1', stateBefore: cpuState })
    expect(isOtherPlayersAction(planned, 'player:0')).toBe(false)
  })

  it('見た番号より新しい番号が届いた時だけ、取りに行く範囲を返す', () => {
    expect(pendingRemoteSequences(3, 5)).toEqual({ afterSequence: 3 })
    expect(pendingRemoteSequences(5, 5)).toBeNull()
    expect(pendingRemoteSequences(5, 4)).toBeNull()
  })

  it('自分の操作の記録は流さない。ほかの人・CPU・敵の記録は流す', () => {
    const own = new Set(['cmd-mine'])
    // 自分の命令と、そこから生まれた解決の記録。
    expect(isOwnEntry(entry({ commandId: 'cmd-mine', participantId: 'player:1' }), own)).toBe(true)
    expect(isOwnEntry(entry({ commandId: 'cmd-mine:resolution', participantId: null, isResolution: true }), own)).toBe(true)
    expect(isOwnEntry(entry({ commandId: 'cmd-mine2' }), own)).toBe(false)

    expect(shouldPlayRemoteEntry(entry({ commandId: 'cmd-mine', participantId: 'player:1' }), 'player:1', own)).toBe(false)
    // ほかの人のカード。
    expect(shouldPlayRemoteEntry(entry(), 'player:1', own)).toBe(true)
    // ほかの人の READY から始まった解決（CPU・敵の行動が入っている）。
    expect(shouldPlayRemoteEntry(
      entry({ commandId: 'cmd-other:resolution', participantId: null, card: null, isResolution: true }), 'player:1', own)).toBe(true)
    // CPU に替わっている自分のキャラの解決（見張りが進めた分）も流す。
    expect(shouldPlayRemoteEntry(
      entry({ commandId: 'handover-1:resolution', participantId: null, card: null, isResolution: true }), 'player:1', own)).toBe(true)
    // 計画の記録（CPU・敵がターンの始めに決めた分）は、解決の時に見せるので流さない。
    const cpuBefore = state({ participants: [participant(0, { controllerKind: 'Cpu' }), participant(1)] })
    expect(shouldPlayRemoteEntry(entry({ stateBefore: cpuBefore }), 'player:1', own)).toBe(false)
    expect(shouldPlayRemoteEntry(entry({ participantId: null, actorInstanceId: 'enemy-1' }), 'player:1', own)).toBe(false)
    // READY の記録だけの物は、見せる演出が無い。
    expect(shouldPlayRemoteEntry(entry({ kind: 'ready', card: null }), 'player:1', own)).toBe(false)
  })

  it('myActorIds は、自分の主人公と自分の召喚を返す', () => {
    const withSummon = state({
      participants: [participant(0), participant(1), participant(1, { participantId: 'summon:1', actorInstanceId: 'wolf' })],
    })
    expect(myActorIds(withSummon, 'player:1')).toEqual(['hero_1', 'wolf'])
    expect(myActorIds(withSummon, 'player:9')).toEqual([])
  })

  it('receivedFrom は、対象に自分のキャラが入っている記録で、使った人と物を返す', () => {
    expect(receivedFrom(entry({ targetActorInstanceIds: ['hero_1'] }), state(), state(), ['hero_1']))
      .toEqual({ sourceMemberId: 'player:0', kind: 'card', id: 'cheer', name: '声援' })

    const potion = entry({
      kind: 'usePotion', card: null,
      ability: { definitionId: 'heal_potion', displayName: '回復ポーション', kind: 'potion' } as BattleReplayEntryDto['ability'],
      effects: [{ kind: 'Heal', targetActorInstanceId: 'hero_1' } as BattleReplayEntryDto['effects'][number]],
    })
    expect(receivedFrom(potion, state(), state(), ['hero_1']))
      .toEqual({ sourceMemberId: 'player:0', kind: 'potion', id: 'heal_potion', name: '回復ポーション' })

    const skill = entry({
      kind: 'useCharacterSkill', card: null, targetActorInstanceIds: ['hero_1'],
      ability: { definitionId: 'ultimate', displayName: '大号令', kind: 'characterSkill' } as BattleReplayEntryDto['ability'],
    })
    expect(receivedFrom(skill, state(), state(), ['hero_1'])?.kind).toBe('skill')
  })

  it('receivedFrom は、対象に無くても自分のキャラの値が変わっていれば返す（全体に効くカード）', () => {
    const before = state()
    const expected = { sourceMemberId: 'player:0', kind: 'card', id: 'cheer', name: '声援' }
    expect(receivedFrom(entry(), before, state({ allies: [actor('hero_0'), actor('hero_1', 80, 6)] }), ['hero_1'])).toEqual(expected)
    expect(receivedFrom(entry(), before, state({ allies: [actor('hero_0'), actor('hero_1', 70)] }), ['hero_1'])).toEqual(expected)
    expect(receivedFrom(entry(), before, state({ allies: [actor('hero_0'), actor('hero_1', 80, 0, { strength: 2 })] }), ['hero_1'])).toEqual(expected)
    expect(receivedFrom(entry(), before, state({ participants: [participant(0), participant(1, { energy: 4 })] }), ['hero_1'])).toEqual(expected)
    expect(receivedFrom(entry(), before, state({ participants: [participant(0), participant(1, { hand: [{}] })] }), ['hero_1'])).toEqual(expected)
  })

  it('receivedFrom は、自分に何も起きていなければ null', () => {
    // 使った人だけが変わった。
    expect(receivedFrom(entry({ targetActorInstanceIds: ['hero_0'] }), state(),
      state({ allies: [actor('hero_0', 80, 6), actor('hero_1')] }), ['hero_1'])).toBeNull()
    // カードでもポーションでも戦技でもない記録。
    expect(receivedFrom(entry({ card: null, kind: 'ready', targetActorInstanceIds: ['hero_1'] }), state(), state(), ['hero_1'])).toBeNull()
    // 使った人が分からない記録。
    expect(receivedFrom(entry({ participantId: null, targetActorInstanceIds: ['hero_1'] }), state(), state(), ['hero_1'])).toBeNull()
  })

  it('mergeRemoteState は、手元の方が新しい時は手元を残す', () => {
    const older = state({ actionRevision: 3 })
    const newer = state({ actionRevision: 5 })
    expect(mergeRemoteState(older, newer)).toBe(newer)
    expect(mergeRemoteState(newer, older)).toBe(newer)
    expect(mergeRemoteState(null, older)).toBe(older)
  })
})

describe('canInterruptRemotePlayback: 流している最中に、自分の操作で打ち切ってよいか', () => {
  it('ほかの人のカード・ポーション・戦技だけなら、打ち切ってよい', () => {
    expect(canInterruptRemotePlayback([entry(), entry({ sequence: 2 })], 'player:1')).toBe(true)
  })

  it('AUTO で CPU に使わせたカードも、打ち切ってよい', () => {
    const auto = entry({
      commandId: 'cmd:auto:pre-ready:cpu:1',
      stateBefore: state({ participants: [participant(0, { controllerKind: 'Cpu' }), participant(1)] }),
    })
    expect(canInterruptRemotePlayback([auto], 'player:1')).toBe(true)
  })

  it('ターンの解決が混ざっていたら、打ち切らない（サーバーはもう操作を待っていない）', () => {
    const resolution = entry({ sequence: 2, isResolution: true, viewKind: 'resolution', card: null, participantId: null })
    expect(canInterruptRemotePlayback([entry(), resolution], 'player:1')).toBe(false)
  })

  it('流す物が無ければ、打ち切る物も無い', () => {
    expect(canInterruptRemotePlayback([], 'player:1')).toBe(false)
  })
})
