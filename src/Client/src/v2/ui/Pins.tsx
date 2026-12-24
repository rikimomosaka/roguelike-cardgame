// src/Client/src/v2/ui/Pins.tsx
// ルーム: みんなが最後に押した位置のピン。席の色の枠に入れた顔が、押した所を指す。
// 同じ人が次に押すまで残り、しばらくすると薄くなる。操作は邪魔しない。
import type { CSSProperties } from 'react'
import { SeatFace } from './SeatFace'
import { useStageSize } from './useStageSize'

export type Pin = {
  id: string
  name: string
  characterId: string
  color: string
  x: number
  y: number
  /** 押した時刻。同じ人が押し直したら、出し直す。 */
  at: number
}

/** 名前の札の幅。右の端の近くでは、札を左に出す。 */
const NAME = 210

export function Pins({ pins }: { pins: readonly Pin[] }) {
  const { width } = useStageSize()
  if (pins.length === 0) return null
  return (
    <div className="kv-pins" aria-hidden="true">
      {pins.map(pin => (
        <span key={`${pin.id}:${pin.at}`} className="kv-pin" data-flip={pin.x > width - NAME ? 'true' : undefined}
          style={{ left: Math.round(pin.x), top: Math.round(pin.y), '--kv-seat': pin.color } as CSSProperties}>
          <SeatFace characterId={pin.characterId} />
          <b>{pin.name}</b>
        </span>
      ))}
    </div>
  )
}
