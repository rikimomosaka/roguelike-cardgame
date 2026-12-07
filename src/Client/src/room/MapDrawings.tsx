import { PEN_WIDTH_PX, strokePoints, type RoomStroke } from './strokes'
import './MapDrawings.css'

type Props = {
  strokes: readonly RoomStroke[]
  /** 今の層。違う層の線は出さない（次の層へ行くと消える）。 */
  act: number
  colorOf: (memberId: string) => string
  /** 地図の今の拡大率。線の太さ（等倍での px）に掛けて、画面の上での太さにする。 */
  zoom: number
}

/**
 * マップに引いた線（全員ぶん）。地図の層いっぱいに重ね、操作は通す。
 * 点は層の左上からの割合なので、viewBox を 0〜1 にして、そのまま座標に使う。
 */
export function MapDrawings({ strokes, act, colorOf, zoom }: Props) {
  const shown = strokes.filter(stroke => stroke.act === act && stroke.points.length >= 4)
  if (shown.length === 0) return null
  return (
    <svg className="map-drawings" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      {shown.map(stroke => (
        <polyline
          key={stroke.id}
          data-member={stroke.memberId}
          points={strokePoints(stroke.points)}
          stroke={colorOf(stroke.memberId)}
          // 太さは画面の上の px で決まる（CSS の non-scaling-stroke）ので、拡大率を掛ける。
          style={{ strokeWidth: `${(stroke.width || PEN_WIDTH_PX) * zoom}px` }}
        />
      ))}
    </svg>
  )
}
