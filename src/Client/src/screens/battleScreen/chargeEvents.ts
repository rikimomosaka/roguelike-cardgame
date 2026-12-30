// src/Client/src/screens/battleScreen/chargeEvents.ts
// 帯電の増減は、出来事の並びには入らず、戦闘の状態の chargeEvents（累積の履歴）で届く（2026-12-31〜）。
// 画面の拍と記録は出来事で流すので、前に見た状態との差分を、表示だけの出来事（ChargeGained など）に直して足す。
// ゲームの計算はしない: 数はすべてサーバーの履歴のまま。落雷のダメージ自体は DealDamage で届くので、ここでは作らない。
import type { BattleEventDto, BattleStateDto, ChargeEventDto } from '../../api/types'

/** 落雷のダメージか。サーバーは damageType = Environment、由来の定義 ID と書き付けが lightning で送る。 */
export const isLightning = (event: Pick<BattleEventDto, 'kind' | 'damageType' | 'note' | 'source' | 'causeChain'>): boolean =>
  event.kind === 'DealDamage' && (event.damageType === 'Lightning' || event.note === 'lightning'
    || event.source?.definitionId === 'lightning' || event.source?.kind === 'Field'
    || event.causeChain?.some(frame => frame.cause === 'lightning' || frame.damageType === 'Lightning') === true)

const sourceOf = (kind: string, definitionId: string | null, actorId: string) => ({
  kind, ownerSlot: null, ownerInstanceId: null, actorInstanceId: actorId, definitionId, instanceId: null, moveId: null, effectIndex: null, scope: null,
})

function toEvent(entry: ChargeEventDto): BattleEventDto | null {
  const base = {
    order: entry.sequence, casterInstanceId: entry.actorId, targetInstanceId: entry.actorId,
    cardId: null, blockedAmount: null, hitIndex: null,
  }
  switch (entry.kind) {
    case 'rain':
      return entry.amount > 0 ? { ...base, kind: 'ChargeGained', amount: entry.amount, note: null, source: sourceOf('Field', 'thunderstorm', entry.actorId) } : null
    case 'relic':
      return entry.amount > 0 ? { ...base, kind: 'ChargeGained', amount: entry.amount, note: 'relic:lightning_rod', source: sourceOf('RelicEffect', 'lightning_rod', entry.actorId) } : null
    case 'store':
      return entry.amount > 0 ? { ...base, kind: 'ChargeGained', amount: entry.amount, note: null, source: sourceOf('CardEffect', null, entry.actorId) } : null
    case 'inscribedStore':
      return entry.amount > 0 ? { ...base, kind: 'ChargeGained', amount: entry.amount, note: 'engraved', source: sourceOf('CardEffect', null, entry.actorId) } : null
    case 'discharge':
      return entry.amount < 0 ? { ...base, kind: 'ChargeSpent', amount: -entry.amount, note: null, source: null } : null
    case 'clear':
      return entry.amount < 0 ? { ...base, kind: 'ChargeSpent', amount: -entry.amount, note: 'clear', source: null } : null
    case 'insufficient':
      return entry.amount > 0 ? { ...base, kind: 'ChargeSpent', amount: 0, note: `short:${entry.amount}`, source: null } : null
    case 'inscribe':
      return entry.amount > 0 ? { ...base, kind: 'ChargeEngraved', amount: entry.amount, note: null, source: null } : null
    default:
      return null
  }
}

/** 履歴の最後の番号（無ければ -1）。同じ戦闘で再受信した番号を、もう一度流さないために使う。 */
export const chargeSequenceOf = (state: Pick<BattleStateDto, 'chargeEvents'> | null | undefined): number =>
  (state?.chargeEvents ?? []).reduce((most, entry) => Math.max(most, entry.sequence), -1)

/** seen より後の履歴を、表示だけの出来事に直す（履歴の順）。 */
export function chargeEventsAfter(state: Pick<BattleStateDto, 'chargeEvents'> | null | undefined, seen: number): BattleEventDto[] {
  return (state?.chargeEvents ?? [])
    .filter(entry => entry.sequence > seen)
    .sort((a, b) => a.sequence - b.sequence)
    .flatMap(entry => toEvent(entry) ?? [])
}

/** 前の状態から後の状態までに起きた帯電の増減（表示だけの出来事）。 */
export const chargeEventsBetween = (
  before: Pick<BattleStateDto, 'chargeEvents'> | null | undefined,
  after: Pick<BattleStateDto, 'chargeEvents'> | null | undefined,
): BattleEventDto[] => chargeEventsAfter(after, chargeSequenceOf(before))
