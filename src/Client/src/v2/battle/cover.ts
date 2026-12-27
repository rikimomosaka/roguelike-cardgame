// src/Client/src/v2/battle/cover.ts
// かばう（ガーディアンのクラス特性）の「誰が、誰をかばっているか」の読み取り。純粋関数だけ。
// かばう相手は、ガーディアンを動かす人が「今、選択状態にしている味方」（足元に魔法陣が出ている人）。専用のボタンは無い（2026-12-27 改訂）。
// 自分自身か、ほかのガーディアンを選んでいる間は、誰もかばわない（印も出さない）。
//
// 読む所（エンジン側に期待している事は、docs/current-ui-v2-spec.md の「かばう」）:
//   ・手動の席: その席の選択中の味方。動かしている席は直下の targetAllyIndex（押した時に、返事を待たずに変わる）、
//     ほかの席は participants[].targetAllyIndex（その人が選び直すたびに、サーバーから届く）。
//   ・CPU が動かす席: participants[].guardTargetInstanceId（エンジンが決めた相手）。届いていなければ、その席の選択中の味方。
//   ・ターンの解決を流している間の画面は、READY の時の席の中身のまま（playback.ts の applyChange は、ターンが替わるまで participants を変えない）。
//     だから、最後に選んでいた味方の印が、敵の攻撃が終わるまで出続ける。
// ジャストガード・ガードの判定（guard.ts）とは別の話。
import type { CharacterCatalog } from '../../api/catalog'
import type { BattleParticipantDto, BattleStateDto, CombatActorDto } from '../../api/types'
import { findPrimaryParticipant } from '../../screens/battleScreen/participantPresentation'

/** かばっている 1 組。seatId = かばう側の席、characterId = かばう側の顔。 */
export type CoverLink = { seatId: string; guardianId: string; characterId: string; targetId: string }

const standing = (state: BattleStateDto, id: string): CombatActorDto | undefined =>
  state.allies.find(actor => actor.instanceId === id && actor.currentHp > 0)

/** その席が、ガーディアンか。 */
export const isGuardianSeat = (seat: Pick<BattleParticipantDto, 'characterId'> | null | undefined, characters: CharacterCatalog | null | undefined): boolean =>
  !!seat && characters?.[seat.characterId]?.characterClass === 'Guardian'

/** その席が選択状態にしている味方（allies の番号から引く）。動かしている席は、直下の物が新しい。 */
function selectedAlly(state: BattleStateDto, seat: BattleParticipantDto, primaryId: string | undefined): string | null {
  const index = seat.participantId === primaryId ? state.targetAllyIndex : seat.targetAllyIndex
  return index === null || index === undefined ? null : state.allies[index]?.instanceId ?? null
}

/**
 * 今かばっている組（かばう側も相手も、場にいて倒れていない物だけ）。席の順。
 * 相手が自分自身・ほかのガーディアンの時は、組にならない。どの人の画面でも、同じ状態からは同じ組になる。
 */
export function coverLinks(state: BattleStateDto, characters: CharacterCatalog | null | undefined): CoverLink[] {
  const seats = state.participants ?? []
  const guardians = new Set(seats.filter(seat => isGuardianSeat(seat, characters)).map(seat => seat.actorInstanceId))
  if (guardians.size === 0) return []
  const primaryId = findPrimaryParticipant(state)?.participantId
  return seats.flatMap((seat): CoverLink[] => {
    if (!guardians.has(seat.actorInstanceId) || !standing(state, seat.actorInstanceId)) return []
    const selected = selectedAlly(state, seat, primaryId)
    const targetId = seat.controllerKind === 'Cpu' ? seat.guardTargetInstanceId ?? selected : selected
    if (!targetId || guardians.has(targetId) || !standing(state, targetId)) return []
    return [{ seatId: seat.participantId, guardianId: seat.actorInstanceId, characterId: seat.characterId, targetId }]
  })
}

/** かばわれている人ごとに、かばっている組をまとめる（顔を並べる順は、席の順）。 */
export function coversByTarget(links: readonly CoverLink[]): Map<string, CoverLink[]> {
  const groups = new Map<string, CoverLink[]>()
  for (const link of links) groups.set(link.targetId, [...groups.get(link.targetId) ?? [], link])
  return groups
}

/** かばわれている 1 人に出す印の中身（CoverMarks.tsx が描く）。 */
export type CoverBadge = {
  /** かばっているガーディアン（席の順）。 */
  faces: readonly { seatId: string; characterId: string }[]
  /** 読み上げと説明の 1 行目（「ミレイユがセラをかばっている」）。 */
  says: string
  /** クラス特性の名前と文（かばう側のキャラクターの物。ガーディアンはみな同じ）。 */
  traitName: string | null
  traitText: string | null
}

/** 印を出す相手の、名前と倒れているか（places.ts の ActorView の一部）。 */
type CoverActor = { id: string; dead: boolean; demo: { name: string; charName?: string | null } }

/** かばわれている人ごとの印。倒れた人には出さない。 */
export function coverBadges(links: readonly CoverLink[], views: readonly CoverActor[], characters: CharacterCatalog | null | undefined): Map<string, CoverBadge> {
  const badges = new Map<string, CoverBadge>()
  if (links.length === 0) return badges
  const nameOf = (actorId: string) => {
    const view = views.find(entry => entry.id === actorId)
    return view?.demo.charName ?? view?.demo.name ?? actorId
  }
  for (const [targetId, group] of coversByTarget(links)) {
    const view = views.find(entry => entry.id === targetId)
    if (!view || view.dead) continue
    const owner = characters?.[group[0].characterId]
    badges.set(targetId, {
      faces: group.map(({ seatId, characterId }) => ({ seatId, characterId })),
      says: `${group.map(link => nameOf(link.guardianId)).join('・')}が${nameOf(targetId)}をかばっている`,
      traitName: owner?.classTraitName ?? null,
      traitText: owner?.classTraitEffects ?? null,
    })
  }
  return badges
}

/** 中身が同じ印か（状態が届くたびに作り直すので、Actor を描き直さないように中身で比べる）。 */
export const sameBadge = (a: CoverBadge | null | undefined, b: CoverBadge | null | undefined): boolean =>
  a === b || (!!a && !!b && a.says === b.says && a.traitName === b.traitName && a.traitText === b.traitText
    && a.faces.length === b.faces.length && a.faces.every((face, index) => face.seatId === b.faces[index].seatId && face.characterId === b.faces[index].characterId))
