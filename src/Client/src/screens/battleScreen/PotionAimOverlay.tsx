import { useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { potionIcon } from '../../presentation/assets'
import './PotionAimOverlay.css'

/**
 * 対象を取るポーションの狙い（2026-12-04〜）。
 * 「使う」を選んだあと、ポーションの絵がカーソルに付いてきて、ポーションの枠から
 * カーソルまで曲線の矢印が伸びる。相手をクリックするとその相手に使う。
 * 相手のいない所をクリック・右クリック・Esc でやめる。
 *
 * 座標は戦闘画面（.battle-screen）のローカル座標。
 */
export type PotionAimPoint = { x: number; y: number }

type Props = {
  potionId: string
  /** 投げ始め（ポーションの枠の中心）。 */
  from: PotionAimPoint
  /** カーソルの位置。 */
  to: PotionAimPoint
  /** 今カーソルが使える相手の上にあるか。 */
  overTarget: boolean
  /** 対象の側（案内の文に使う）。 */
  side: 'Enemy' | 'Ally'
  onMove: (clientX: number, clientY: number, local: PotionAimPoint) => void
  onPick: (clientX: number, clientY: number) => void
  onCancel: () => void
}

/** 画面の位置を、要素のローカル座標（拡大縮小を戻した値）に直す。 */
// eslint-disable-next-line react-refresh/only-export-components
export function toLocalPoint(el: HTMLElement, clientX: number, clientY: number): PotionAimPoint {
  const rect = el.getBoundingClientRect()
  const scaleX = el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1
  const scaleY = el.offsetHeight > 0 ? rect.height / el.offsetHeight : 1
  return { x: (clientX - rect.left) / scaleX, y: (clientY - rect.top) / scaleY }
}

/**
 * 曲線の矢印の形（2 次ベジェ）。始点と終点の間を、上側へふくらませる。
 * 距離が長いほど大きく曲げ、近い時はほぼまっすぐ。
 */
// eslint-disable-next-line react-refresh/only-export-components
export function aimCurve(from: PotionAimPoint, to: PotionAimPoint) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
  // 進む向きに直交する向きのうち、上（y が小さい）側へふくらませる。
  let nx = length > 0 ? -dy / length : 0
  let ny = length > 0 ? dx / length : -1
  if (ny > 0) { nx = -nx; ny = -ny }
  const bend = Math.min(160, length * 0.28)
  const control = { x: mid.x + nx * bend, y: mid.y + ny * bend }
  // 終点での向き（矢じりの回転）。
  const angle = Math.atan2(to.y - control.y, to.x - control.x) * 180 / Math.PI
  return { control, angle, length }
}

export function PotionAimOverlay({ potionId, from, to, overTarget, side, onMove, onPick, onCancel }: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!rootRef.current) return
    onMove(event.clientX, event.clientY, toLocalPoint(rootRef.current, event.clientX, event.clientY))
  }

  const { control, angle, length } = aimCurve(from, to)
  const path = `M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}`

  return (
    <div
      ref={rootRef}
      className={`potion-aim${overTarget ? ' potion-aim--on-target' : ''}`}
      onPointerMove={handleMove}
      onPointerDown={event => {
        // 右クリックはやめる。左クリックはその位置の相手に使う（相手がいなければやめる）。
        if (event.button === 2) {
          event.preventDefault()
          onCancel()
          return
        }
        if (event.button !== 0) return
        event.preventDefault()
        onPick(event.clientX, event.clientY)
      }}
      onContextMenu={event => event.preventDefault()}
      role="dialog"
      aria-label="ポーションを使う相手を選ぶ"
    >
      <svg className="potion-aim__svg" aria-hidden="true">
        {length > 6 ? (
          <>
            <path className="potion-aim__trail" d={path} />
            <path className="potion-aim__line" d={path} />
            <polygon
              className="potion-aim__head"
              points="0,-11 22,0 0,11 5,0"
              transform={`translate(${to.x} ${to.y}) rotate(${angle}) translate(-20 0)`}
            />
          </>
        ) : null}
        <circle className="potion-aim__origin" cx={from.x} cy={from.y} r={24} />
      </svg>
      <img
        className="potion-aim__potion"
        src={potionIcon(potionId)}
        alt=""
        draggable={false}
        style={{ left: to.x, top: to.y }}
      />
      <div className="potion-aim__hint">
        {side === 'Enemy' ? '使う敵' : '使う味方'}をクリック（右クリック・Esc でやめる）
      </div>
    </div>
  )
}
