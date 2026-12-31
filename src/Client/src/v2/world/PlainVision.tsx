// src/Client/src/v2/world/PlainVision.tsx
// 「帳の塔」の画面の、光を計算できない時の姿（WebGL2 が無い・準備ができるまで）。絵をそのまま出している間も、黒い画面にしない。
// 下地の乱れた映像は CSS で流し（pixel.css の .kv-vision）、広告の絵が届いたら、その上に重ねる。ふだんは worldEngine.ts が、景色の中に描く。
// 画面の手前を渡る電線（wires.ts）は、背景の絵の同じ所を切り抜いて、いちばん上にもう一度出す。
import { useStageSize } from '../ui/useStageSize'
import type { Place } from './places'
import { FIELD_ART, adRect, adTop } from './rougeSpots'
import { wiresOver } from './wires'

export function PlainVision({ place, screen, ad, dim }: { place: Place; screen: NonNullable<Place['screen']>; ad?: string; dim: number }) {
  const stage = useStageSize()
  const [left, top, width, height] = screen
  const hidden = adTop(place, screen, stage)
  const wires = wiresOver(place.wires ?? [], screen)
  return (
    <div className="kv-vision" style={{ ...adRect(place, screen, stage), filter: dim > 0 ? `brightness(${1 - dim})` : undefined }}>
      <i className="kv-vision__noise" data-kv-motion="decor" />
      {/* 絵が届かない間は、割れた絵の印を出さず、下地だけを見せる。 */}
      {ad && <img key={ad} className="kv-vision__ad" data-kv-motion="decor" src={ad} alt="" draggable={false} hidden onLoad={event => { event.currentTarget.hidden = false }} />}
      <i className="kv-vision__lace" />
      {wires.length > 0 && (
        <svg className="kv-vision__wires" viewBox={`${left} ${top + hidden} ${width} ${Math.max(0, height - hidden)}`} preserveAspectRatio="none">
          <clipPath id="kv-vision-wires">{wires.map(({ x, y }) => <rect key={`${x},${y}`} x={x} y={y} width={1} height={1} />)}</clipPath>
          <image href={place.art} width={FIELD_ART.width} height={FIELD_ART.height} clipPath="url(#kv-vision-wires)" />
        </svg>
      )}
    </div>
  )
}
