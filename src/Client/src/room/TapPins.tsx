import type { CSSProperties } from 'react'
import { portraitHd } from '../presentation/assets'
import { DEFAULT_CHARACTER_PORTRAIT, resolveCharacterPortrait } from '../presentation/playableCharacterVisuals'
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
  /** その人が使っているキャラクター（ピンの顔にする）。 */
  characterOf: (memberId: string) => string | null | undefined
  /**
   * 置き場所が拡大・縮小されている時の、その倍率（地図の拡大率）。ピンは逆に掛けて、画面の上でいつも同じ大きさにする。
   * 指定しなければ 1。
   */
  frameScale?: number
}

/**
 * ほかの人が最後に押した位置のピン: 使っているキャラの顔を、席の色の枠で出し、横に名前を添える。
 * 同じ人が次に押すまで残る。操作は邪魔しない（押せない）。置き場所（position: relative の枠）いっぱいに重ねて使う。
 */
export function TapPins({ screen, pins, selfId, nameOf, colorOf, characterOf, frameScale = 1 }: Props) {
  const shown = Object.entries(pins).filter(([memberId, pin]) => memberId !== selfId && pin.screen === screen)
  if (shown.length === 0) return null
  return (
    <div
      className="tap-pins"
      aria-hidden="true"
      style={{ '--tap-pin-scale': String(frameScale > 0 ? 1 / frameScale : 1) } as CSSProperties}
    >
      {shown.map(([memberId, pin]) => {
        const characterId = characterOf(memberId)
        const portrait = portraitHd(characterId)
        const color = colorOf(memberId)
        return (
          <span
            // 押し直したら、出る時の動きをもう一度やる。
            key={`${memberId}:${pin.at}`}
            className="tap-pin"
            data-testid={`tap-pin-${memberId}`}
            style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%`, color }}
          >
            <span className="tap-pin__face" style={{ borderColor: color }}>
              <img
                src={portrait.src}
                data-hd={portrait.hd ? '' : undefined}
                alt=""
                // CSS が読めていない時でも、原寸の絵が地図いっぱいに出ないようにする。
                width={44}
                height={44}
                draggable={false}
                onError={(event) => {
                  event.currentTarget.onerror = null
                  event.currentTarget.removeAttribute('data-hd')
                  event.currentTarget.src = resolveCharacterPortrait(characterId) ?? DEFAULT_CHARACTER_PORTRAIT
                }}
              />
            </span>
            <span className="tap-pin__name">{nameOf(memberId)}</span>
          </span>
        )
      })}
    </div>
  )
}
