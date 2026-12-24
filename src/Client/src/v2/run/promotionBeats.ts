// src/Client/src/v2/run/promotionBeats.ts
// サモンカードをめくる拍。ふつうの項目は v1 と同じ長さ（summonReveal.ts）で回し、昇格は短く強く見せる:
// 全部決まって終わったと思った所で一瞬静まり、「昇格！」で一気に開いて、決まっていた項目が続けて書き換わる。
// 決めるのは長さだけ。昇格するか・何が書き換わるかは変えない。純粋関数だけ。
import type { MotionLevel } from '../../presentation'
import { holdAfterApplyMs, rollDurationMs, type RevealBeat } from '../../screens/summonReveal'

/** still = 静まっている間、cue = 「昇格！」を見せる間、rewrite = 1 項目を書き換える間、gap = 次の項目までの間。 */
const PROMOTION_MS: Readonly<Record<MotionLevel, { still: number; cue: number; rewrite: number; gap: number }>> = {
  full: { still: 180, cue: 420, rewrite: 240, gap: 90 },
  reduced: { still: 120, cue: 200, rewrite: 160, gap: 90 },
  off: { still: 0, cue: 0, rewrite: 0, gap: 0 },
}

/** 前の項目が決まってから: そのまま見せる（hold）→ 静まる（still）→ 「昇格！」（cue）→ 回す・書き換える（spin）→ 決まる。 */
export type RevealTiming = { hold: number; still: number; cue: number; spin: number }

/** index 番目の拍の長さ。静まり・合図は、最初に昇格する項目の前だけ（昇格しない時は、どこにも無い）。 */
export function revealTiming(beats: readonly RevealBeat[], index: number, motion: MotionLevel): RevealTiming {
  const { step, promotion } = beats[index]
  const hold = index === 0 ? 0 : holdAfterApplyMs(motion)
  if (!promotion) return { hold, still: 0, cue: 0, spin: rollDurationMs(step.luck, motion) * 0.8 }
  const { still, cue, rewrite, gap } = PROMOTION_MS[motion]
  return beats[index - 1]?.promotion ? { hold: gap, still: 0, cue: 0, spin: rewrite } : { hold, still, cue, spin: rewrite }
}
