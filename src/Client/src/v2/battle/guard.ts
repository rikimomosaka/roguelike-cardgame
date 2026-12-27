// src/Client/src/v2/battle/guard.ts
// アタックをブロックで全部防いだ時に出す字（GUARD）と、ジャストガード（JUST GUARD）。
// どちらを出すかを決めるのはエンジン: DealDamage（本人）と CoverBlockSpent（かばう・護衛）に付く blockImpact.kind を、
// screens/battleScreen/attackAnimation.ts の guardResultOf が読む（blockImpact の無い応答は、今までどおり GUARD だけ）。
import type { FloatSpec } from './playback'

export const GUARD_WORD = 'GUARD'
export const JUST_GUARD_WORD = 'JUST GUARD'

/** ジャストガードで増えたゲージを知らせる字。 */
export const gaugeWord = (amount: number): string => `ゲージ +${amount}`

/** 防いだ時に頭の上へ出す字。gauge = ジャストガードで増えたゲージ（増えた時だけ添える。満タンで増えなかった時は、JUST GUARD だけ）。 */
export function guardFloats(actorId: string, just: boolean, gauge = 0): FloatSpec[] {
  if (!just) return [{ actorId, tone: 'guard', text: GUARD_WORD }]
  // 下の段から積まれるので、小さな字（増えたゲージ）を先に置いて、大きな字をその上に出す。
  return [...gauge > 0 ? [{ actorId, tone: 'justGuard', text: gaugeWord(gauge) } satisfies FloatSpec] : [], { actorId, tone: 'justGuard', text: JUST_GUARD_WORD }]
}
