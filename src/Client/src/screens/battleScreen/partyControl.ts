import type {
  BattleActionResponseDto,
  BattleParticipantDto,
  BattleStateDto,
  CombatActorDto,
} from '../../api/types'
import {
  findPrimaryParticipant,
  projectParticipantForDisplay,
} from './participantPresentation'

/**
 * パーティの戦闘で「今どのキャラを操作しているか」を決める純粋な部分。
 * 戦闘の画面は、状態の直下（手札・エナジーなど）を 1 人ぶんとして読む作りなので、
 * 操作中のキャラの内容を直下へ写して渡す。1 人の戦闘では何も変えない。
 */

const SLOT_WIDTH_PX = 100
const SLOT_GAP_PX = 6
const FRONT_SLOT_COUNT = 4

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
  viewerId = participantId,
): BattleStateDto {
  return projectFor(state, participantId, viewerId)
}

function projectFor(state: BattleStateDto, participantId: string | null | undefined, viewerId = participantId): BattleStateDto {
  // 視点を切り替えた直後にも、サーバーがその時点で求めた値を使う。
  // 再生途中で消した予告が復活しないよう、表示用の写しには候補を残さない。
  if (viewerId && state.enemies.some(enemy => enemy.intentByMember)) {
    const enemies = state.enemies.map(enemy => enemy.intentByMember
      ? { ...enemy, intent: enemy.intentByMember[viewerId] ?? enemy.intent, intentByMember: undefined }
      : enemy)
    state = { ...state, enemies }
  }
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

/** 味方の並び。slots の先頭 4 つが前の列、その後ろが後ろの列。backGapByIndex は「slots の位置 → 間の番号」。 */
export type AllyFormation<T> = {
  slots: Array<T | null>
  backGapByIndex: Record<number, number>
}

/**
 * 味方の並び（2026-12-09〜）。前の列は主人公だけの 4 枠（スロット順。先頭が敵に近い側）。
 * 呼んだユニットは後ろ（奥）の列で、持ち主と、その後ろの人の間に出す（間の番号 = 持ち主の前の列での位置）。
 * 持ち主: パーティではユニットの枠が「4 + 持ち主のスロット」。1 人の戦闘ではその 1 人。
 * 同じ間に 2 体は重ねない（空いている次の間へ送る）。
 */
export function allyFormation<T extends { slotIndex: number; definitionId: string }>(
  allies: readonly T[],
): AllyFormation<T> {
  const bySlot = (a: T, b: T) => a.slotIndex - b.slotIndex
  const heroes = allies.filter(actor => actor.definitionId === 'hero').sort(bySlot)
  const slots: Array<T | null> = [...heroes]
  while (slots.length < FRONT_SLOT_COUNT) slots.push(null)

  const backGapByIndex: Record<number, number> = {}
  const taken = new Set<number>()
  for (const unit of allies.filter(actor => actor.definitionId !== 'hero').sort(bySlot)) {
    const ownerIndex = heroes.findIndex(hero => hero.slotIndex === unit.slotIndex - FRONT_SLOT_COUNT)
    let gap = Math.max(0, ownerIndex)
    while (taken.has(gap)) gap++
    taken.add(gap)
    backGapByIndex[slots.length] = gap
    slots.push(unit)
  }
  return { slots, backGapByIndex }
}

/**
 * 人数が少ない側を外へずらす幅（px）。枠は中央に近い方から詰めて並ぶので、そのままだと少人数は中央に寄りすぎる。
 * 空いた枠の半分だけ外へずらすと、並んだ人たちが側の真ん中に来る。
 * @param extent 前の列で使っている枠の数（いちばん外の人の枠の番号 + 1）
 */
export function sideSpreadShiftPx(extent: number): number {
  const used = Math.min(4, Math.max(1, extent))
  return (4 - used) * (SLOT_WIDTH_PX + SLOT_GAP_PX) / 2
}

/**
 * 後ろの列のユニットの位置（味方の側の、敵に近い端からの px）。枠と枠の間の真ん中。
 * 前の列と同じ間隔で並ぶので、ユニットどうしの HP バーは重ならない。
 */
export function backRowOffsetPx(gap: number): number {
  const step = SLOT_WIDTH_PX + SLOT_GAP_PX
  return gap * step + step / 2
}

