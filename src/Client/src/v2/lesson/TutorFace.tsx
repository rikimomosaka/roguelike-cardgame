// src/Client/src/v2/lesson/TutorFace.tsx
// 話す窓と、待つ間の帯に出す、案内役の顔のアイコン（四角い枠）。全身では表情が小さくて分かりにくいので、顔の周りだけを大きく出す。
// 絵は、会話の立ち絵（表情ごとに 1 枚）をそのまま使う。切り出した絵は作らず、枠の中で大きく置くだけ（出す所は faces.ts の BUST・FACE_UP）。
// 表情が替わる時は、同じ枠の中で絵だけが替わる（顔の位置と大きさは変わらない。跳ねる動きも付けない）。
import type { CSSProperties } from 'react'
import { STANDING, standingOf, type FaceCrop } from './faces'
import type { Face } from './tutor'

const percent = (value: number) => `${Math.round(value * 100000) / 1000}%`

type Props = {
  face: Face
  crop: FaceCrop
  /** 名乗る前の、真っ黒の影。 */
  shadow?: boolean
  className: string
}

export function TutorFace({ face, crop: { left, top, size }, shadow, className }: Props) {
  const place: CSSProperties = { left: percent(-left / size), top: percent(-top / size), width: percent(STANDING.width / size), height: percent(STANDING.height / size) }
  return (
    <span className={`kv-tutorface ${className}`} data-shadow={shadow ? 'true' : undefined} aria-hidden="true">
      <img data-hd="" src={standingOf(face)} alt="" draggable={false} style={place} />
    </span>
  )
}
