// src/Client/src/v2/run/packShow.ts
// カードパックを開けて、裏向きに出てきた札を 1 枚ずつめくる時の、見せ方の決まり（出すのは CardPack.tsx・CardDeal.tsx）。
// 決めるのは見せ方だけ。どのカードが出るか・レアリティ・並びは、サーバーから届いた候補のまま変えない。純粋関数だけ。
import type { MotionLevel } from '../../presentation'
import type { Luck } from '../fx/luck'
import { steadyPick } from './steady'

/** back = 裏向き、hold = 裏と表の間で止まって、光をためている、face = 表。 */
export type DealFace = 'back' | 'hold' | 'face'

/** 裏のままの札の見せ方: plain = 何も無い、aura = 裏のうちから光が立つ、burst = 何も無いのに、めくる途中で光があふれる。 */
export type Omen = 'plain' | 'aura' | 'burst'

/**
 * 見せ方の出やすさ（よさごとの重み。0 は出ない）。割合を変える時は、ここだけを直す。
 * エピック以上でも、裏のままでは分からないことがある。逆に、レア以下の札に光が立って、空振りさせることは無い。
 * レジェンダリーは、必ずどこかで光る。
 */
export const OMEN_ODDS: Readonly<Record<Luck, Readonly<Record<Omen, number>>>> = {
  0: { plain: 1, aura: 0, burst: 0 },
  1: { plain: 1, aura: 0, burst: 0 },
  2: { plain: 20, aura: 50, burst: 30 },
  3: { plain: 0, aura: 45, burst: 55 },
}

/** name = その候補の、その札の名前。同じ候補を開き直しても、同じ見せ方になる。 */
export const omenOf = (luck: Luck, name: string): Omen => steadyPick(name, OMEN_ODDS[luck])

/** 袋が、ひとりでに裂けきるまで。 */
export const TEAR_MS = 220
/** 裂きかけの袋が、離した時に元へ戻るまで。 */
export const MEND_MS = 160
/** 開いた袋が、散って消えるまで。 */
export const GONE_MS = 380
/** 1 枚が袋の口から出て、席に着くまで（CSS の kv-deal-out と合わせる）。 */
export const RISE_MS = 280
/** 袋が開いてから配り終わるまでの、2 枚目からの分（枚数が増えても、全部で同じくらいの長さにする）。 */
const SPREAD_MS = 240

/** 配る拍: 次の 1 枚までの間と、配り終わるまで。 */
export function dealBeats(count: number, motion: MotionLevel): { step: number; end: number } {
  if (motion !== 'full') return { step: 0, end: motion === 'off' ? 0 : 160 }
  const step = count > 1 ? Math.min(80, SPREAD_MS / (count - 1)) : 0
  return { step, end: Math.max(GONE_MS, Math.round(step * (count - 1)) + RISE_MS) }
}

/** 札が横につぶれきるまでと、そこから表が開くまで（CSS の kv-deal__front・kv-deal__back と合わせる）。 */
export const EDGE_MS = 100
export const TURN_MS = 200
/** めくり始めてから、光と音で迎えるまで（止まらずにめくれる札）。 */
export const SHOWN_MS = 130
/** 名乗りの字が出て、消えるまで（pixel.css の kv-cry・kv-cry-out と合わせる）。 */
export const CRY_MS = 1560

/** つぶれきった所で止まって、光をためる長さ。よい札ほど長い。めくり終わるまで、合わせて 1 秒を超えない。 */
export function holdMs(luck: Luck, omen: Omen, motion: MotionLevel): number {
  if (motion !== 'full' || omen === 'plain') return 0
  if (luck === 3) return omen === 'burst' ? 620 : 520
  return omen === 'burst' ? 380 : 180
}

/** 全部めくれてから、選べるようになるまで（めくった勢いで、札を選んでしまわないため）。 */
export const GUARD_MS = 320
/** よい札が出た時に、まわりの光を引いておく長さ。 */
export const SPOT_MS = 760
/** まとめてなぞった時の、次の 1 枚までの間。 */
export const SWEEP_MS = 70
