// src/Client/src/v2/lesson/faces.ts
// 案内役（歌言つかさ）の立ち絵。会話用のドット絵（200×290、表情ごとに 1 枚。顔の位置はどれも同じ）を 2 倍で出す。
import { standingImage, TSUKASA_EXPRESSIONS } from '../../presentation/assets'
import type { Face } from './tutor'

export const STANDING = { width: 200, height: 290 } as const
/** 立っている足の先（ドット）。 */
export const STANDING_FOOT = { x: 116, y: 286 } as const
/** 顔（髪のてっぺんから、あごまで）の真ん中（ドット）。 */
export const STANDING_FACE = { x: 107, y: 56 } as const

export const standingOf = (face: Face): string => standingImage('tsukasa', face).fallback ?? standingImage('tsukasa').src

/** 表情が替わる時にちらつかないよう、先に全部読んでおく（1 枚 9 KB ほど）。 */
export function preloadFaces() {
  for (const face of Object.keys(TSUKASA_EXPRESSIONS)) new Image().src = standingOf(face as Face)
}
