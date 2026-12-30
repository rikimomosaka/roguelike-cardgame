// src/Client/src/v2/battle/FloatMark.tsx
// 体の上に跳ねる数字と、頭の上に積まれる短い字（強化・位相・失敗など）。数はドットの数字で、大きなダメージほど大きく出す。
// アタックを全部防いだ時は、ドットの英字で GUARD。ジャストガードは、金の大きな JUST GUARD が、左右に光の筋を引いて打ち込まれる。
import type { CSSProperties } from 'react'
import { PixelNumber } from '../ui/PixelNumber'
import type { LiveFloat } from './director'
import { bodySpot, lookWidth, readFloat } from './floats'

export function FloatMark({ item, hurt }: { item: LiveFloat; hurt: boolean }) {
  const look = readFloat(item, hurt)
  const spot = item.lane === 'body' ? bodySpot(item.order, lookWidth(look)) : null
  if (look.kind === 'guard') {
    return (
      <span className="kv-float" data-tone={item.tone} data-kind="guard" data-just={look.just ? 'true' : undefined} style={{ '--kv-order': item.order } as CSSProperties}>
        <PixelNumber value={look.value} dot={look.dot} tone={look.tone} />
      </span>
    )
  }
  return (
    <span className="kv-float" data-tone={item.tone} data-kind={look.kind} style={spot ? { left: spot.x, top: spot.y } : { '--kv-order': item.order } as CSSProperties}>
      {look.kind === 'word' ? look.text : (
        <>
          {look.kind === 'block' && <i className="kv-float__shield" />}
          {look.kind === 'charge' && <i className="kv-bolt" />}
          <PixelNumber value={look.value} dot={look.dot} tone={look.tone} />
        </>
      )}
    </span>
  )
}
