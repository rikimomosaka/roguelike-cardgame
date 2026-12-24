// src/Client/src/v2/ui/SeatFace.tsx
// 主人公の顔の小さな絵（隊の札・票の印・地図のピン・待合の席）。顔絵（120×160 のドット絵）を等倍のまま、目の高さで切り取る。
// 大きさは CSS の --kv-face で決める（決めなければ 36 px）。
import type { CSSProperties } from 'react'
import { portrait } from '../../presentation/assets'
import { themeOf } from './heroThemes'

export function SeatFace({ characterId, className, style }: { characterId: string; className?: string; style?: CSSProperties }) {
  const [x, y] = themeOf(characterId).eyes
  return (
    <i className={className ? `kv-seatface ${className}` : 'kv-seatface'} aria-hidden="true"
      style={{ backgroundImage: `url("${portrait(characterId)}")`, '--kv-eye-x': `${x}px`, '--kv-eye-y': `${y}px`, ...style } as CSSProperties} />
  )
}
