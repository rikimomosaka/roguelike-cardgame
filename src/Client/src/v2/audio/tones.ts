// src/Client/src/v2/audio/tones.ts
// 音の計算だけの部品（音量の曲線・乱数・高さ）。ブラウザーの音の機能は使わない。

/** 0..100 の音量を、聞こえ方に合わせた倍率（0..1）にする。 */
export function volumeToGain(value: number): number {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)) / 100
  return v === 0 ? 0 : Math.pow(v, 1.7)
}

export const dbToGain = (db: number): number => Math.pow(10, db / 20)

/** 同じ種から同じ並びを出す乱数（曲の揺らぎを小節ごとに固定する）。 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12)
export const cents = (c: number): number => Math.pow(2, c / 1200)
