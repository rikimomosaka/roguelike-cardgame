// src/Client/src/v2/lesson/shoutSize.ts
/** 叫ぶ字の大きさ: 全角の字が 1 行で、幅にも高さにもいっぱいに入る大きさ（弾む分だけ、上下を空ける）。 */
export const shoutSize = (letters: number, width: number, height: number): number =>
  Math.floor(Math.min(height * 0.84, width / Math.max(1, letters)))
