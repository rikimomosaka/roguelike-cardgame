// src/Client/src/v2/battle/testBattle.ts
// テスト用の、小さな戦闘の状態と記録。画面からは読み込まない。
import type {
  BattleActionResponseDto, BattleCardInstanceDto, BattleEventDto, BattleEventStepDto, BattleParticipantDto, BattleReplayCardDto, BattleReplayDto, BattleReplayEntryDto,
  BattleStateDto, CombatActorDto, IntentDto,
} from '../../api/types'

export const intent = (single: number): IntentDto => ({
  attackSingle: single, attackRandom: null, attackAll: null, attackHits: 1, attackSingleHits: 1, attackRandomHits: null, attackAllHits: null,
  block: null, hasBuff: false, hasDebuff: false, hasHeal: false,
})

/** ID が e で始まれば敵、それ以外は味方。 */
export function actor(instanceId: string, over: Partial<CombatActorDto> = {}): CombatActorDto {
  return {
    instanceId, definitionId: instanceId, side: instanceId.startsWith('e') ? 'Enemy' : 'Ally', slotIndex: 0, currentHp: 40, maxHp: 40,
    blockDisplay: 0, attackSingleDisplay: 0, attackRandomDisplay: 0, attackAllDisplay: 0, statuses: {}, currentMoveId: null,
    remainingLifetimeTurns: null, associatedSummonHeldInstanceId: null, intent: null, ...over,
  }
}

export const card = (instanceId: string, over: Partial<BattleCardInstanceDto> = {}): BattleCardInstanceDto => ({
  instanceId, cardDefinitionId: 'strike', isUpgraded: false, originalCost: 1, currentCost: 1, costOverride: null,
  adjustedDescription: null, adjustedUpgradedDescription: null, ...over,
})

export function state(over: Partial<BattleStateDto> = {}): BattleStateDto {
  return {
    turn: 1, phase: 'PlayerInput', outcome: 'Pending', allies: [actor('hero', { definitionId: 'hero' })], enemies: [actor('e1'), actor('e2', { slotIndex: 1 })],
    targetAllyIndex: 0, targetEnemyIndex: 0, energy: 3, energyPerTurn: 3, drawPile: [], hand: [], discardPile: [], exhaustPile: [],
    summonHeld: [], powerCards: [], comboCount: 0, maxComboThisTurn: 0, comboGauge: 0, usedCharacterSkillIdsThisTurn: [],
    lastPlayedOrigCost: null, nextCardComboFreePass: false, ownedRelicIds: [], backpack: { width: 3, height: 3, items: [] },
    encounterId: 'x', pendingCardPlay: null, ...over,
  }
}

/** 主人公の席。中身（手札など）は、渡した状態の物を写す。 */
export function participant(of: BattleStateDto, over: Partial<BattleParticipantDto> = {}): BattleParticipantDto {
  return {
    participantId: 'p1', actorInstanceId: 'hero', controllerKind: 'Human', ownerPlayerSlot: 0, characterId: 'c', targetAllyIndex: 0, targetEnemyIndex: 0,
    energy: of.energy, energyPerTurn: of.energyPerTurn, drawPerTurn: 5, drawPile: of.drawPile, hand: of.hand, discardPile: of.discardPile,
    exhaustPile: of.exhaustPile, summonHeld: [], powerCards: [], comboCount: of.comboCount, maxComboThisTurn: of.maxComboThisTurn, comboGauge: of.comboGauge,
    lastPlayedOrigCost: null, nextCardComboFreePass: false, wildUsedInCurrentCombo: false, usedCharacterSkillIdsThisTurn: [], characterSkillUsesThisTurn: {},
    cardUsesThisTurn: {}, cardUseLockedThisTurn: false, ownedRelicIds: [], backpack: of.backpack, potionUsesThisTurn: {}, pendingCardPlay: null,
    cpuCardPlaysThisTurn: 0, isReady: false, ...over,
  }
}

/** 何人かで戦う時の、席 1 つ（手札と捨札は、札の番号だけ）。 */
export type Seat = Partial<Omit<BattleParticipantDto, 'hand' | 'discardPile'>> & { hand?: string[]; discard?: string[]; hp?: number }

/** a・b・c…の順に主人公が並ぶ戦闘。直下は、サーバーと同じく 1 人目の物。 */
export function crew(seats: Record<string, Seat>, over: Partial<BattleStateDto> = {}): BattleStateDto {
  const ids = Object.keys(seats)
  const cards = (list: string[] = []) => list.map(id => card(id))
  const first = seats[ids[0]]
  const base = state({
    actionRevision: 7, hand: cards(first.hand), discardPile: cards(first.discard),
    allies: ids.map((id, slotIndex) => actor(`h-${id}`, { definitionId: 'hero', slotIndex, currentHp: seats[id].hp ?? 40 })), ...over,
  })
  return {
    ...base,
    participants: ids.map((id, slot) => {
      const { hand, discard, hp: _hp, ...seat } = seats[id]
      void _hp
      return participant(base, { participantId: id, actorInstanceId: `h-${id}`, ownerPlayerSlot: slot, hand: cards(hand), discardPile: cards(discard), ...seat })
    }),
  }
}

export function step(kind: BattleEventDto['kind'], over: Partial<BattleEventDto> = {}): BattleEventStepDto {
  return {
    event: { kind, order: 0, casterInstanceId: null, targetInstanceId: null, amount: null, cardId: null, note: null, blockedAmount: null, hitIndex: null, ...over },
    snapshotAfter: state(),
  }
}

export const response = (after: BattleStateDto, steps: BattleEventStepDto[] = []): BattleActionResponseDto => ({ state: after, steps })

export const usedCard = (definitionId: string, displayName: string, over: Partial<BattleReplayCardDto> = {}): BattleReplayCardDto => ({
  cardInstanceId: definitionId, definitionId, displayName, cardType: 'Skill', rarity: 'Common', isUpgraded: false, originalCost: 1, currentCost: 1, paidCost: 1,
  description: '', costChanges: [], ...over,
})

/** 行動の記録 1 件（何も書かなければ、p1 の主人公が札を 1 枚使った所）。 */
export const entryOf = (sequence: number, over: Partial<BattleReplayEntryDto> = {}): BattleReplayEntryDto => ({
  sequence, turn: 1, commandId: `cmd-${sequence}`, kind: 'playCard', viewKind: 'action', participantId: 'p1', actorInstanceId: 'hero', revisionBefore: sequence, revisionAfter: sequence + 1,
  card: usedCard('strike', '斬撃'), targetActorInstanceIds: [], effects: [], intents: [], feedChanges: [], isResolution: false, note: null, stateBefore: state(), stateAfter: state(), ...over,
})

export const journalOf = (entries: BattleReplayEntryDto[]): BattleReplayDto => {
  const latest = entries.at(-1)?.sequence ?? 0
  return {
    fromSequenceExclusive: 0, latestSequence: latest, returnedThroughSequence: latest, turn: null, participantId: null, actorInstanceId: null, feedState: 'live',
    isReady: false, isComplete: false, participantFeeds: [], entries,
  }
}
