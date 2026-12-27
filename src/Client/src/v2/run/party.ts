// src/Client/src/v2/run/party.ts
// 何人かの旅の読み取り: 今だれを見ているか・次にだれが手を出すか・だれを待っているか・隊の札に何を出すか。純粋関数だけ。
// 決まりそのものは v1 の MapScreen と同じ（party/partyView.ts と room/roomView.ts を、そのまま使う）。
import type { RunPartyMemberStateDto, RunSnapshotDto, RunStateDto } from '../../api/types'
import { needsSorting } from '../../components/packLayout'
import {
  eventVotesByChoice, findMember, hostMemberId, isPartyRun, membersBlockingMove, membersNeedingAction, membersWaitingForVotes, membersWithReward,
} from '../../party/partyView'
import type { RoomConnectionState } from '../../room/roomConnection'
import {
  destinationVotesByNode, formatSecondsLeft, hostGraceSecondsLeft, isHostConnected, isMyMemberHandedOver, myMemberId, roomEventPicksByChoice, seatColor, seatName, waitingOn,
} from '../../room/roomView'
import { hasUnclaimedReward } from '../../screens/rewardPresentation'
import type { SeatChip, SeatMark } from '../ui/PartyStrip'
import type { Dismissed } from './runLogic'

/** 人ごとの、一度閉じた窓。 */
export type DismissedBy = Readonly<Record<string, Dismissed>>
/** 主人公の名前（キャラクターの ID → 名前）。 */
export type HeroNames = Readonly<Record<string, string>>

// ---------------------------------------------------------------- だれか

/** 見ている人: ルームでは自分の席。1 人で何人も動かす旅では、選んだ人（選んでいなければ先頭の人）。 */
export function viewerOf(run: RunStateDto, picked: string | null): string {
  if (run.room) return myMemberId(run)
  return picked !== null && findMember(run, picked) ? picked : hostMemberId(run)
}

/** 呼び方: ルームでは席の名前、1 人で何人も動かす旅では主人公の名前。 */
export function memberName(run: RunStateDto, id: string, heroes: HeroNames): string {
  if (run.room) return seatName(run, id)
  const characterId = findMember(run, id)?.characterId
  return (characterId && heroes[characterId]) || characterId || id
}
const namesOf = (run: RunStateDto, ids: readonly string[], heroes: HeroNames) => ids.map(id => memberName(run, id, heroes)).join('・')

const bySlot = (run: RunStateDto) => [...run.partyMembers ?? []].sort((a, b) => a.slotIndex - b.slotIndex)

/** 地図をいっしょに歩く人たち（見ている人が先頭）。 */
export const walkers = (run: RunStateDto, viewed: string): { id: string; characterId: string }[] =>
  bySlot(run).sort((a, b) => Number(b.memberId === viewed) - Number(a.memberId === viewed)).map(({ memberId, characterId }) => ({ id: memberId, characterId }))

/** 同じ旅の、より前の状態か（ルームでは、返事と知らせの順が入れ替わることがある）。 */
export const isOlder = (one: RunSnapshotDto, other: RunSnapshotDto): boolean => one.run.savedAtUtc < other.run.savedAtUtc

// ---------------------------------------------------------------- 次にだれが手を出すか

/** イベントで、カードやレリックを選び終えていない（結果が出ていても、選ぶまで先へ進めない）。 */
const selecting = ({ activeEvent, controlMode }: RunPartyMemberStateDto): boolean =>
  controlMode === 'Human' && !!(activeEvent?.pendingCardSelection || activeEvent?.pendingRelicSelection)

function withSelecting(run: RunStateDto, ids: readonly string[]): string[] {
  if (!isPartyRun(run)) return []
  return bySlot(run).filter(member => ids.includes(member.memberId) || selecting(member)).map(member => member.memberId)
}

/** まだ手を出す物がある人（並びの順）。報酬は、その人の窓を一度閉じるまで。 */
export const stillToAct = (run: RunStateDto, dismissals: DismissedBy): string[] =>
  withSelecting(run, membersNeedingAction(run, new Set(Object.keys(dismissals).filter(id => dismissals[id].reward))))

/** この人たちが選び終えるまで、行き先を選べない（1 人で何人も動かす旅。ルームでは、自分の分だけを見る）。 */
export const holdingUp = (run: RunStateDto): string[] => withSelecting(run, membersBlockingMove(run))

/** 見ている人の用が済んだ後に、見せる人。見ている人にまだ用がある時・だれも残っていない時は null。 */
export function nextInLine(run: RunStateDto, dismissals: DismissedBy, viewed: string): string | null {
  const waiting = stillToAct(run, dismissals)
  return waiting.includes(viewed) ? null : waiting[0] ?? null
}

/** 票を入れて、ほかの人の票を待っている（場面を開いたまま、次の人へ替わってよい）。 */
export const hasVoted = (run: RunStateDto, viewed: string): boolean => membersWaitingForVotes(run).includes(viewed)

// ---------------------------------------------------------------- 票

export type Voter = { id: string; name: string; characterId: string; color?: string }

const voterOf = (run: RunStateDto, heroes: HeroNames) => (id: string): Voter => ({
  id, name: memberName(run, id, heroes), characterId: findMember(run, id)?.characterId ?? 'default', ...run.room && { color: seatColor(run, id) },
})

/** 行き先の票（ルーム）: マス → 入れた人。 */
export const nodeVoters = (run: RunStateDto, heroes: HeroNames): ReadonlyMap<number, readonly Voter[]> =>
  new Map([...destinationVotesByNode(run)].map(([nodeId, ids]) => [nodeId, ids.map(voterOf(run, heroes))]))

/** 全員の票が入ったのに、行き先が分かれている。 */
export function votesSplit(run: RunStateDto): boolean {
  const votes = run.room?.destinationVotes ?? {}
  const humans = bySlot(run).filter(member => member.controlMode === 'Human')
  return humans.every(member => votes[member.memberId] !== undefined) && new Set(humans.map(member => votes[member.memberId])).size > 1
}

export type EventVotes = {
  /** 選択肢の番号 → 選んだ人。 */
  byChoice: Readonly<Record<number, readonly Voter[]>>
  /** 見ている人が選んだ物（決まるまでは、選び直せる）。 */
  mine: number | null
  /** 全員で 1 つの答えにそろえるイベントか（そうでなければ、ルームで全員がそろって決まるのを待っている）。 */
  shared: boolean
}

/** 決まる前のイベントの票。各自がその場で決めるイベント（1 人で何人も動かす旅の、ふつうのイベント）では null。 */
export function eventVotes(run: RunStateDto, viewed: string, heroes: HeroNames): EventVotes | null {
  const event = isPartyRun(run) ? findMember(run, viewed)?.activeEvent : null
  if (!event || event.chosenIndex !== null) return null
  const shared = event.sharedDecision === true
  if (!run.room && !shared) return null
  const picks = run.room ? roomEventPicksByChoice(run) : eventVotesByChoice(run)
  return {
    byChoice: Object.fromEntries(Object.entries(picks).map(([index, ids]) => [index, ids.map(voterOf(run, heroes))])), mine: event.voteIndex ?? null, shared,
  }
}

// ---------------------------------------------------------------- 隊の札

/** 残っている用を表す字。 */
function chore(member: RunPartyMemberStateDto): string {
  if (needsSorting(member.backpack)) return '要整理'
  const event = member.activeEvent
  const choosing = selecting(member) || (event !== null && event.chosenIndex === null && event.voteIndex == null)
    || (member.activeRestPending && !member.activeRestCompleted) || member.activeActStartRelicChoice !== null
  return !choosing && member.activeReward ? '未受取' : '未選択'
}

/** ルームで、みんなが待っている人。ボスの報酬は、全員が閉じるまで次の層へ進まない。 */
function awaited(run: RunStateDto): string[] {
  const waiting = waitingOn(run)
  if (waiting.length > 0) return waiting
  return bySlot(run).filter(member => member.controlMode === 'Human' && member.activeReward?.isBossReward).map(member => member.memberId)
}

type RoadView = {
  heroes: HeroNames
  viewed: string
  dismissals: DismissedBy
  /** 今は、見る人を替えられない（歩いている間など）。 */
  locked: boolean
  /** ルーム: 通信が切れている人。 */
  away: ReadonlySet<string>
}

/** 地図と場面の上に出す、隊の札（1 人の旅では出さない）。戦いの間の札は battle/seats.ts。 */
export function roadSeats(run: RunStateDto, { heroes, viewed, dismissals, locked, away }: RoadView): SeatChip[] {
  if (!isPartyRun(run)) return []
  const room = !!run.room
  const acting = new Set(room ? awaited(run) : stillToAct(run, dismissals))
  const voted = new Set(room ? Object.keys(run.room?.destinationVotes ?? {}) : membersWaitingForVotes(run))
  return bySlot(run).map((member): SeatChip => {
    const id = member.memberId
    const marks: SeatMark[] = []
    if (member.controlMode === 'Cpu') marks.push({ text: 'CPU', tone: 'cpu' })
    else if (acting.has(id)) marks.push({ text: chore(member), tone: 'todo' })
    else if (voted.has(id) || (room && member.activeEvent?.chosenIndex === null && member.activeEvent.voteIndex != null)) marks.push({ text: '投票済み', tone: 'wait' })
    // 窓を閉じたまま残っている報酬。行き先を選ぶと失うので、だれの分かが分かるようにする。
    else if (!room && hasUnclaimedReward(member.activeReward)) marks.push({ text: '未受取', tone: 'wait' })
    else if (acting.size > 0) marks.push({ text: '済み', tone: 'done' })
    if (!room && id !== viewed && member.activeMerchant && !dismissals[id]?.merchant) marks.push({ text: '買い物', tone: 'wait' })
    if (away.has(id)) marks.push({ text: '切断中', tone: 'away' })
    const character = heroes[member.characterId] || member.characterId
    const chip = { id, characterId: member.characterId, hp: { current: member.currentHp, max: member.maxHp }, marks }
    if (!room) return { ...chip, name: character, pressed: id === viewed, disabled: locked, label: `${character} を操作する` }
    const [name, mine] = [seatName(run, id), id === viewed]
    return { ...chip, name, mine, color: seatColor(run, id), label: `${name}（${mine ? 'あなた・' : ''}${character}）の様子を見る` }
  })
}

// ---------------------------------------------------------------- 案内

/** 地図の下に出す案内。決まった文（次の行き先を選ぶ、など）で足りる時は null。 */
export function roadHint(run: RunStateDto, viewed: string, heroes: HeroNames, tradeTime = 0): { text: string; warn?: boolean } | null {
  if (run.room && run.room.destinationVotes[viewed] !== undefined) {
    return votesSplit(run) ? { text: '票が分かれています。同じマスにそろうと進みます', warn: true } : { text: '同じマスをもう一度選ぶと、票を取り消せます' }
  }
  if (run.partyMembers?.some(m => m.memberId !== viewed &&
    m.activeMerchant?.trades?.some(t => (!t.recipientId || t.recipientId === viewed) && Date.parse(t.expiresAt) > tradeTime)))
    return { text: '味方から取引の申し出があります。商人に戻ると確認できます' }
  if (run.room) {
    return hasUnclaimedReward(findMember(run, viewed)?.activeReward ?? null)
      ? { text: '投票すると、自分の未受取の報酬を失います（取り消しても戻りません）', warn: true } : null
  }
  if (!isPartyRun(run)) return null
  const holding = holdingUp(run).filter(id => id !== viewed)
  if (holding.length > 0) return { text: `${namesOf(run, holding, heroes)}が、まだ選び終えていません` }
  return membersWithReward(run).some(id => hasUnclaimedReward(findMember(run, id)?.activeReward ?? null))
    ? { text: '行き先を選ぶと、全員の未受取の報酬を失います', warn: true } : null
}

/** ルームの困り事: 自分の通信・ホストの通信・自分のキャラが CPU に替わっている。戦いの間も出す。 */
export function roomTrouble(run: RunStateDto, link: RoomConnectionState, now: number): string | null {
  if (!run.room) return null
  if (link === 'reconnecting' || link === 'disconnected') return 'サーバーへ再接続中…'
  if (!isHostConnected(run)) {
    const left = hostGraceSecondsLeft(run, now)
    if (left === null) return 'ホストの接続を待っています'
    return left > 0 ? `ホストの接続を待っています（残り ${formatSecondsLeft(left)}）` : 'ホストが戻る期限を過ぎました。確認しています…'
  }
  return isMyMemberHandedOver(run) ? 'あなたのキャラは CPU が操作中です' : null
}

/** ルームで、だれを待っているか（自分に用が残っている間は出さない）。 */
export function roomWaiting(run: RunStateDto): string | null {
  if (!run.room) return null
  const waiting = awaited(run)
  return waiting.length === 0 || waiting.includes(myMemberId(run)) ? null : `${namesOf(run, waiting, {})} を待っています`
}
