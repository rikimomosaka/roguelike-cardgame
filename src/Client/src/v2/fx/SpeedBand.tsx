// src/Client/src/v2/fx/SpeedBand.tsx
// 名乗りの帯（奥義・強敵・ボス）。舞台いっぱいの canvas に、開いて、光の筋が走って、閉じる。
import { useMemo } from 'react'
import { paintBand, type Band } from './bandPaint'
import { PaintLoop, type Painter } from './PaintLoop'
import type { Tone } from './plot'

type Props = {
  /** 大きさはドット（舞台の px ÷ dot）。 */
  width: number
  height: number
  dot: number
  band: Band
  tone: Tone
  ms: number
  still?: boolean
  className?: string
}

export function SpeedBand({ band, tone, ...rest }: Props) {
  const { y, half, slant, calm } = band
  const at = calm?.at ?? 0
  const quiet = calm?.half ?? -99
  const paint = useMemo<Painter>(() => (field, t, ms) => paintBand(field, { y, half, slant, calm: { at, half: quiet } }, { tone, t, ms }), [at, half, quiet, slant, tone, y])
  return <PaintLoop {...rest} paint={paint} />
}
