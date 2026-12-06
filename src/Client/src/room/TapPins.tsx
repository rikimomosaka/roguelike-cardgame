import type { RoomPin } from './RoomContext'
import './TapPins.css'

type Props = {
  /** 今の画面の名前（map・event・battle）。違う画面のピンは出さない。 */
  screen: string
  /** ほかの人が最後に押した位置（メンバー → 位置。位置は置き場所の左上からの割合 0〜1）。 */
  pins: Readonly<Record<string, RoomPin>>
  /** 自分（自分のピンは出さない）。 */
  selfId: string
  nameOf: (memberId: string) => string
  colorOf: (memberId: string) => string
}

/**
 * ほかの人が最後に押した位置の、小さなピン。同じ人が次に押すまで残る。操作は邪魔しない（押せない）。
 * 置き場所（position: relative の枠）いっぱいに重ねて使う。
 */
export function TapPins({ screen, pins, selfId, nameOf, colorOf }: Props) {
  const shown = Object.entries(pins).filter(([memberId, pin]) => memberId !== selfId && pin.screen === screen)
  if (shown.length === 0) return null
  return (
    <div className="tap-pins" aria-hidden="true">
      {shown.map(([memberId, pin]) => (
        <span
          // 押し直したら、出る時の動きをもう一度やる。
          key={`${memberId}:${pin.at}`}
          className="tap-pin"
          data-testid={`tap-pin-${memberId}`}
          style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%`, color: colorOf(memberId) }}
        >
          <span className="tap-pin__dot" />
          <span className="tap-pin__name">{nameOf(memberId)}</span>
        </span>
      ))}
    </div>
  )
}

/** 押した位置を、枠の左上からの割合（0〜1）にする。枠の外なら null。 */
// eslint-disable-next-line react-refresh/only-export-components
export function tapFraction(frame: Element, clientX: number, clientY: number): { x: number; y: number } | null {
  const rect = frame.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const x = (clientX - rect.left) / rect.width
  const y = (clientY - rect.top) / rect.height
  if (x < 0 || x > 1 || y < 0 || y > 1) return null
  return { x, y }
}
