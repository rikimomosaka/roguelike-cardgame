// src/Client/src/v2/ui/cardText.ts
// カードの説明文の読み取りと、添え書きの決まり（純粋関数と定数）。

/**
 * 添え書きに付ける、大きい札の拡大率。並んでいる札（scale 倍）の面の字がそのまま読めるなら 0 = 付けない。
 * compact = 舞台ごと小さく縮んでいる画面（スマホ）。読むのに、もっと大きさが要る。
 */
export const zoomFor = (scale: number, compact: boolean): number =>
  compact ? (scale < 2 ? 2.4 : 0) : scale < 1.25 ? 1.75 : 0
/** 文に出てくるカード（「断絶を捨札に加える」など）の拡大率。1 枚なら文が読める大きさ、何枚も並ぶ時は等倍。 */
export const refScale = (count: number): number => count === 1 ? 1.5 : 1

/** 文に「自身のA」などの能力値の参照があるか（札の面は数だけなので、添え書きに内訳つきの全文を出す）。 */
export const describesStats = (text: string): boolean => /\[R:|\[V:[AD]\d*[|\]]/.test(text)
