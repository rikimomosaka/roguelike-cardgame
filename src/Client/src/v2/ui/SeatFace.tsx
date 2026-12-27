// src/Client/src/v2/ui/SeatFace.tsx
// 主人公の顔の小さな絵（隊の札・チームの並び・旅の帯の左上・票の印・地図のピン・待合の席）。
// どの主人公も、きれいな立ち絵（ui/standing.ts）から、頭の大きさと目の位置をそろえて出す（基準はセラ。standing.ts の SEAT_FACE。絵そのものは切らない）。
// きれいな立ち絵の無い人（開発中の仮の絵・これから足す人）は、今までどおり、顔絵（120×160 のドット絵）を等倍のまま、目の高さで切り取る。
// 大きさは CSS の --kv-face で決める（決めなければ 36 px）。
import type { CSSProperties } from 'react'
import { actorArt, portrait } from '../../presentation/assets'
import { themeOf } from './heroThemes'
import { seatBox, standingOf } from './standing'

const px = (value: number) => `${Math.round(value * 100) / 100}px`

export function SeatFace({ characterId, className, style }: { characterId: string; className?: string; style?: CSSProperties }) {
  const name = className ? `kv-seatface ${className}` : 'kv-seatface'
  const art = actorArt('heroes', characterId) ? null : standingOf(characterId)
  if (art) {
    const box = seatBox(art)
    return (
      <i className={name} data-hd="" aria-hidden="true" style={{
        backgroundImage: `url("${art.src}")`, backgroundSize: `${px(box.width)} ${px(box.height)}`,
        '--kv-eye-x': px(box.eyeX), '--kv-eye-y': px(box.eyeY), ...style,
      } as CSSProperties} />
    )
  }
  const [x, y] = themeOf(characterId).eyes
  return (
    <i className={name} aria-hidden="true"
      style={{ backgroundImage: `url("${portrait(characterId)}")`, '--kv-eye-x': `${x}px`, '--kv-eye-y': `${y}px`, ...style } as CSSProperties} />
  )
}
