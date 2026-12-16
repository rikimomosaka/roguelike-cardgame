import { needsSorting } from '../components/packLayout'
import type { BattleStateDto } from '../api/types'
import type { RunPartyMemberStateDto, RunSnapshotDto } from '../api/types'

type Run = RunSnapshotDto['run']

/** メンバーが 2 人以上のランか。 */
export function isPartyRun(run: Run): boolean {
  return (run.partyMembers?.length ?? 0) > 1
}

export function hostMemberId(run: Run): string {
  return run.hostMemberId ?? run.partyMembers?.[0]?.memberId ?? 'player:0'
}

export function findMember(run: Run, memberId: string): RunPartyMemberStateDto | null {
  return run.partyMembers?.find(member => member.memberId === memberId) ?? null
}

/**
 * 画面が「見ているメンバー」の状態で動くように、そのメンバーのデッキ・HP・報酬などを直下に写した状態を返す。
 * マップ・戦闘・進み具合など全員で共有する物はそのまま。ホスト・1 人のラン・知らないメンバーの時は、元の状態をそのまま返す。
 * （サーバーの直下はいつもホストの写し。ほかのメンバーの操作は `setActiveRunMember` で API に memberId を付ける。）
 */
export function projectSnapshotToMember(snapshot: RunSnapshotDto, memberId: string): RunSnapshotDto {
  const run = snapshot.run
  if (!isPartyRun(run) || memberId === hostMemberId(run)) return snapshot
  const member = findMember(run, memberId)
  if (!member) return snapshot
  return {
    ...snapshot,
    run: {
      ...run,
      characterId: member.characterId,
      currentHp: member.currentHp,
      maxHp: member.maxHp,
      gold: member.gold,
      deck: member.deck,
      backpack: member.backpack,
      relics: member.relics,
      activeReward: member.activeReward,
      activeMerchant: member.activeMerchant,
      activeEvent: member.activeEvent,
      activeRestPending: member.activeRestPending,
      activeRestCompleted: member.activeRestCompleted,
      activeActStartRelicChoice: member.activeActStartRelicChoice,
      restHealPreview: member.restHealPreview,
      heroStats: member.heroStats ?? run.heroStats,
    },
  }
}

function isUnsettled(member: RunPartyMemberStateDto): boolean {
  return needsSorting(member.backpack) || member.activeReward !== null
    || (member.activeEvent !== null && member.activeEvent.chosenIndex === null)
    || (member.activeRestPending && !member.activeRestCompleted)
    || member.activeActStartRelicChoice !== null
}

/**
 * まだ選び終わっていないメンバー（スロット順）。全員が済むまで、次のマスへは進めない。
 * Core の `PartyNodeFlow.UnsettledMemberIds` と同じ決まり: 報酬・まだ選んでいないイベント・まだ選んでいない休憩・
 * 層の最初のレリック。商人（買わずに出られる）と、不在で CPU が代わっている人は数えない。
 */
export function unsettledMemberIds(run: Run): string[] {
  if (!isPartyRun(run)) return []
  return [...(run.partyMembers ?? [])]
    .filter(member => member.controlMode === 'Human' && isUnsettled(member))
    .sort((left, right) => left.slotIndex - right.slotIndex)
    .map(member => member.memberId)
}

/**
 * 今、操作を待っているメンバー（スロット順）。選び残しのうち、投票のイベントでもう票を入れた人を除く
 * （その人は、ほかの人の票を待っているだけ）。
 */
export function membersNeedingAction(run: Run, rewardSeenBy: ReadonlySet<string> = new Set()): string[] {
  return unsettledMemberIds(run).filter(memberId => {
    const member = findMember(run, memberId)!
    const event = member.activeEvent
    const eventOpen = event !== null && event.chosenIndex === null
    const waitingForVotes = eventOpen && event.sharedDecision === true && event.voteIndex != null
    const rewardToSee = member.activeReward !== null && !rewardSeenBy.has(memberId)
    return needsSorting(member.backpack) || rewardToSee
      || (eventOpen && !waitingForVotes)
      || (member.activeRestPending && !member.activeRestCompleted)
      || member.activeActStartRelicChoice !== null
  })
}

/**
 * 次のマスへ進むのを止めているメンバー（スロット順）: イベント・休憩・層の最初のレリックをまだ選んでいない人。
 * 報酬は止めない（1 人のランと同じで、受け取らずに進める。進む時に画面がまとめて閉じる）。
 */
export function membersBlockingMove(run: Run): string[] {
  return unsettledMemberIds(run).filter(memberId => {
    const member = findMember(run, memberId)!
    return needsSorting(member.backpack) || (member.activeEvent !== null && member.activeEvent.chosenIndex === null)
      || (member.activeRestPending && !member.activeRestCompleted)
      || member.activeActStartRelicChoice !== null
  })
}

/** 報酬が残っているメンバー（スロット順。不在の人も含む = 進む時に閉じる相手）。 */
export function membersWithReward(run: Run): string[] {
  if (!isPartyRun(run)) return []
  return [...(run.partyMembers ?? [])]
    .filter(member => member.activeReward !== null)
    .sort((left, right) => left.slotIndex - right.slotIndex)
    .map(member => member.memberId)
}

/** 投票のイベントで票を入れて、ほかの人の票を待っているメンバー（スロット順）。 */
export function membersWaitingForVotes(run: Run): string[] {
  return unsettledMemberIds(run).filter(memberId => {
    const event = findMember(run, memberId)!.activeEvent
    return event !== null && event.chosenIndex === null && event.sharedDecision === true && event.voteIndex != null
  })
}

/** 投票のイベントの様子: 選択肢の番号 → 票を入れたメンバー（スロット順）。 */
export function eventVotesByChoice(run: Run): Record<number, string[]> {
  const votes: Record<number, string[]> = {}
  for (const member of [...(run.partyMembers ?? [])].sort((left, right) => left.slotIndex - right.slotIndex)) {
    const event = member.activeEvent
    if (!event || event.chosenIndex !== null || event.sharedDecision !== true || event.voteIndex == null) continue
    ;(votes[event.voteIndex] ??= []).push(member.memberId)
  }
  return votes
}

/**
 * 戦闘中にマップを覗いた時に上のバーへ出す、見ているメンバーの今の HP・ポーション・レリック。
 * 戦闘の状態の直下は「戦闘で操作していたキャラ」の写しなので、メンバーの参加者から読む。
 * 参加者の記録が無い時（古い状態・1 人の戦闘）は、最初の主人公と直下の物。
 */
export function liveBattleViewOf(
  battle: BattleStateDto | null,
  memberId: string,
): { hp: number; maxHp: number; backpack: import('../api/types').BackpackDto; relics: string[] } | null {
  if (!battle) return null
  const participant = battle.participants?.find(candidate => candidate.participantId === memberId) ?? null
  const hero = battle.allies.find(actor => participant
    ? actor.instanceId === participant.actorInstanceId
    : actor.definitionId === 'hero')
  if (!hero) return null
  return {
    hp: hero.currentHp,
    maxHp: hero.maxHp,
    backpack: participant?.backpack ?? battle.backpack,
    relics: participant?.ownedRelicIds ?? battle.ownedRelicIds,
  }
}
