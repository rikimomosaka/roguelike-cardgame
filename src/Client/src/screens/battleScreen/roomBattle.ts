import type { BattleParticipantDto, BattleReplayEntryDto, BattleStateDto } from '../../api/types'

/**
 * ルームのランの戦闘で、ほかの人の行動の記録をどう扱うかを決める純粋な部分。
 * 画面は「知らせ（BattleChanged）→ 見た番号より後の記録を取る → 流す → 状態を合わせる」の順に動く。
 */

/** 自分が受けた物（ほかの人のカード・ポーション・戦技）。 */
export type ReceivedAction = {
  sourceMemberId: string
  kind: 'card' | 'potion' | 'skill'
  id: string
  name: string
}

/** 見た番号より新しい番号が届いた時だけ、取りに行く範囲を返す。 */
export function pendingRemoteSequences(lastSeen: number, lastSequence: number): { afterSequence: number } | null {
  return lastSequence > lastSeen ? { afterSequence: lastSeen } : null
}

/**
 * 自分が送った命令から生まれた記録か（応答で既に演出しているので、流さない）。
 * サーバーは 1 つの命令から「命令ID:resolution」のような記録も作るので、前半が同じ物も自分の分。
 * 自分の席のキャラを CPU が動かした分は、自分の命令ではないので入らない。
 */
export function isOwnEntry(entry: BattleReplayEntryDto, ownCommandIds: ReadonlySet<string>): boolean {
  if (ownCommandIds.has(entry.commandId)) return true
  for (const id of ownCommandIds) {
    if (entry.commandId.startsWith(`${id}:`)) return true
  }
  return false
}

function participantOf(state: BattleStateDto | null | undefined, participantId: string | null): BattleParticipantDto | null {
  if (!state || !participantId) return null
  return (state.participants ?? []).find(participant => participant.participantId === participantId) ?? null
}

/**
 * AUTO で CPU が使ったカードの記録か。サーバーは、その命令から生まれた CPU の行動に
 * 「{命令}:auto:pre-ready:cpu:N」の命令 ID を付ける（BattleController.AutoPlayCommandMarker）。
 */
export function isAutoPlayEntry(entry: BattleReplayEntryDto): boolean {
  return entry.commandId.includes(':auto:pre-ready:')
}

/** ほかの人（人間が操作している主人公）がその場で使った、カード・ポーション・戦技の記録か。AUTO で CPU に使わせた分も入る。 */
export function isOtherPlayersAction(entry: BattleReplayEntryDto, myMemberId: string): boolean {
  if (!entry.participantId || entry.participantId === myMemberId) return false
  if (!entry.card && !entry.ability) return false
  // AUTO の間、その参加者は CPU の扱いになっている。その場で使ったカードなので、流す。
  if (isAutoPlayEntry(entry)) return true
  // CPU・敵がターンの始めに決めた計画は、解決の記録の中で実行される。
  const user = participantOf(entry.stateBefore, entry.participantId)
  return !!user && user.controllerKind === 'Human'
}

/** この記録を、今の画面で演出として流すか。自分の操作の分と、計画だけの記録は流さない。 */
export function shouldPlayRemoteEntry(
  entry: BattleReplayEntryDto,
  myMemberId: string,
  ownCommandIds: ReadonlySet<string>,
): boolean {
  if (isOwnEntry(entry, ownCommandIds)) return false
  if (entry.isResolution || entry.viewKind === 'resolution') return true
  return isOtherPlayersAction(entry, myMemberId)
}

/**
 * これから流す記録を、自分の操作で打ち切ってよいか。
 * ほかの人のカード・ポーション・戦技だけなら、サーバーはまだ自分の操作を待っているので、打ち切って操作を先に通せる。
 * ターンの解決が混ざっていたら、サーバーはもう先へ進んでいる（今の画面の操作は通らない）ので、最後まで流す。
 */
export function canInterruptRemotePlayback(
  entries: readonly BattleReplayEntryDto[],
  myMemberId: string,
): boolean {
  return entries.length > 0 && entries.every(entry =>
    !entry.isResolution && entry.viewKind !== 'resolution' && isOtherPlayersAction(entry, myMemberId))
}

/** 自分の主人公と、自分の召喚のキャラ ID。 */
export function myActorIds(state: BattleStateDto, myMemberId: string): string[] {
  const me = participantOf(state, myMemberId)
  if (!me) return []
  return (state.participants ?? [])
    .filter(participant => participant.ownerPlayerSlot === me.ownerPlayerSlot)
    .map(participant => participant.actorInstanceId)
}

function actorChanged(before: BattleStateDto, after: BattleStateDto, actorId: string): boolean {
  const find = (state: BattleStateDto) =>
    [...state.allies, ...state.enemies].find(actor => actor.instanceId === actorId)
  const a = find(before)
  const b = find(after)
  if (!a || !b) return !!a !== !!b
  return a.currentHp !== b.currentHp
    || a.blockDisplay !== b.blockDisplay
    || a.nextAttackBlockLimit !== b.nextAttackBlockLimit
    || a.blockReserve !== b.blockReserve
    || a.preserveBlockThisTurn !== b.preserveBlockThisTurn
    || JSON.stringify(a.statuses ?? {}) !== JSON.stringify(b.statuses ?? {})
}

function participantChanged(before: BattleStateDto, after: BattleStateDto, actorId: string): boolean {
  const find = (state: BattleStateDto) =>
    (state.participants ?? []).find(participant => participant.actorInstanceId === actorId)
  const a = find(before)
  const b = find(after)
  if (!a || !b) return false
  return a.hand.length !== b.hand.length || a.energy !== b.energy
}

/**
 * ほかの人の記録が自分のキャラに効いたなら、使った人と物を返す。
 * 対象に自分のキャラが入っている時と、対象に無くても自分のキャラの HP・ブロック・状態・手札の枚数・エナジーが変わった時。
 */
export function receivedFrom(
  entry: BattleReplayEntryDto,
  before: BattleStateDto | null | undefined,
  after: BattleStateDto | null | undefined,
  mine: readonly string[],
): ReceivedAction | null {
  if (!entry.participantId) return null
  const what: Omit<ReceivedAction, 'sourceMemberId'> | null = entry.card
    ? { kind: 'card', id: entry.card.definitionId, name: entry.card.displayName }
    : entry.ability
      ? {
          kind: entry.ability.kind === 'potion' ? 'potion' : 'skill',
          id: entry.ability.definitionId,
          name: entry.ability.displayName,
        }
      : null
  if (!what) return null
  const targeted = entry.targetActorInstanceIds.some(id => mine.includes(id))
    || entry.effects.some(effect => !!effect.targetActorInstanceId && mine.includes(effect.targetActorInstanceId))
  const changed = !!before && !!after
    && mine.some(id => actorChanged(before, after, id) || participantChanged(before, after, id))
  if (!targeted && !changed) return null
  return { sourceMemberId: entry.participantId, ...what }
}

/**
 * 取り直した状態と手元の状態のうち、新しい方。
 * 自分の命令の返事の方が先に進んでいる時に、古い取り直しで巻き戻さないため。
 */
export function mergeRemoteState(current: BattleStateDto | null, fetched: BattleStateDto): BattleStateDto {
  if (!current) return fetched
  return (fetched.actionRevision ?? 0) >= (current.actionRevision ?? 0) ? fetched : current
}
