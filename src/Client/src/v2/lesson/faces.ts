// src/Client/src/v2/lesson/faces.ts
// 案内役（歌言つかさ）の立ち絵。会話用のきれいな絵（600×870、表情ごとに 1 枚。顔の位置はどれも同じ）。
// どの絵も、頭から足まで全部ある。窓や帯の縁で体を切らない（切れてよいのは、舞台の外へ出た所だけ）。
import { standingImage } from '../../presentation/assets'
import type { Face } from './tutor'

export const STANDING = { width: 600, height: 870 } as const
/** 立っている足の先。 */
export const STANDING_FOOT = { x: 348, y: 858 } as const
/** 顔（髪のてっぺんから、あごまで）の真ん中。 */
export const STANDING_FACE = { x: 321, y: 168 } as const

/**
 * 窓と帯に出す顔のアイコンが、絵のどこを出すか（絵の中の px の正方形）。絵そのものは切らない: 枠の中で大きく出すだけ（TutorFace.tsx）。
 * どの表情の絵も顔の位置が同じなので、表情が替わっても、顔の位置と大きさは変わらない。
 * BUST = 話す窓（頭から胸まで）、FACE_UP = 待つ間の帯（顔だけ。枠が小さいので、顔を大きく出す）。
 */
export type FaceCrop = { left: number; top: number; size: number }
export const BUST: FaceCrop = { left: 202, top: 58, size: 270 }
export const FACE_UP: FaceCrop = { left: 228, top: 64, size: 228 }

export const standingOf = (face: Face): string => standingImage('tsukasa', face).src

/** チュートリアルに出てくる表情（1 枚 150 KB ほど。使わない表情は読まない）。 */
export const LESSON_FACES: readonly Face[] = [
  'sparkle', 'normal', 'wink', 'talk', 'smile', 'gentle', 'proud', 'surprise', 'thinking', 'serious', 'panic', 'sad', 'beam', 'pout', 'angry', 'cheer',
]

/** 表情が替わる時にちらつかないよう、先に読んでおく。ほかの絵の邪魔をしないように、後回しでよい物として頼む。 */
export function preloadFaces() {
  for (const face of LESSON_FACES) Object.assign(new Image(), { fetchPriority: 'low', src: standingOf(face) })
}
