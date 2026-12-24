// src/Client/src/v2/battle/deeds.ts
// 行動の記録（サーバーに残っている、確定済みの行動）を、1 人分ずつ、使った順に並べる。
// カードの途中で選んだ物などの続きは、元の行動にまとめる。READY とターンの解決は入れない（解決で起きた事は「前のターン」で見る）。純粋関数だけ。
import type { BattleReplayEntryDto, BattleStateDto } from '../../api/types'
import type { IntentIconId } from '../../presentation/assets'

export type DeedKind = 'card' | 'potion' | 'tactical' | 'ultimate' | 'received'
export type Deed = {
  kind: DeedKind
  name: string
  /** 効果の文（使った時の数）。 */
  text: string
  /** 元の記録と、その続き。この順に見せ直す。 */
  entries: readonly [BattleReplayEntryDto, ...BattleReplayEntryDto[]]
}
/** 行動した人。 */
export type Doer = { participantId: string; actorInstanceId: string }

export const DEED_NAME: Readonly<Record<DeedKind, string>> = { card: 'カード', potion: 'ポーション', tactical: '戦技', ultimate: '奥義', received: '受けた効果' }

function started({ kind, card, ability, note }: BattleReplayEntryDto): Omit<Deed, 'entries'> | null {
  if (kind === 'playCard' && card) return { kind: 'card', name: `${card.displayName}${card.isUpgraded ? '+' : ''}`, text: card.description }
  const how: DeedKind | null = kind === 'usePotion' ? 'potion' : kind !== 'useCharacterSkill' ? null : (ability?.definitionId ?? note) === 'ultimate' ? 'ultimate' : 'tactical'
  return how && { kind: how, name: ability?.displayName ?? DEED_NAME[how], text: ability?.description ?? '' }
}

/** 記録から、その人の行動と、その人がほかの人から受けた効果を、起きた順に。 */
export function deedsOf(records: readonly BattleReplayEntryDto[], { participantId }: Doer): Deed[] {
  const deeds: Deed[] = []
  for (const entry of [...records].sort((a, b) => a.sequence - b.sequence)) {
    if (!entry.stateBefore || !entry.stateAfter || entry.isResolution) continue
    if (entry.viewKind === 'externalEffect') {
      deeds.push({ kind: 'received', name: entry.source?.actionDisplayName ?? DEED_NAME.received, text: '', entries: [entry] })
      continue
    }
    if (entry.viewKind !== 'action' || entry.participantId !== participantId) continue
    const deed = started(entry)
    if (deed) deeds.push({ ...deed, entries: [entry] })
    else if (entry.kind === 'resolveCardChoice') {
      const at = deeds.findLastIndex(({ kind }) => kind !== 'received')
      if (at >= 0) deeds[at] = { ...deeds[at], entries: [...deeds[at].entries, entry] }
    }
  }
  return deeds
}

/** at 件まで見せた時の戦場（0 = 最初の行動の前）。 */
export function stateAt(deeds: readonly Deed[], at: number): BattleStateDto | null {
  const deed = deeds[Math.max(0, at - 1)]
  if (!deed) return null
  return (at <= 0 ? deed.entries[0].stateBefore : deed.entries.at(-1)?.stateAfter) ?? null
}

/** 絵の無いカード（敵や、呼んだ仲間の物）の印。攻撃とブロックは予告と同じ印、ほかは、相手に掛けるか、味方に掛けるか。 */
export function deedIcon({ card, intents, targetActorInstanceIds, actorInstanceId, stateBefore }: BattleReplayEntryDto): IntentIconId {
  const attack = intents.find(({ kind }) => kind === 'attack')
  if (attack) return attack.scope === 'all' ? 'attack_all' : attack.scope === 'random' ? 'attack_random' : 'attack'
  if (intents.some(({ kind }) => kind === 'block')) return 'block'
  if (card?.cardType.toLowerCase() === 'attack') return 'attack'
  const foe = (id: string | null) => stateBefore?.enemies.some(({ instanceId }) => instanceId === id) === true
  return targetActorInstanceIds.some(id => foe(id) !== foe(actorInstanceId)) ? 'debuff' : 'buff'
}
