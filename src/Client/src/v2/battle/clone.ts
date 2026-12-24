// src/Client/src/v2/battle/clone.ts
// 残光の分身（セラだけ）。残光の間、本人は静の時と同じく目を閉じて動かず、1 体だけの分身が、攻撃を受ける相手のすぐ左で斬る。
// 相手は、受け取った記録で実際に当たった人（画面では決め直さない）。本人の位相・能力・押せる所は変えない。
import type { BattleStateDto } from '../../api/types'
import { findParticipantForActor } from '../../screens/battleScreen/participantPresentation'
import type { Place } from './places'

export type Clone = {
  key: number
  /** 本人。 */
  actorId: string
  /** すぐ左に立っている相手と、その前にいた相手。null = まだ誰の所へも行っていない（本人の一歩前）。 */
  aimId: string | null
  fromId: string | null
  /** 残光が終わって、光の粒に散るところ。 */
  leaving: boolean
}

/** 分身が散って消えるまで。 */
export const CLONE_LEAVE_MS = 480

const CLONED: ReadonlySet<string> = new Set(['default'])
/** 相手の体との間と、誰の所へも行かない時の一歩（本人の体の幅の割合）。 */
const GAP = 4
const STEP = 0.72

export const hasClone = (state: BattleStateDto, actorId: string): boolean => CLONED.has(findParticipantForActor(state, actorId)?.characterId ?? '')

/** 分身が向かう相手。今の相手がこの一撃も受けているなら動かず、そうでなければ、最初に受けた人の所へ行く。 */
export const nextAim = (hitIds: readonly string[], current: string | null): string | null =>
  current !== null && hitIds.includes(current) ? current : hitIds[0] ?? current

/** 分身の足元。 */
export function cloneSpot(home: Place, target: Place | undefined): { x: number; ground: number } {
  return target
    ? { x: target.bodyX - target.bodyWidth / 2 - home.bodyWidth / 2 - GAP, ground: target.ground }
    : { x: home.x + home.bodyWidth * STEP, ground: home.ground }
}
