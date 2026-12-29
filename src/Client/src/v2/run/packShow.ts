// src/Client/src/v2/run/packShow.ts
// カードパックを開けて、裏向きに出てきた札を 1 枚ずつめくる時の、見せ方の決まり（出すのは CardPack.tsx・CardDeal.tsx）。
// 決めるのは見せ方だけ。どのカードが出るか・レアリティ・並びは、サーバーから届いた候補のまま変えない。純粋関数だけ。
import type { MotionLevel } from '../../presentation'
import type { Luck } from '../fx/luck'
import { steadyPick } from './steady'

/** back = 裏向き、hold = 裏と表の間で止まって、光をためている、face = 表。 */
export type DealFace = 'back' | 'hold' | 'face'

/**
 * 裏のままの札の見せ方: plain = 裏のうちは何も無い、aura = 裏のうちから光が立つ、burst = 裏のうちは何も無いのに、めくる途中で光があふれる。
 * 決めるのは「裏のうちに分かるか」と、めくる時の強さ。めくる時に止まるかどうかは、よさだけで決まる（holdMs。エピック以上は、plain でも短く止まる）。
 */
export type Omen = 'plain' | 'aura' | 'burst'

/**
 * 見せ方の出やすさ（よさごとの重み。0 は出ない）。割合を変える時は、ここだけを直す。
 * エピック以上でも、裏のままでは分からないことがある（plain。めくる時に、初めて短く止まる）。逆に、レア以下の札に光が立って、空振りさせることは無い。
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

/** 閉じた袋の見せ方（先バレ）: plain = 何も無い、aura = 袋のまわりに気配が立つ（中に、エピック以上が少なくとも 1 枚ある）。 */
export type PackTell = 'plain' | 'aura'

/**
 * 袋の先バレの出やすさ（袋の中でいちばんよい札の、よさごとの重み。0 は出ない）。割合を変える時は、ここだけを直す。
 * 引くのは、袋 1 つにつき 1 回（札ごとではない）。エピック以上が 1 枚も無い袋は、決して光らない（嘘の先バレは作らない）。
 * 光るのは確率で、エピックがいちばんよい袋は 35%、レジェンダリーが入った袋は 60%。光らなかった袋にも、よい札は入っていることがある。
 * 気配の色は、札の気配と同じ紫だけ（エピックかレジェンダリーか、何枚あるか、どの札かは、袋からは分からない）。
 * 札ごとの見せ方（OMEN_ODDS）とは別々に引く: 袋が光っても、裏の札がどれも光らないことがあり（めくる時に止まって、初めて分かる）、
 * 袋が光らなくても、裏の札に光が立つことがある。
 */
export const PACK_TELL_ODDS: Readonly<Record<Luck, Readonly<Record<PackTell, number>>>> = {
  0: { plain: 1, aura: 0 },
  1: { plain: 1, aura: 0 },
  2: { plain: 65, aura: 35 },
  3: { plain: 40, aura: 60 },
}

/** lucks = 袋の中の札のよさ、name = その候補の名前。同じ候補を開き直しても、同じ見せ方になる（描くたびには引かない）。 */
export function packTellOf(lucks: readonly Luck[], name: string): PackTell {
  const best = lucks.reduce<Luck>((a, b) => b > a ? b : a, 0)
  return steadyPick(`${name}#tell`, PACK_TELL_ODDS[best])
}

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

/**
 * つぶれきった所で止まって、光をためる長さ（溜め）。レア以下は止まらない。エピック以上は、裏のうちに何も無かった札（plain）でも、短く止まる。
 * よい札ほど、また、光があふれる見せ方ほど長い。長さを変える時は、ここだけを直す（めくり終わるまで、合わせて 1 秒を超えないこと）。
 */
const HOLD_MS: Readonly<Record<Luck, Readonly<Record<Omen, number>>>> = {
  0: { plain: 0, aura: 0, burst: 0 },
  1: { plain: 0, aura: 0, burst: 0 },
  2: { plain: 180, aura: 240, burst: 380 },
  3: { plain: 420, aura: 520, burst: 620 },
}

/** 1 枚をめくる時の溜め。動きが「標準」の時だけ（控えめ・なしでは、止まってじらさない）。 */
export function holdMs(luck: Luck, omen: Omen, motion: MotionLevel): number {
  return motion === 'full' ? HOLD_MS[luck][omen] : 0
}

/** 何枚かが重なって止まっている時、最初の 1 枚がめくれ始めてから、最後の 1 枚が表になりきるまで。 */
export const FLIP_ALL_MS = 1000
/** 重なって短くなっても、これだけは止まる。 */
export const HOLD_FLOOR_MS = 120

/**
 * ほかの札が止まっている間にめくり始めた札の溜め（続けて押した時・まとめてなぞった時）。hold = 1 枚だけの時の溜め、
 * since = 重なって止まっている中で、最初の 1 枚がめくれ始めてからの時間。溜めは、順に待たせずに重ねる。
 * 後からめくった札ほど短くして、全部で FLIP_ALL_MS に収める（どれだけ遅くても HOLD_FLOOR_MS は止まる。長くはしない）。
 */
export function sharedHoldMs(hold: number, since: number): number {
  const room = FLIP_ALL_MS - TURN_MS - Math.max(0, since)
  return Math.min(hold, Math.max(HOLD_FLOOR_MS, room))
}

/** 「まとめてめくる」で、よい札がそろって止まる長さ（見せ方によらず、よさだけで決まる。短い）。止まっている間にもう一度押すと、待たずに開く。 */
const FINISH_HOLD_MS: Readonly<Record<Luck, number>> = { 0: 0, 1: 0, 2: 200, 3: 340 }
export const finishHoldMs = (luck: Luck, motion: MotionLevel): number => motion === 'full' ? FINISH_HOLD_MS[luck] : 0

/** 全部めくれてから、選べるようになるまで（めくった勢いで、札を選んでしまわないため）。 */
export const GUARD_MS = 320
/** よい札が出た時に、まわりの光を引いておく長さ。 */
export const SPOT_MS = 760
/** まとめてなぞった時の、次の 1 枚までの間。 */
export const SWEEP_MS = 70
