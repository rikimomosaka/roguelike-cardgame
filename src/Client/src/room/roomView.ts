import type { RunPartyMemberStateDto, RunSnapshotDto } from '../api/types'
import { hostMemberId } from '../party/partyView'

/**
 * ルームのラン（番号で集まって、1 人 1 キャラで遊ぶ）の画面が使う、純粋な読み取り。
 * ルームのランでは、見るメンバー = 自分の席に固定する（サーバーも、要求した人の席のメンバーとして扱う）。
 */

type Run = RunSnapshotDto['run']

/** 席ごとの色（スロット順）。票の印・ピン・名前に使う。 */
export const SEAT_COLORS = ['#f1c95b', '#5ecbff', '#8be28b', '#ff9bbd'] as const

export function isRoomRun(run: Run): boolean {
  return !!run.room
}

/** 自分の席のメンバー。ルームのランでなければホスト。 */
export function myMemberId(run: Run): string {
  return run.room?.myMemberId ?? hostMemberId(run)
}

/** 席の名前（アカウント ID）。分からなければメンバー ID。 */
export function seatName(run: Run, memberId: string): string {
  return run.room?.seats.find(seat => seat.memberId === memberId)?.accountId ?? memberId
}

export function seatColor(run: Run, memberId: string): string {
  const slot = run.partyMembers?.find(member => member.memberId === memberId)?.slotIndex ?? 0
  return SEAT_COLORS[((slot % SEAT_COLORS.length) + SEAT_COLORS.length) % SEAT_COLORS.length]
}

/** 自分がホストの席か。 */
export function isRoomHost(run: Run): boolean {
  const room = run.room
  if (!room) return false
  const mine = room.seats.find(seat => seat.memberId === room.myMemberId)
  return !!mine && mine.accountId.toLowerCase() === room.hostAccountId.toLowerCase()
}

/** ホストの席がつながっているか（ルームのランでなければ true）。 */
export function isHostConnected(run: Run): boolean {
  const room = run.room
  if (!room) return true
  const host = room.seats.find(seat => seat.accountId.toLowerCase() === room.hostAccountId.toLowerCase())
  return host?.connected !== false
}

function humansBySlot(run: Run): RunPartyMemberStateDto[] {
  return [...(run.partyMembers ?? [])]
    .filter(member => member.controlMode === 'Human')
    .sort((left, right) => left.slotIndex - right.slotIndex)
}

/** 行き先の票: マス → 票を入れた人（スロット順）。 */
export function destinationVotesByNode(run: Run): Map<number, string[]> {
  const votes = run.room?.destinationVotes ?? {}
  const byNode = new Map<number, string[]>()
  for (const member of [...(run.partyMembers ?? [])].sort((left, right) => left.slotIndex - right.slotIndex)) {
    const nodeId = votes[member.memberId]
    if (nodeId === undefined || nodeId === null) continue
    byNode.set(nodeId, [...(byNode.get(nodeId) ?? []), member.memberId])
  }
  return byNode
}

/** イベント・休憩・層の最初のレリックを、まだ選んでいない（仮の選択も入れていない）か。 */
function hasOpenChoice(member: RunPartyMemberStateDto): boolean {
  const event = member.activeEvent
  return (event !== null && event.chosenIndex === null && event.voteIndex == null)
    || (member.activeRestPending && !member.activeRestCompleted)
    || member.activeActStartRelicChoice !== null
}

/**
 * みんなが待っている相手（スロット順。CPU に替わっている人は入れない）:
 * 選び残しのある人。誰も選び残しが無く、誰かが行き先に票を入れていれば、まだ票を入れていない人。
 */
export function waitingOn(run: Run): string[] {
  if (!run.room) return []
  const humans = humansBySlot(run)
  const choosing = humans.filter(hasOpenChoice).map(member => member.memberId)
  if (choosing.length > 0) return choosing
  const votes = run.room.destinationVotes ?? {}
  if (!humans.some(member => votes[member.memberId] !== undefined)) return []
  return humans.filter(member => votes[member.memberId] === undefined).map(member => member.memberId)
}

/** ホストが切れている時の、ランが終わるまでの残り秒数。期限が無ければ null。 */
export function hostGraceSecondsLeft(run: Run, now: number): number | null {
  const endsAt = run.room?.hostGraceEndsAtUtc
  if (!endsAt) return null
  const end = Date.parse(endsAt)
  if (Number.isNaN(end)) return null
  return Math.max(0, Math.ceil((end - now) / 1000))
}

/** 自分の席が CPU に替わっているか（切断・放置で渡された。戻すと自分の操作に返る）。 */
export function isMyMemberHandedOver(run: Run): boolean {
  if (!run.room) return false
  return run.partyMembers?.find(member => member.memberId === run.room!.myMemberId)?.controlMode === 'Cpu'
}

/** イベントで仮の選択（票）を入れている人: 選択肢の番号 → メンバー（スロット順）。 */
export function roomEventPicksByChoice(run: Run): Record<number, string[]> {
  const picks: Record<number, string[]> = {}
  for (const member of [...(run.partyMembers ?? [])].sort((left, right) => left.slotIndex - right.slotIndex)) {
    const event = member.activeEvent
    if (!event || event.chosenIndex !== null || event.voteIndex == null) continue
    ;(picks[event.voteIndex] ??= []).push(member.memberId)
  }
  return picks
}

/** 残り時間を m:ss にする。 */
export function formatSecondsLeft(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}
