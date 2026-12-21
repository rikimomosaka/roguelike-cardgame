import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { PackItem, PackPosition } from '../api/types'
import { stageScale } from '../stage'

type Grip = {
  pointerId: number
  id: number
  startX: number
  startY: number
  // 掴んだマス。品の左下を (0, 0) とする。
  offset: PackPosition
}

type Drag = {
  id: number
  left: number
  bottom: number
  // null は廃棄ゾーン、undefined は移動先の外。
  position?: PackPosition | 'hand' | null
  // 配置先の左下とは別に、ポインター直下のマスを占める個体を渡す。
  overId?: number
}

function destination(event: PointerEvent, grip: Grip): Pick<Drag, 'position' | 'overId'> {
  // ポインターを掴み元でキャプチャしているため、event.target は移動先にならない。
  const hit = document.elementFromPoint(event.clientX, event.clientY)
  if (!hit || !event.currentTarget.contains(hit)) return {}
  if (hit.closest('.pack-hand-drop')) return { position: 'hand' }
  if (hit.closest('.pack-tray')) return { position: null }
  const cell = hit.closest<HTMLElement>('[data-pack-x]')
  if (!cell) return {}
  return {
    overId: cell.dataset.packOwner == null ? undefined : Number(cell.dataset.packOwner),
    position: {
      x: Number(cell.dataset.packX) - grip.offset.x,
      y: Number(cell.dataset.packY) - grip.offset.y,
    },
  }
}

export function usePackDrag(cellSize: number, disabled: boolean,
  move: (id: number, position: PackPosition | 'hand' | null, overId?: number) => void) {
  const grip = useRef<Grip | null>(null)
  const [heldId, setHeldId] = useState<number>()
  const [drag, setDrag] = useState<Drag>()
  const suppressClick = useRef(false)

  function cancel() {
    grip.current = null
    setHeldId(undefined)
    setDrag(undefined)
  }

  useEffect(() => {
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [])

  function grab(event: PointerEvent<HTMLButtonElement>, item: PackItem, cell?: PackPosition) {
    if (event.button !== 0 || disabled || grip.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const rows = item.shape.split('/')
    const slot = (distance: number, size: number, count: number) =>
      size ? Math.max(0, Math.min(count - 1, Math.floor(distance * count / size))) : 0
    const offset = cell && item.position
      ? { x: cell.x - item.position.x, y: cell.y - item.position.y }
      : {
          x: slot(event.clientX - rect.left, rect.width, rows[0].length),
          y: slot(rect.bottom - event.clientY, rect.height, rows.length),
        }
    grip.current = {
      pointerId: event.pointerId, id: item.id, startX: event.clientX, startY: event.clientY, offset,
    }
    setHeldId(item.id)
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function track(event: PointerEvent) {
    const press = grip.current
    if (!press || press.pointerId !== event.pointerId) return
    if (disabled) return cancel()
    if (!suppressClick.current && Math.hypot(event.clientX - press.startX, event.clientY - press.startY) < 5) return
    suppressClick.current = true
    const layer = event.currentTarget.getBoundingClientRect()
    setDrag({
      id: press.id,
      left: (event.clientX - layer.left) / stageScale() - (press.offset.x + 0.5) * cellSize,
      bottom: (layer.bottom - event.clientY) / stageScale() - (press.offset.y + 0.5) * cellSize,
      ...destination(event, press),
    })
  }

  function release(event: PointerEvent) {
    const press = grip.current
    if (!press || press.pointerId !== event.pointerId) return
    cancel()
    if (!suppressClick.current || disabled) return
    const { position, overId } = destination(event, press)
    if (position !== undefined) move(press.id, position, overId)
  }

  function abort(event: PointerEvent) {
    if (grip.current?.pointerId === event.pointerId) cancel()
  }

  const handlers = {
    onPointerDownCapture: () => { if (!grip.current) suppressClick.current = false },
    onPointerMove: track,
    onPointerUp: release,
    onPointerCancel: abort,
    onLostPointerCapture: abort,
    onClickCapture(event: MouseEvent) {
      // ドロップ直後に掴み元へ届く click で再度移動しない。キー操作は通す。
      if (suppressClick.current && event.detail) {
        event.stopPropagation()
        event.preventDefault()
        suppressClick.current = false
      }
    },
  }
  return { heldId, drag, grab, cancel, handlers }
}
