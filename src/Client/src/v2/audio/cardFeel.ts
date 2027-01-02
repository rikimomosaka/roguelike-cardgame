// src/Client/src/v2/audio/cardFeel.ts
// 手札の札を触った時の音の決まり: いつ鳴らすか（間引き）・どの音か・どの高さと大きさか。
// 音そのものは cues.ts（cardTouch・cardPick・cardDown・flip）、鳴らすのは手札（battle/Hand.tsx）。札を使った時の音（cardPlay）は、ここでは決めない（director.ts の 1 か所）。
// 時計と数だけで決まり、乱数を使わない（同じ触り方なら、いつも同じ音になる）。ここは音を作らず、「鳴らす音」を返すだけ。
import type { KvCue } from './cues'

/** 手札を触った時に鳴らす音。 */
export type CardFeelCue = Extract<KvCue, 'cardTouch' | 'cardPick' | 'cardDown' | 'flip'>
/** volume = 大きさ（1 が上限）、pan = 左右（-1〜1）、lift = 高さ（半音）。 */
export type CardFeelSound = { cue: CardFeelCue; volume: number; pan: number; lift: number }
/** 札の席: 手札の左から index 枚目（0 始まり）、全部で count 枚。 */
export type CardSeat = { index: number; count: number }
/** 札を離した後: used = 使った、back = 手札へ戻した、gone = 札がもう無い。 */
export type CardRelease = 'used' | 'back' | 'gone'

/** 間合いと幅（ミリ秒・半音）。 */
export const CARD_FEEL = {
  /** 触れる音どうしの、いちばん短い間隔。これより速くなぞった分は、鳴らさない。音の長さ（80 ミリ秒）より長くして、重ねない。 */
  touchGapMs: 90,
  /** 前の触れる音からこれだけ空けば、いつもの大きさ。詰まるほど小さくなる。 */
  restMs: 240,
  /** いちばん短い間隔で続いた時の大きさ。 */
  sweepVolume: 0.55,
  /** 離れた札へ、これより早く戻った時は鳴らさない（札の境目でカーソルが揺れた時）。 */
  returnMs: 160,
  /** 持ち上げた・戻した・めくった直後に、触れる音を鳴らさない間。 */
  quietMs: 140,
  /** 札を使った直後に、触れる音を鳴らさない間（使う音とコンボの音に重ねない）。 */
  usedQuietMs: 280,
  /** 持ち上げる・戻す・めくる音の、同じ音どうしのいちばん短い間隔。 */
  actGapMs: 90,
  /** 手札の左端から右端までの、高さの幅（真ん中から ± 半音）と、左右の幅。 */
  spanLift: 3,
  spanPan: 0.3,
  /** めくって見比べる音の大きさ。 */
  turnVolume: 0.5,
  /** 鳴らすたびに順に足す、高さの小さなずれ（半音）。同じ札を続けて触っても、同じ音が並ばない。 */
  wobble: [0, 0.4, -0.3, 0.2, -0.45, 0.3, -0.15],
} as const

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const round = (value: number) => Math.round(value * 100) / 100

/** 席の左右の位置（-1 = 左端、0 = 真ん中、1 = 右端）。1 枚だけ・席が分からない時は真ん中。 */
export function seatSide({ index, count }: CardSeat): number {
  if (count <= 1 || index < 0) return 0
  return clamp(index / (count - 1) * 2 - 1, -1, 1)
}

/** 触れる音の大きさ。前の触れる音から gapMs たっている。 */
export function touchVolume(gapMs: number): number {
  const { touchGapMs, restMs, sweepVolume } = CARD_FEEL
  return round(sweepVolume + (1 - sweepVolume) * clamp((gapMs - touchGapMs) / (restMs - touchGapMs), 0, 1))
}

export class CardFeel {
  private readonly now: () => number
  /** 今カーソル（かキー）が乗っている札。 */
  private over: string | null = null
  /** 最後に離れた札と、その時刻。 */
  private left: { id: string; at: number } | null = null
  private touchedAt = -Infinity
  private quietUntil = -Infinity
  /** つかんで動かしている間。ほかの札の上を通っても、触れる音は鳴らさない。 */
  private gripping = false
  private readonly actedAt = new Map<CardFeelCue, number>()
  /** 鳴らした数（高さのずれの順番）。 */
  private count = 0

  constructor(now: () => number = () => performance.now()) { this.now = now }

  /** カーソルが札に乗った・キーで札を選んだ。同じ札に留まっている間は、鳴り直さない。 */
  touch(id: string, seat: CardSeat): CardFeelSound | null {
    if (this.over === id) return null
    const now = this.now()
    const back = this.left?.id === id && now - this.left.at < CARD_FEEL.returnMs
    this.over = id
    if (this.gripping || back || now < this.quietUntil) return null
    const gap = now - this.touchedAt
    if (gap < CARD_FEEL.touchGapMs) return null
    this.touchedAt = now
    return this.make('cardTouch', seat, CARD_FEEL.spanLift, touchVolume(gap))
  }

  /** カーソルが札から離れた。 */
  leave(id: string): void {
    if (this.over !== id) return
    this.over = null
    this.left = { id, at: this.now() }
  }

  /** 指で触れて、札を立てた（1 度目のタップ・長押し）。 */
  stand(id: string, seat: CardSeat): CardFeelSound | null {
    this.over = id
    return this.act('cardPick', seat)
  }

  /** 札をつかんで、動かし始めた。silent = この指で、もう持ち上げる音を鳴らしてある（長押しで立てた後）。 */
  grab(id: string, seat: CardSeat, silent = false): CardFeelSound | null {
    this.over = id
    this.gripping = true
    return silent ? null : this.act('cardPick', seat)
  }

  /** 札を離した・押して使った。使った時の音は、ここでは鳴らさない（その後しばらく、触れる音も鳴らさない）。 */
  release(how: CardRelease): CardFeelSound | null {
    this.gripping = false
    if (how === 'back') return this.act('cardDown')
    if (how === 'used') this.quietUntil = Math.max(this.quietUntil, this.now() + CARD_FEEL.usedQuietMs)
    return null
  }

  /** 札をめくって、強化した時の内容を見る。 */
  turn(): CardFeelSound | null {
    return this.act('flip')
  }

  /** 持ち上げる・戻す・めくる音。同じ音が続けて頼まれた時は、重ねない。 */
  private act(cue: Exclude<CardFeelCue, 'cardTouch'>, seat?: CardSeat): CardFeelSound | null {
    const now = this.now()
    if (now - (this.actedAt.get(cue) ?? -Infinity) < CARD_FEEL.actGapMs) return null
    this.actedAt.set(cue, now)
    this.quietUntil = Math.max(this.quietUntil, now + CARD_FEEL.quietMs)
    if (!seat) return { cue, volume: cue === 'flip' ? CARD_FEEL.turnVolume : 1, pan: 0, lift: 0 }
    return this.make(cue, seat, CARD_FEEL.spanLift / 2, 1)
  }

  /** 席の場所で、高さと左右を決める（左の札ほど低く、右の札ほど高い）。 */
  private make(cue: CardFeelCue, seat: CardSeat, span: number, volume: number): CardFeelSound {
    const side = seatSide(seat)
    const wobble = CARD_FEEL.wobble[this.count++ % CARD_FEEL.wobble.length]
    return { cue, volume, pan: round(side * CARD_FEEL.spanPan), lift: round(side * span + wobble) }
  }
}
