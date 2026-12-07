/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getCurrentRoom } from '../api/rooms'
import type { RoomDto } from '../api/types'
import { connectRoom, type RoomConnection, type RoomConnectionState } from './roomConnection'
import { lastStrokeIdOf, removeStrokes, upsertStroke, type RoomStroke } from './strokes'

/**
 * ルームにいる間の、共有の状態（席の一覧・接続の様子・ほかの人が押した位置）と、サーバーの知らせの受け口。
 * ロビーからランの終わりまで、1 本の接続を使い続ける。ルームにいない時（active = false）は何もしない。
 */

export type RoomPin = { screen: string; x: number; y: number; at: number }

export type RoomSignal = 'run' | 'battle'

export type RoomContextValue = {
  /** 自分が席にいるルーム。ルームにいない・まだ読めていない時は null。 */
  room: RoomDto | null
  connectionState: RoomConnectionState
  /** 最後に押した位置（メンバー → 位置。自分のも入る）。 */
  pins: Readonly<Record<string, RoomPin>>
  /** マップに引かれている線（全員ぶん。描いた順）。 */
  strokes: readonly RoomStroke[]
  /** 自分の線を置く（描いている途中も、同じ ID で呼び直す）。手元に出して、ほかの人へ流す。 */
  drawStroke: (stroke: RoomStroke) => void
  /** 自分が最後に引いた線を消す。 */
  undoStroke: (memberId: string) => void
  /** 自分の線を全部消す。 */
  clearStrokes: (memberId: string) => void
  /** 席の一覧を取り直す。 */
  refresh: () => Promise<RoomDto | null>
  /** 手元の席の一覧を入れ替える（自分の操作の応答を、知らせを待たずに出す）。 */
  setRoom: (room: RoomDto | null) => void
  /** 押した位置を、ほかの人へ流す。selfMemberId を渡すと、自分の画面にも自分のピンとして出す。 */
  sendPin: (screen: string, x: number, y: number, selfMemberId?: string) => void
  /** 「戻りました」（CPU に替わっていた自分の操作を返してもらう）。 */
  back: () => void
  /** ラン・戦闘が変わった知らせを受ける。戻り値で解除。 */
  subscribe: (signal: RoomSignal, listener: (lastSequence?: number) => void) => () => void
}

const IDLE: RoomContextValue = {
  room: null,
  connectionState: 'disconnected',
  pins: {},
  strokes: [],
  drawStroke: () => {},
  undoStroke: () => {},
  clearStrokes: () => {},
  refresh: async () => null,
  setRoom: () => {},
  sendPin: () => {},
  back: () => {},
  subscribe: () => () => {},
}

const RoomContext = createContext<RoomContextValue>(IDLE)

/** ルームの状態。ルームにいない時は room = null で、ほかは何もしない物が返る。 */
export function useRoom(): RoomContextValue {
  return useContext(RoomContext)
}

type Props = {
  accountId: string | null | undefined
  /** ルームの画面（ロビー・ルームのラン）にいる間だけ true。 */
  active: boolean
  /** ルームが閉じた・席が無くなった。理由: finished / hostLeft / closed など。 */
  onClosed?: (reason: string) => void
  children: ReactNode
}

export function RoomProvider({ accountId, active, onClosed, children }: Props) {
  const [room, setRoomState] = useState<RoomDto | null>(null)
  const [connectionState, setConnectionState] = useState<RoomConnectionState>('disconnected')
  const [pins, setPins] = useState<Record<string, RoomPin>>({})
  const [strokes, setStrokes] = useState<readonly RoomStroke[]>([])
  const connectionRef = useRef<RoomConnection | null>(null)
  const listenersRef = useRef<Record<RoomSignal, Set<(lastSequence?: number) => void>>>({
    run: new Set(),
    battle: new Set(),
  })
  const onClosedRef = useRef(onClosed)
  useEffect(() => { onClosedRef.current = onClosed }, [onClosed])
  const closedRef = useRef(false)

  const close = useCallback((reason: string) => {
    if (closedRef.current) return
    closedRef.current = true
    setRoomState(null)
    onClosedRef.current?.(reason)
  }, [])

  const refresh = useCallback((): Promise<RoomDto | null> => {
    if (!accountId || closedRef.current) return Promise.resolve(null)
    return getCurrentRoom(accountId).then(
      current => {
        if (closedRef.current) return null
        if (current === null) {
          // 席が無くなっていた（切れている間にルームが閉じた等）。
          close('closed')
          return null
        }
        setRoomState(current)
        return current
      },
      // 一時的に取れないだけなら、次の知らせ・つなぎ直しでまた取る。
      () => null,
    )
  }, [accountId, close])

  useEffect(() => {
    if (!active || !accountId) return
    closedRef.current = false
    const listeners = listenersRef.current
    void refresh()
    const connection = connectRoom(accountId, {
      onRoomChanged: () => { void refresh() },
      onRunChanged: () => { listeners.run.forEach(listener => listener()) },
      onBattleChanged: lastSequence => { listeners.battle.forEach(listener => listener(lastSequence)) },
      onPinned: (memberId, screen, x, y) =>
        setPins(previous => ({ ...previous, [memberId]: { screen, x, y, at: Date.now() } })),
      onDrawn: stroke => setStrokes(previous => upsertStroke(previous, stroke)),
      onStrokesRemoved: (_memberId, strokeIds) => setStrokes(previous => removeStrokes(previous, strokeIds)),
      onStrokes: setStrokes,
      onRoomClosed: reason => close(reason),
      onConnectionState: setConnectionState,
    })
    connectionRef.current = connection
    return () => {
      connectionRef.current = null
      void connection.stop()
      setRoomState(null)
      setPins({})
      setStrokes([])
      setConnectionState('disconnected')
    }
  }, [accountId, active, close, refresh])

  const value = useMemo<RoomContextValue>(() => ({
    room,
    connectionState,
    pins,
    strokes,
    drawStroke: stroke => {
      setStrokes(previous => upsertStroke(previous, stroke))
      connectionRef.current?.draw(stroke)
    },
    undoStroke: memberId => {
      setStrokes(previous => {
        const id = lastStrokeIdOf(previous, memberId)
        return id === null ? previous : removeStrokes(previous, [id])
      })
      connectionRef.current?.undoStroke()
    },
    clearStrokes: memberId => {
      setStrokes(previous => previous.filter(stroke => stroke.memberId !== memberId))
      connectionRef.current?.clearStrokes()
    },
    refresh,
    setRoom: setRoomState,
    sendPin: (screen, x, y, selfMemberId) => {
      if (selfMemberId) setPins(previous => ({ ...previous, [selfMemberId]: { screen, x, y, at: Date.now() } }))
      connectionRef.current?.pin(screen, x, y)
    },
    back: () => connectionRef.current?.back(),
    subscribe: (signal, listener) => {
      const listeners = listenersRef.current[signal]
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }), [connectionState, pins, refresh, room, strokes])

  return <RoomContext.Provider value={active ? value : IDLE}>{children}</RoomContext.Provider>
}
