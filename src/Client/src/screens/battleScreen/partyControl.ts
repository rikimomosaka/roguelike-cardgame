import type {
  BattleActionResponseDto,
  BattleParticipantDto,
  BattleStateDto,
  CombatActorDto,
} from '../../api/types'
import {
  findPrimaryParticipant,
  placeActorsBySlot,
  projectParticipantForDisplay,
} from './participantPresentation'

/**
 * パーティの戦闘で「今どのキャラを操作しているか」を決める純粋な部分。
 * 戦闘の画面は、状態の直下（手札・エナジーなど）を 1 人ぶんとして読む作りなので、
 * 操作中のキャラの内容を直下へ写して渡す。1 人の戦闘では何も変えない。
 */

const SLOT_WIDTH_PX = 100
const SLOT_GAP_PX = 6
const SIDE_WIDTH_PX = 418
const SOLO_SLOT_COUNT = 4

function actorOf(state: BattleStateDto, participant: BattleParticipantDto): CombatActorDto | null {
  return state.allies.find(actor => actor.instanceId === participant.actorInstanceId) ?? null
}

/** 主人公の参加者（召喚は入れない）。スロット順。 */
export function heroParticipants(state: BattleStateDto): BattleParticipantDto[] {
  return (state.participants ?? [])
    .map(participant => ({ participant, actor: actorOf(state, participant) }))
    .filter(entry => entry.actor?.definitionId === 'hero')
    .sort((a, b) => a.actor!.slotIndex - b.actor!.slotIndex)
    .map(entry => entry.participant)
}

/** 主人公が 2 人以上いる戦闘。 */
export function isPartyBattle(state: BattleStateDto): boolean {
  return heroParticipants(state).length >= 2
}

/** 生きているか。 */
export function isHeroAlive(state: BattleStateDto, participant: BattleParticipantDto): boolean {
  return (actorOf(state, participant)?.currentHp ?? 0) > 0
}

/** 画面から操作できるか: 生きていて、人間が操作している。 */
export function canControl(state: BattleStateDto, participant: BattleParticipantDto): boolean {
  return participant.controllerKind === 'Human' && isHeroAlive(state, participant)
}

/**
 * 操作するキャラ。パーティでは、指定したキャラ（操作できる時）→ 操作できる最初のキャラ → 今までの決め方。
 * 1 人の戦闘は今までの決め方のまま。
 */
export function findControlledParticipant(
  state: BattleStateDto,
  requestedId: string | null | undefined,
): BattleParticipantDto | null {
  const heroes = heroParticipants(state)
  if (heroes.length < 2) return findPrimaryParticipant(state)
  const requested = heroes.find(hero => hero.participantId === requestedId)
  if (requested && canControl(state, requested)) return requested
  return heroes.find(hero => canControl(state, hero)) ?? findPrimaryParticipant(state)
}

/**
 * 決まった参加者の内容を、状態の直下へ写す（操作できるかは見ない）。写した状態には印
 * （controlledParticipantId）が付き、画面の命令はその参加者の名前で送られる。
 */
export function projectStateForParticipant(
  state: BattleStateDto,
  participantId: string | null | undefined,
): BattleStateDto {
  return projectFor(state, participantId)
}

function projectFor(state: BattleStateDto, participantId: string | null | undefined): BattleStateDto {
  const heroes = heroParticipants(state)
  if (heroes.length < 2) return state
  const participant = heroes.find(hero => hero.participantId === participantId)
  if (!participant) return state
  if (findPrimaryParticipant(state)?.participantId === participant.participantId) return state
  return {
    ...projectParticipantForDisplay(state, participant),
    controlledParticipantId: participant.participantId,
  }
}

/** 操作中のキャラの内容を、状態の直下へ写す。ホストを操作中・1 人の戦闘は同じ物を返す。 */
export function projectStateForControl(
  state: BattleStateDto,
  requestedId: string | null | undefined,
): BattleStateDto {
  return projectFor(state, findControlledParticipant(state, requestedId)?.participantId)
}

/** サーバーの応答（最後の状態・最初の状態・途中の状態）を、操作中のキャラで写す。 */
export function projectResponseForControl(
  response: BattleActionResponseDto,
  participantId: string | null | undefined,
): BattleActionResponseDto {
  const state = projectFor(response.state, participantId)
  if (state === response.state) return response
  return {
    ...response,
    state,
    initialState: response.initialState
      ? projectFor(response.initialState, participantId)
      : response.initialState,
    steps: response.steps.map(step => ({
      ...step,
      snapshotAfter: projectFor(step.snapshotAfter, participantId),
    })),
  }
}

/** まだ READY でない、操作できるキャラ（スロット順）。 */
export function unreadyControllable(state: BattleStateDto): string[] {
  return heroParticipants(state)
    .filter(hero => canControl(state, hero) && !hero.isReady)
    .map(hero => hero.participantId)
}

/** READY の後に替わる相手: 今のキャラの次から一巡して探す。居なければ null。 */
export function nextToControl(state: BattleStateDto, currentId: string | null): string | null {
  const heroes = heroParticipants(state)
  const start = heroes.findIndex(hero => hero.participantId === currentId)
  for (let offset = 1; offset <= heroes.length; offset++) {
    const hero = heroes[(start + offset + heroes.length) % heroes.length]
    if (hero.participantId === currentId) continue
    if (canControl(state, hero) && !hero.isReady) return hero.participantId
  }
  return null
}

/** パーティの戦闘で、生きている主人公を人間が 1 人も操作していない（「進める」で進める）。 */
export function isCpuOnlyBattle(state: BattleStateDto): boolean {
  const heroes = heroParticipants(state)
  if (heroes.length < 2) return false
  return heroes.some(hero => isHeroAlive(state, hero))
    && !heroes.some(hero => canControl(state, hero))
}

/**
 * 味方の並び。1 人の戦闘はスロット番号どおりの 4 枠。
 * パーティは「主人公（スロット順）→ 召喚（スロット順）」に詰めて並べる（最低 4 枠）。
 */
export function partyAllySlots<T extends { slotIndex: number; definitionId: string }>(
  allies: readonly T[],
  party: boolean,
): Array<T | null> {
  if (!party) return placeActorsBySlot(allies, SOLO_SLOT_COUNT)
  const bySlot = (a: T, b: T) => a.slotIndex - b.slotIndex
  const ordered: Array<T | null> = [
    ...allies.filter(actor => actor.definitionId === 'hero').sort(bySlot),
    ...allies.filter(actor => actor.definitionId !== 'hero').sort(bySlot),
  ]
  while (ordered.length < SOLO_SLOT_COUNT) ordered.push(null)
  return ordered
}

/** 枠が 5 つ以上の時に、隣どうしを重ねる幅（px）。4 枠までは 0。 */
export function partySlotOverlapPx(slotCount: number): number {
  if (slotCount <= SOLO_SLOT_COUNT) return 0
  const needed = slotCount * SLOT_WIDTH_PX + (slotCount - 1) * SLOT_GAP_PX - SIDE_WIDTH_PX
  return Math.ceil(needed / (slotCount - 1))
}
