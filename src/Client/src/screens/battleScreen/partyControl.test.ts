import { describe, expect, it } from 'vitest'
import type { BattleActionResponseDto, BattleParticipantDto, BattleStateDto, CombatActorDto } from '../../api/types'
import {
  canControl,
  findControlledParticipant,
  heroParticipants,
  isCpuOnlyBattle,
  isPartyBattle,
  nextToControl,
  allyFormation,
  backRowOffsetPx,
  sideSpreadShiftPx,
  projectResponseForControl,
  projectStateForControl,
  unreadyControllable,
} from './partyControl'

function hero(slot: number, hp = 50): CombatActorDto {
  return {
    instanceId: slot === 0 ? 'hero_inst' : `hero_inst_${slot}`,
    definitionId: 'hero', side: 'Ally', slotIndex: slot, currentHp: hp, maxHp: 80,
  } as CombatActorDto
}

function summon(slot: number, owner: number): CombatActorDto {
  return {
    instanceId: `summon_${slot}`, definitionId: 'wisp', side: 'Ally', slotIndex: slot,
    currentHp: 10, maxHp: 10, ownerPlayerSlot: owner,
  } as unknown as CombatActorDto
}

function participant(slot: number, over: Partial<BattleParticipantDto> = {}): BattleParticipantDto {
  return {
    participantId: `player:${slot}`,
    actorInstanceId: slot === 0 ? 'hero_inst' : `hero_inst_${slot}`,
    controllerKind: 'Human', ownerPlayerSlot: slot, characterId: `char_${slot}`,
    targetAllyIndex: slot, targetEnemyIndex: 0,
    energy: 3 + slot, energyPerTurn: 3, drawPerTurn: 5,
    drawPile: [], hand: [{ instanceId: `card_${slot}`, cardDefinitionId: 'strike' }],
    discardPile: [], exhaustPile: [], summonHeld: [], powerCards: [],
    comboCount: 0, maxComboThisTurn: 0, comboGauge: slot, lastPlayedOrigCost: null,
    nextCardComboFreePass: false, wildUsedInCurrentCombo: false,
    usedCharacterSkillIdsThisTurn: [], characterSkillUsesThisTurn: {}, cardUsesThisTurn: {},
    cardUseLockedThisTurn: false, ownedRelicIds: [], backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: `potion_${slot}`, origin: 'Stored', shape: '#/#', position: { x: 0, y: 0 }, consumable: false }] },
    potionUsesThisTurn: {}, pendingCardPlay: null, characterSkillsRestricted: false,
    cpuCardPlaysThisTurn: 0, isReady: false, humanOwned: true, pendingControllerKind: null,
    ...over,
  } as unknown as BattleParticipantDto
}

function battle(participants: BattleParticipantDto[], allies: CombatActorDto[]): BattleStateDto {
  const first = participants[0]
  return {
    turn: 1, phase: 'PlayerInput', outcome: 'Pending', allies, enemies: [],
    hand: first.hand, energy: first.energy, backpack: first.backpack, comboGauge: first.comboGauge,
    drawPile: [], discardPile: [], exhaustPile: [], participants, actionRevision: 0,
  } as unknown as BattleStateDto
}

const trio = () => battle(
  [participant(0), participant(1), participant(2)],
  [hero(0), hero(1), hero(2)],
)

describe('partyControl', () => {
  it('主人公の参加者だけを、スロット順に並べる（召喚は入れない）', () => {
    const state = battle(
      [participant(1), { ...participant(9), participantId: 'cpu:summon_4', actorInstanceId: 'summon_4', controllerKind: 'Cpu' }, participant(0)],
      [hero(0), hero(1), summon(4, 0)],
    )
    expect(heroParticipants(state).map(p => p.participantId)).toEqual(['player:0', 'player:1'])
    expect(isPartyBattle(state)).toBe(true)
    expect(isPartyBattle(battle([participant(0)], [hero(0), summon(1, 0)]))).toBe(false)
  })

  it('操作できるのは、生きていて人間が操作している主人公', () => {
    const state = battle(
      [participant(0), participant(1, { controllerKind: 'Cpu' }), participant(2)],
      [hero(0), hero(1), hero(2, 0)],
    )
    expect(heroParticipants(state).map(p => canControl(state, p))).toEqual([true, false, false])
  })

  it('指定したキャラを操作する。指定が無い・操作できない時は、操作できる最初のキャラ', () => {
    const state = trio()
    expect(findControlledParticipant(state, 'player:2')?.participantId).toBe('player:2')
    expect(findControlledParticipant(state, null)?.participantId).toBe('player:0')
    expect(findControlledParticipant(state, 'player:9')?.participantId).toBe('player:0')

    const hostDown = battle([participant(0), participant(1)], [hero(0, 0), hero(1)])
    expect(findControlledParticipant(hostDown, null)?.participantId).toBe('player:1')
    expect(findControlledParticipant(hostDown, 'player:0')?.participantId).toBe('player:1')
  })

  it('1 人の戦闘は、今までどおり（写し替えをしない）', () => {
    const solo = battle([participant(0)], [hero(0)])
    expect(projectStateForControl(solo, null)).toBe(solo)
    expect(findControlledParticipant(solo, 'player:3')?.participantId).toBe('player:0')
  })

  it('操作中のキャラの手札・エナジー・ポーションなどを直下に写す（ホストを操作中はそのまま）', () => {
    const state = trio()
    expect(projectStateForControl(state, 'player:0')).toBe(state)

    const view = projectStateForControl(state, 'player:2')

    expect(view.hand).toEqual([{ instanceId: 'card_2', cardDefinitionId: 'strike' }])
    expect(view.energy).toBe(5)
    expect(view.backpack.items.map(i => i.definitionId)).toEqual(['potion_2'])
    expect(view.comboGauge).toBe(2)
    expect(view.participants).toBe(state.participants)
    expect(view.controlledParticipantId).toBe('player:2')
    expect(state.energy).toBe(3)
  })

  it('サーバーの応答は、最後の状態も、途中の状態も、操作中のキャラで写す', () => {
    const state = trio()
    const response = {
      state, initialState: state,
      steps: [{ event: { kind: 'PlayCard', order: 0 }, snapshotAfter: state }],
    } as unknown as BattleActionResponseDto

    const view = projectResponseForControl(response, 'player:1')

    expect(view.state.energy).toBe(4)
    expect(view.initialState?.energy).toBe(4)
    expect(view.steps[0].snapshotAfter.energy).toBe(4)
    expect(projectResponseForControl(response, 'player:0')).toBe(response)
  })

  it('READY の後に替わる相手: まだ READY でない、操作できる次のキャラ（一巡する）', () => {
    const state = battle(
      [participant(0, { isReady: true }), participant(1, { controllerKind: 'Cpu' }), participant(2), participant(3)],
      [hero(0), hero(1), hero(2), hero(3, 0)],
    )
    expect(nextToControl(state, 'player:0')).toBe('player:2')
    expect(nextToControl(state, 'player:2')).toBeNull()
    expect(unreadyControllable(state)).toEqual(['player:2'])

    const allReady = battle([participant(0, { isReady: true }), participant(1, { isReady: true })], [hero(0), hero(1)])
    expect(nextToControl(allReady, 'player:0')).toBeNull()
  })

  it('全員 CPU の戦闘: 生きている主人公を人間が 1 人も操作していない', () => {
    const cpu = { controllerKind: 'Cpu' as const }
    expect(isCpuOnlyBattle(battle([participant(0, cpu), participant(1, cpu)], [hero(0), hero(1)]))).toBe(true)
    expect(isCpuOnlyBattle(battle([participant(0, cpu), participant(1)], [hero(0), hero(1)]))).toBe(false)
    // 人間が操作するキャラがダウンしていて、残りが CPU でも、進めるのは「進める」。
    expect(isCpuOnlyBattle(battle([participant(0), participant(1, cpu)], [hero(0, 0), hero(1)]))).toBe(true)
    expect(isCpuOnlyBattle(battle([participant(0, cpu)], [hero(0)]))).toBe(false)
  })

  it('味方の並び: 前の列は主人公だけの 4 枠。呼んだユニットは後ろの列で、持ち主とその後ろの人の間に出す', () => {
    const ids = (slots: Array<CombatActorDto | null>) => slots.map(a => a?.instanceId ?? null)

    // 1 人の戦闘: 主人公は先頭の枠、ユニットは主人公のすぐ後ろの間（0 番）。
    const solo = allyFormation([hero(0), summon(2, 0)])
    expect(ids(solo.slots)).toEqual(['hero_inst', null, null, null, 'summon_2'])
    expect(solo.backGapByIndex).toEqual({ 4: 0 })

    // パーティ: ユニットの枠は 4 + 持ち主のスロット。持ち主の前の列での位置が、そのまま間の番号。
    const party = allyFormation([summon(6, 2), hero(1), hero(0), summon(4, 0), hero(2)])
    expect(ids(party.slots)).toEqual(['hero_inst', 'hero_inst_1', 'hero_inst_2', null, 'summon_4', 'summon_6'])
    expect(party.backGapByIndex).toEqual({ 4: 0, 5: 2 })
  })

  it('同じ間に 2 体は重ねない（空いている次の間へ送る）', () => {
    const formation = allyFormation([hero(0), summon(1, 0), summon(2, 0)])
    expect(formation.backGapByIndex).toEqual({ 4: 0, 5: 1 })
  })

  it('後ろの列の位置: 間の真ん中で、前の列と同じ間隔（ユニットどうしの HP バーが重ならない）', () => {
    // 枠 100px・間 6px。0 番の間は、先頭の枠と 2 番目の枠の真ん中。
    expect(backRowOffsetPx(0)).toBe(53)
    expect(backRowOffsetPx(1)).toBe(159)
    expect(backRowOffsetPx(3) - backRowOffsetPx(2)).toBe(106)
  })

  it('人数が少ない側は、空いた枠の半分だけ外へずらして、側の真ん中に立たせる', () => {
    expect(sideSpreadShiftPx(4)).toBe(0)
    expect(sideSpreadShiftPx(3)).toBe(53)
    expect(sideSpreadShiftPx(2)).toBe(106)
    expect(sideSpreadShiftPx(1)).toBe(159)
    // 誰もいない・5 以上でも壊れない。
    expect(sideSpreadShiftPx(0)).toBe(159)
    expect(sideSpreadShiftPx(6)).toBe(0)
  })

})
