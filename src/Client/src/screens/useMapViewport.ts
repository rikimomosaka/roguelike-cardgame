import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { RunSnapshotDto } from '../api/types'
import { hostMemberId } from '../party/partyView'
import { useRoom } from '../room/RoomContext'
import { isRoomRun } from '../room/roomView'
import { appendPoint, newStrokeId, penWidthAt, strokeFraction, upsertStroke, type RoomStroke } from '../room/strokes'
import { stageScale } from '../stage'

export const MAX_ROW = 16
export const MAP_TOOLS = '.map-screen__controls, .map-screen__draw-tools, .map-screen__key'

/** 地図の拡大率の範囲（2026-12-08 に 60〜200% から広げた）。 */
const MIN_ZOOM = 0.3
const MAX_ZOOM = 4

/** 線の点を足す最小の間隔（地図の層に対する割合）。細かすぎる点を送らない。 */
const MIN_STROKE_STEP = 0.003

// 表示位置は戦闘中も親画面で保持する。練習でも同じドラッグ・倍率・現在地復帰を使う。
export function useMapViewport(snap: RunSnapshotDto, viewedMemberId = '',
  activeBattleKey: string | null = null, peekMap = false, shownBattleKey: string | null = null) {
  const roomHub = useRoom()
  const roomRun = isRoomRun(snap.run)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [actBanner, setActBanner] = useState<number | null>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; startPan: { x: number; y: number } } | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const clampPan = useCallback((value: { x: number; y: number }, atZoom = zoom) => {
    const stage = stageRef.current
    if (!stage || stage.clientWidth <= 0 || stage.clientHeight <= 0) return value
    // The route is three viewports tall and intentionally allows the first and
    // last floor to be centred. These bounds keep the map recoverable without
    // preventing that edge-to-centre travel.
    const xLimit = 48 + stage.clientWidth * Math.max(0, atZoom - 1) * 0.5
    const yLimit = stage.clientHeight * 1.55 * atZoom
    return {
      x: Math.max(-xLimit, Math.min(xLimit, value.x)),
      y: Math.max(-yLimit, Math.min(yLimit, value.y)),
    }
  }, [zoom])

  const setZoomClamped = useCallback((next: number) => {
    const value = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next))
    setZoom(value)
    setPan(current => clampPan(current, value))
  }, [clampPan])

  // ソロのメモは同じランのマップで共有し、戦闘中もここに保持する。ルームには送らない。
  const [notes, setNotes] = useState<RoomStroke[]>([])
  const penMemberId = roomRun ? viewedMemberId : hostMemberId(snap.run)
  const strokes = roomRun ? roomHub.strokes : notes
  const undoStroke = () => roomRun ? roomHub.undoStroke(penMemberId) : setNotes(lines => lines.slice(0, -1))
  const clearStrokes = () => roomRun ? roomHub.clearStrokes(penMemberId) : setNotes([])
  const [penOn, setPenOn] = useState(false)
  const drawingRef = useRef<{ pointerId: number; stroke: RoomStroke } | null>(null)
  const drawPoint = (stage: HTMLElement, clientX: number, clientY: number) => {
    const inner = stage.querySelector('.map-screen__inner')
    return inner ? strokeFraction(inner.getBoundingClientRect(), clientX, clientY) : null
  }

  function onStagePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const captured = dragRef.current?.pointerId ?? drawingRef.current?.pointerId
    if (captured !== undefined && e.currentTarget.hasPointerCapture?.(captured)) return
    dragRef.current = null
    drawingRef.current = null
    setDragging(false)
    const target = e.target as HTMLElement
    if (target.closest(MAP_TOOLS)) return
    if (e.button === 2 || (penOn && e.button === 0)) {
      const point = drawPoint(e.currentTarget, e.clientX, e.clientY)
      if (!point) return
      e.preventDefault()
      drawingRef.current = {
        pointerId: e.pointerId,
        stroke: {
          id: newStrokeId(), memberId: penMemberId, act: snap.run.currentAct,
          // 描く人の画面ではいつも同じ太さ。縮小して引いた線ほど、地図の上では太い。
          width: penWidthAt(zoom), points: [point.x, point.y],
        },
      }
      e.currentTarget.setPointerCapture?.(e.pointerId)
      return
    }
    if (e.button !== 0 || target.closest('.map-screen__node')) return
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPan: pan,
    }
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function onStagePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drawing = drawingRef.current
    if (drawing) {
      if (drawing.pointerId !== e.pointerId) return
      const point = drawPoint(e.currentTarget, e.clientX, e.clientY)
      const points = point ? appendPoint(drawing.stroke.points, point.x, point.y, MIN_STROKE_STEP) : null
      if (!points) return
      // 描いている途中も、同じ ID で伸ばして流す（ほかの人の画面でも、引いている所が見える）。
      const stroke = { ...drawing.stroke, points }
      drawing.stroke = stroke
      if (roomRun) roomHub.drawStroke(stroke)
      else setNotes(lines => upsertStroke(lines, stroke))
      return
    }
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    // ポインターは画面座標、translate は拡大前の舞台座標。
    const scale = stageScale()
    setPan(clampPan({ x: d.startPan.x + dx / scale, y: d.startPan.y + dy / scale }))
  }

  function onStagePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if ((dragRef.current?.pointerId ?? drawingRef.current?.pointerId) !== e.pointerId) return
    drawingRef.current = null
    dragRef.current = null
    setDragging(false)
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture?.(e.pointerId)
    }
  }

  // Act transition: reset pan so START is centered. Show ACT X START banner for
  // 2s only when the player is currently AT the start node (i.e. the first
  // moment of an act, or when restoring a saved run that was paused at the
  // start). Mid-act snapshots — including saved runs resumed from anywhere
  // else on the map — must not show the banner.
  // Start node (row 0) sits at y% = 4 + 94 = 98 inside a 300%-tall inner container
  // that is offset top: -100%. So in body coords, start = -100% + 98% * 300% = 194%.
  // To center it at 50% of body, pan.y = 50% - 194% = -144% of body height.
  const currentActValue = snap.run.currentAct
  const startNodeId = snap.map.startNodeId
  const atStartNode = snap.run.currentNodeId === startNodeId
  useEffect(() => {
    const stage = stageRef.current
    if (stage) {
      const h = stage.clientHeight
      setPan({ x: 0, y: -1.44 * h })
    }
    setZoom(1)
    if (!atStartNode) {
      setActBanner(null)
      return
    }
    setActBanner(currentActValue)
    const t = window.setTimeout(() => setActBanner(null), 2000)
    return () => window.clearTimeout(t)
  }, [currentActValue, atStartNode])

  useEffect(() => {
    const onResize = () => setPan(current => clampPan(current))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [clampPan])
  // The stage is unmounted while the battle view is open and mounted again
  // after returning. Rebind the wheel handler to that new DOM node; a []
  // effect would keep the old (detached) node and zoom would stop working.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setZoom(z => {
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + (e.deltaY < 0 ? 0.1 : -0.1)))
        setPan(current => clampPan(current, next))
        return next
      })
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [activeBattleKey, peekMap, clampPan])


  // 現在地が変わったら（マスを進んだ・続きから再開した）、現在地を画面の中央に寄せる。
  // 寄せないと START が中央のままで、3 マス目から先の「次に進めるマス」が画面の上に隠れる。
  // 寄せるのは現在地が変わった時の 1 回だけ（その後に手で動かした位置はそのまま）。START にいる時は動かさない。
  // 戦闘中はマップを描いていないので、マップが戻って来た時に寄せる。
  const centeredNodeRef = useRef<number | null>(null)
  const currentNodeId = snap.run.currentNodeId
  useEffect(() => {
    const stage = stageRef.current
    if (!stage || stage.clientHeight <= 0 || centeredNodeRef.current === currentNodeId) return
    centeredNodeRef.current = currentNodeId
    if (currentNodeId === snap.map.startNodeId) return
    const node = snap.map.nodes.find(n => n.id === currentNodeId)
    if (!node) return
    const maxColumn = Math.max(1, ...snap.map.nodes.map(n => n.column))
    const x = 14 + (node.column / maxColumn) * 72
    const y = 4 + ((MAX_ROW - node.row) / MAX_ROW) * 94
    setPan(clampPan({
      x: (50 - x) / 100 * stage.clientWidth * zoom,
      y: (50 - (-100 + y * 3)) / 100 * stage.clientHeight * zoom,
    }))
  }, [currentNodeId, snap.map, activeBattleKey, peekMap, shownBattleKey, clampPan, zoom])

  return {
    actBanner, stageRef, pan, setPan, zoom, setZoomClamped, clampPan, dragging, penOn, setPenOn,
    onStagePointerDown, onStagePointerMove, onStagePointerUp, roomHub, roomRun, viewedMemberId,
    strokes, penMemberId, undoStroke, clearStrokes,
  }
}
