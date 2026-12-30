// src/Client/src/v2/world/RougeAd.tsx
// ルージュの広告。景色の中の、空いている画面へぴったり重ねる（決めるのは rougeSpots.ts）。景色が揺れると、一緒に揺れる。
// 飾りなので、読み上げず、押す邪魔もしない。
import type { CSSProperties } from 'react'
import { useStageSize } from '../ui/useStageSize'
import { standOnGround } from './drift'
import type { PlaceId } from './places'
import { adRect, type RougeAdSpot } from './rougeSpots'

export function RougeAd({ place, spot, dim }: { place: PlaceId; spot: RougeAdSpot; dim: number }) {
  const stage = useStageSize()
  return (
    <div className="kv-rougead" ref={standOnGround} data-size={spot.size} aria-hidden="true" style={{ '--kv-dim': dim } as CSSProperties}>
      <img src={spot.art} alt="" draggable={false} style={adRect(place, spot.box, stage)} />
    </div>
  )
}
