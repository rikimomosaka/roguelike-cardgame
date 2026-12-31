// src/Client/src/v2/battle/Searchlights.tsx
// 標的の付いた人を、上から照らすサーチライト。だれを照らすかは battleField.ts の markedIds（見せている状態の、標的の印だけを見る）。
// 場がサーチライトでなくても、いつ・何で付いた標的でも照らす。印が消える・倒れると、すぐ消える。人・数字・予告より奥に敷き、押せない。
import { memo, useMemo, useState } from 'react'
import { usePresentationSettings } from '../../presentation'
import { PaintLoop } from '../fx/PaintLoop'
import type { Size } from './layout'
import type { Place } from './places'
import { LIGHT_DOT, lightOf, lightPainter } from './searchlightPaint'

const Searchlight = memo(function Searchlight({ id, on, x, ground, bodyWidth, stageWidth }: { id: string; on: boolean; x: number; ground: number; bodyWidth: number; stageWidth: number }) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const light = useMemo(() => lightOf({ x, ground, bodyWidth }, stageWidth), [bodyWidth, ground, stageWidth, x])
  const paint = useMemo(() => lightPainter(light), [light])
  return (
    <span className="kv-light" data-on={on} data-light-id={id} style={{ left: light.left, top: light.top }}>
      <PaintLoop width={light.width} height={light.height} dot={LIGHT_DOT} ms={Infinity} paint={paint} still={!on || motion !== 'full'} />
    </span>
  )
})

/** lit = 今、照らす人。消える時に薄れて見えるように、1 度照らした人の光は、消したまま残しておく。 */
export function Searchlights({ lit, places, stage }: { lit: ReadonlySet<string>; places: ReadonlyMap<string, Place>; stage: Size }) {
  const [known, setKnown] = useState<readonly string[]>([])
  const fresh = [...lit].filter(id => !known.includes(id))
  if (fresh.length > 0) setKnown([...known, ...fresh])
  if (known.length === 0) return null
  return (
    <div className="kv-lights" aria-hidden="true">
      {known.map(id => {
        const place = places.get(id)
        return place && <Searchlight key={id} id={id} on={lit.has(id)} x={place.x} ground={place.ground} bodyWidth={place.bodyWidth} stageWidth={stage.width} />
      })}
    </div>
  )
}
