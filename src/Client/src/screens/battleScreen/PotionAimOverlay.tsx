import { useEffect, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useCursorTooltip } from '../../components/Tooltip'
import type { TooltipContent } from '../../components/Tooltip'
import { cardArt, potionIcon, systemIcon } from '../../presentation/assets'
import './PotionAimOverlay.css'

/**
 * 対象を取るポーションの狙い（2026-12-04〜）。
 * 「使う」を選んだあと、ポーションの絵がカーソルに付いてきて、ポーションの枠から
 * カーソルまで曲線の矢印が伸びる。相手をクリックするとその相手に使う。
 * 相手のいない所をクリック・右クリック・Esc でやめる。
 *
 * 枠から直接ドラッグした時（mode='drag'、2026-12-05〜）は、離した所で使う（相手がいなければやめる）。
 * どちらの時も、ポーションの絵の隣にホルダーで出すのと同じ説明のウインドウを出す。
 *
 * 座標は戦闘画面（.battle-screen）のローカル座標。
 */
export type PotionAimPoint = { x: number; y: number }

type Props = {
  potionId: string
  card?: boolean
  /** 投げ始め（バックパックのボタンの中心）。 */
  from: PotionAimPoint
  /** カーソルの位置。 */
  to: PotionAimPoint
  /** 今カーソルが使える相手の上にあるか。 */
  overTarget: boolean
  /** click: 「使う」の後にクリックで選ぶ。drag: 枠から押したままドラッグし、離して使う。 */
  mode?: 'click' | 'drag'
  /** ポーションの説明（ホルダーで出すのと同じもの）。絵の隣に出す。 */
  tooltip?: TooltipContent | null
  /** 出した時のカーソルの画面座標（説明のウインドウを最初に置く位置）。 */
  startClient?: { x: number; y: number }
  onMove: (clientX: number, clientY: number, local: PotionAimPoint) => void
  onPick: (clientX: number, clientY: number) => void
  onCancel: () => void
}

/** 矢じりの長さ（先端 → 根元）。矢じりの先はちょうどカーソルの位置。 */
const AIM_HEAD_LENGTH = 22
/** 線の終わりを、カーソルからどれだけ手前にするか（太い影の丸い端まで矢じりの中に収まる長さ）。 */
const AIM_LINE_END_BACK = 16
/**
 * 説明のウインドウをカーソルからどれだけずらすか（画面座標）。ポーションの絵（カーソルの右下に 44px）の
 * 右隣に並ぶ位置（Tooltip がさらに 14px ずらして置く）。
 */
const TOOLTIP_SHIFT_X = 30
const TOOLTIP_SHIFT_Y = -12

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
  const radians = Math.atan2(to.y - control.y, to.x - control.x)
  const angle = radians * 180 / Math.PI
  // 線は矢じりの根元で止める（矢じりの先がいちばん前。線の丸い端が矢じりの先からはみ出さない）。
  const back = Math.min(AIM_LINE_END_BACK, length)
  const lineEnd = { x: to.x - Math.cos(radians) * back, y: to.y - Math.sin(radians) * back }
  return { control, angle, length, lineEnd }
}


export function PotionAimOverlay({
  potionId, card, from, to, overTarget, mode = 'click', tooltip = null, startClient, onMove, onPick, onCancel,
}: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  // 説明は描くたびに作り直されても同じ中身なら同じもの（ウインドウを出し直さない）。
  const tipName = tooltip?.name
  const tipRarity = tooltip?.rarity
  const tipDesc = tooltip?.desc
  const stableTooltip = useMemo<TooltipContent | null>(
    () => (tipName === undefined ? null : { name: tipName, rarity: tipRarity, desc: tipDesc ?? '' }),
    [tipName, tipRarity, tipDesc],
  )
  const tip = useCursorTooltip(stableTooltip)
  // 説明のウインドウを置いた最後の位置（中身が変わった時もそこに出し直す）。
  const tipPosRef = useRef<{ x: number; y: number } | null>(
    startClient ? { x: startClient.x + TOOLTIP_SHIFT_X, y: startClient.y + TOOLTIP_SHIFT_Y } : null,
  )
  const placeTip = (clientX: number, clientY: number) => {
    tipPosRef.current = { x: clientX + TOOLTIP_SHIFT_X, y: clientY + TOOLTIP_SHIFT_Y }
    tip.at(tipPosRef.current.x, tipPosRef.current.y)
  }
  // ウインドウのイベントから最新の関数を呼ぶため。
  const handlersRef = useRef({ onMove, onPick, onCancel, tip, placeTip })
  useEffect(() => {
    handlersRef.current = { onMove, onPick, onCancel, tip, placeTip }
  })

  // 出した時の位置に説明を出す（以後はカーソルに付いて動く）。
  useEffect(() => {
    const pos = tipPosRef.current
    if (pos) tip.at(pos.x, pos.y)
  }, [tip])

  // ドラッグ中は、押したままのポインターをウインドウで追う（タッチでは押した枠にイベントが行くため）。
  useEffect(() => {
    if (mode !== 'drag') return
    const move = (event: PointerEvent) => {
      const root = rootRef.current
      if (!root) return
      handlersRef.current.placeTip(event.clientX, event.clientY)
      handlersRef.current.onMove(event.clientX, event.clientY, toLocalPoint(root, event.clientX, event.clientY))
    }
    const up = (event: PointerEvent) => {
      handlersRef.current.tip.hide()
      handlersRef.current.onPick(event.clientX, event.clientY)
    }
    const cancel = () => {
      handlersRef.current.tip.hide()
      handlersRef.current.onCancel()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [mode])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (mode === 'drag' || !rootRef.current) return
    placeTip(event.clientX, event.clientY)
    onMove(event.clientX, event.clientY, toLocalPoint(rootRef.current, event.clientX, event.clientY))
  }

  const { control, angle, length, lineEnd } = aimCurve(from, to)
  const path = `M ${from.x} ${from.y} Q ${control.x} ${control.y} ${lineEnd.x} ${lineEnd.y}`

  return (
    <div
      ref={rootRef}
      className={`potion-aim potion-aim--${mode}${overTarget ? ' potion-aim--on-target' : ''}`}
      onPointerMove={handleMove}
      onPointerDown={event => {
        // 右クリックはやめる。左クリックはその位置の相手に使う（相手がいなければやめる）。
        if (event.button === 2) {
          event.preventDefault()
          onCancel()
          return
        }
        if (event.button !== 0 || mode === 'drag') return
        event.preventDefault()
        tip.hide()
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
              points={`0,-11 ${AIM_HEAD_LENGTH},0 0,11 5,0`}
              transform={`translate(${to.x} ${to.y}) rotate(${angle}) translate(${-AIM_HEAD_LENGTH} 0)`}
            />
          </>
        ) : null}
      </svg>
      <img
        className="potion-aim__potion"
        src={card ? cardArt(potionId) ?? systemIcon('deck') : potionIcon(potionId)}
        alt=""
        draggable={false}
        style={{ left: to.x, top: to.y }}
      />
    </div>
  )
}
