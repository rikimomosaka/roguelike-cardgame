import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { usePotionCatalog } from '../hooks/useCardCatalog'
import { potionTooltipContent } from './potionTooltip'
import { useTooltipTarget } from './Tooltip'
import { potionIcon } from '../presentation/assets'
import './PotionSlot.css'

type Props = {
  slotIndex: number
  potionId: string
  onDiscard: () => void
  /** 戦闘中の使用ハンドラ。指定されたときメニューに「使う」を表示する。 */
  onUse?: () => void
  outsideBattleUseOnly?: boolean
  usesThisTurn?: number
  /**
   * 使えるポーションを枠から直接ドラッグし始めた（「使う」を押さずに、2026-12-05〜）。
   * 押したまま少し動かすと呼ばれ、メニューは開かない。指定しなければドラッグしない。
   */
  onDragUse?: (clientX: number, clientY: number) => void
}

/** 押してからこれだけ動いたらドラッグとみなす（px）。 */
const DRAG_START_DISTANCE = 6

export function PotionSlot({
  slotIndex, potionId, onDiscard, onUse, outsideBattleUseOnly = false, usesThisTurn = 0, onDragUse,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(null)
  const iconRef = useRef<HTMLButtonElement>(null)
  // ドラッグにした時は、離した後に来るクリックでメニューを開かない。
  const suppressClickRef = useRef(false)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const filled = potionId !== ''
  // 強化形態（ID の末尾が "+"）。アイコンの右下に + を付ける。
  const upgraded = filled && potionId.endsWith('+')
  const { catalog: potionCatalog } = usePotionCatalog()
  const usageLimit = potionCatalog?.[potionId]?.usesPerTurn ?? 0
  const usageLimitReached = usageLimit > 0 && usesThisTurn >= usageLimit
  const canUse = onUse !== undefined && !usageLimitReached &&
    (!outsideBattleUseOnly || potionCatalog?.[potionId]?.usableOutsideBattle === true)
  const canDrag = canUse && onDragUse !== undefined
  const tooltipContent = useMemo(
    () => (filled ? potionTooltipContent(potionId, potionCatalog, usesThisTurn) : null),
    [filled, potionCatalog, potionId, usesThisTurn],
  )
  const tip = useTooltipTarget(tooltipContent)

  useEffect(() => () => dragCleanupRef.current?.(), [])

  useEffect(() => {
    if (!menuOpen || !iconRef.current) return
    const rect = iconRef.current.getBoundingClientRect()
    setMenuPos({ left: rect.right - 96, top: rect.bottom + 6 })
  }, [menuOpen])

  useEffect(() => {
    if (!menuOpen) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node | null
      if (iconRef.current && t && iconRef.current.contains(t)) return
      setMenuOpen(false)
    }
    window.addEventListener('mousedown', onDoc)
    return () => window.removeEventListener('mousedown', onDoc)
  }, [menuOpen])

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!canDrag || event.button !== 0) return
    dragCleanupRef.current?.()
    const startX = event.clientX
    const startY = event.clientY
    const onMove = (move: PointerEvent) => {
      if (Math.hypot(move.clientX - startX, move.clientY - startY) < DRAG_START_DISTANCE) return
      cleanup()
      suppressClickRef.current = true
      setMenuOpen(false)
      tip.onMouseLeave()
      onDragUse?.(move.clientX, move.clientY)
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      dragCleanupRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
    dragCleanupRef.current = cleanup
  }

  if (!filled) {
    return (
      <div
        className="potion-slot potion-slot--empty"
        aria-label={`スロット ${slotIndex + 1} (空)`}
      />
    )
  }

  return (
    <div
      className={`potion-slot${upgraded ? ' potion-slot--upgraded' : ''}${canDrag ? ' potion-slot--draggable' : ''}`}
      aria-label={`スロット ${slotIndex + 1}: ${potionId}`}
    >
      <button
        ref={iconRef}
        className="potion-slot__icon"
        onPointerDown={handlePointerDown}
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false
            return
          }
          setMenuOpen(v => !v)
        }}
        onMouseEnter={tip.onMouseEnter}
        onMouseMove={tip.onMouseMove}
        onMouseLeave={tip.onMouseLeave}
        onTouchStart={tip.onTouchStart}
        onTouchMove={tip.onTouchMove}
        onTouchEnd={tip.onTouchEnd}
        onTouchCancel={tip.onTouchCancel}
        aria-label={`ポーション: ${potionId}`}
      >
        <img src={potionIcon(potionId)} alt="" draggable={false} />
        {upgraded ? <span className="potion-slot__plus" aria-hidden="true">+</span> : null}
      </button>
      {menuOpen && menuPos && createPortal(
        <div
          className="potion-slot__menu"
          role="menu"
          style={{ left: menuPos.left, top: menuPos.top }}
          onMouseDown={e => e.stopPropagation()}
        >
          {canUse ? (
            <button
              type="button"
              onClick={() => {
                onUse()
                setMenuOpen(false)
              }}
            >
              使う
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onDiscard()
              setMenuOpen(false)
            }}
          >
            捨てる
          </button>
          <button type="button" onClick={() => setMenuOpen(false)}>キャンセル</button>
        </div>,
        document.body,
      )}
    </div>
  )
}
