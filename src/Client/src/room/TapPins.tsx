import { useLayoutEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { portraitHd } from '../presentation/assets'
import { DEFAULT_CHARACTER_PORTRAIT, resolveCharacterPortrait } from '../presentation/playableCharacterVisuals'
import type { RoomPin } from './RoomContext'
import { PIN_FACE_RADIUS, overlapMask, type Circle } from './pinOverlap'
import './TapPins.css'

type Props = {
  /** 今の画面の名前（map・event・battle）。違う画面のピンは出さない。 */
  screen: string
  /** 最後に押した位置（メンバー → 位置。自分のも入る。位置は置き場所の左上からの割合 0〜1）。 */
  pins: Readonly<Record<string, RoomPin>>
  nameOf: (memberId: string) => string
  colorOf: (memberId: string) => string
  /** その人が使っているキャラクター（ピンの顔にする）。 */
  characterOf: (memberId: string) => string | null | undefined
  /**
   * 置き場所が拡大・縮小されている時の、その倍率（地図の拡大率）。ピンは逆に掛けて、画面の上でいつも同じ大きさにする。
   * 指定しなければ 1。
   */
  frameScale?: number
  /**
   * ピンの下に隠れると困る物（地図のマスなど）の CSS セレクタ。置き場所の親の中から探す。
   * ピンがそれに重なった所だけ、半透明にする（ほかのピンに重なった所も）。指定しなければ、ほかのピンとの重なりだけ見る。
   */
  obstacleSelector?: string
  /** 重なりを測り直すきっかけ（下の物の並びが変わった時に変える値）。 */
  layoutKey?: string | number
}

/**
 * 最後に押した位置のピン: 使っているキャラの顔を、席の色の枠で出し、横に名前を添える（自分のピンも出す）。
 * 同じ人が次に押すまで残る。操作は邪魔しない（押せない）。置き場所（position: relative の枠）いっぱいに重ねて使う。
 */
export function TapPins({
  screen, pins, nameOf, colorOf, characterOf, frameScale = 1, obstacleSelector, layoutKey,
}: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const shown = Object.entries(pins).filter(([, pin]) => pin.screen === screen)

  // 下の物（マス・先に出したピン）に重なった所だけ半透明にする。位置は画面の上で測る。
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const frame = root.getBoundingClientRect()
    if (frame.width <= 0 || frame.height <= 0 || root.offsetWidth <= 0) return
    // ピンの画面の上での倍率（置き場所の拡大を打ち消した後に残る、舞台そのものの倍率）。
    const scale = (frame.width / root.offsetWidth) / (frameScale > 0 ? frameScale : 1)
    const obstacles: Circle[] = obstacleSelector
      ? Array.from(root.parentElement?.querySelectorAll(obstacleSelector) ?? []).map(element => {
          const rect = element.getBoundingClientRect()
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r: Math.min(rect.width, rect.height) / 2 }
        })
      : []
    const below = [...obstacles]
    for (const element of Array.from(root.querySelectorAll<HTMLElement>('.tap-pin'))) {
      const anchor = {
        x: frame.left + frame.width * Number(element.dataset.x),
        y: frame.top + frame.height * Number(element.dataset.y),
      }
      const mask = overlapMask(anchor, scale, below)
      element.style.maskImage = mask ?? ''
      element.style.setProperty('-webkit-mask-image', mask ?? '')
      element.toggleAttribute('data-overlapping', mask !== null)
      // 後から描くピンは、このピンの上に重なる。
      below.push({ x: anchor.x, y: anchor.y, r: PIN_FACE_RADIUS * scale })
    }
  }, [pins, screen, frameScale, obstacleSelector, layoutKey])

  if (shown.length === 0) return null
  return (
    <div
      ref={rootRef}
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
            data-x={pin.x}
            data-y={pin.y}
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
