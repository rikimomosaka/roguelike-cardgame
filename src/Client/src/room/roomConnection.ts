import { HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr'
import { readAccountToken } from '../api/client'
import type { RoomStroke } from './strokes'

/**
 * ルームのハブ（/hubs/room）への接続。サーバーは「変わった」という知らせだけを送り、中身は今ある GET で取り直す。
 * 切れたら自動でつなぎ直す。つながり直した時は onRoomChanged・onRunChanged を 1 回ずつ呼ぶ
 * （切れていた間の知らせを取りこぼしているので、取り直させる）。
 */

export type RoomConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'

export type RoomHandlers = {
  /** 席・準備・在席が変わった。 */
  onRoomChanged?: () => void
  /** ランのセーブが変わった（行き先の票も含む）。 */
  onRunChanged?: () => void
  /** 戦闘が変わった。行動の記録の最後の番号つき。 */
  onBattleChanged?: (lastSequence: number) => void
  /** ほかの人が押した位置（舞台の左上からの割合 0〜1）。 */
  onPinned?: (memberId: string, screen: string, x: number, y: number) => void
  /** ほかの人がマップに線を引いた（描いている途中も、同じ ID で伸びて届く）。 */
  onDrawn?: (stroke: RoomStroke) => void
  /** ほかの人が線を消した。 */
  onStrokesRemoved?: (memberId: string, strokeIds: string[]) => void
  /** つないだ・つなぎ直した時の、ルームに残っている線の全部。 */
  onStrokes?: (strokes: RoomStroke[]) => void
  /** ルームが閉じた（finished = ランが終わった、hostLeft = ホストが戻らなかった、など）。 */
  onRoomClosed?: (reason: string) => void
  onConnectionState?: (state: RoomConnectionState) => void
}

export type RoomConnection = {
  /** 押した位置を、ほかの人へ流す（つながっている時だけ）。 */
  pin(screen: string, x: number, y: number): void
  /** マップに引いた線を、ほかの人へ流す（描いている途中も、同じ ID で送り直す）。 */
  draw(stroke: RoomStroke): void
  /** 自分が最後に引いた線を消す。 */
  undoStroke(): void
  /** 自分の線を全部消す。 */
  clearStrokes(): void
  /** 「戻りました」: CPU に替わっていた自分の操作を返してもらう。 */
  back(): void
  stop(): Promise<void>
}

const RESTART_DELAY_MS = 2000
const MAX_RETRY_DELAY_MS = 10_000

export function connectRoom(accountId: string, handlers: RoomHandlers): RoomConnection {
  const connection = new HubConnectionBuilder()
    .withUrl(`/hubs/room?accountId=${encodeURIComponent(accountId)}`, {
      // パスワードを設定済みのアカウントは、トークンで本人を確かめる（WebSocket では access_token として渡る）。
      accessTokenFactory: () => readAccountToken() ?? '',
    })
    // あきらめずにつなぎ直す（間隔は 0.5 秒から倍々で、最大 10 秒）。
    .withAutomaticReconnect({
      nextRetryDelayInMilliseconds: context =>
        Math.min(MAX_RETRY_DELAY_MS, 500 * 2 ** Math.min(context.previousRetryCount, 10)),
    })
    .configureLogging(LogLevel.Warning)
    .build()

  let stopped = false
  let everConnected = false
  let restartTimer: ReturnType<typeof setTimeout> | null = null

  const refetch = () => {
    handlers.onRoomChanged?.()
    handlers.onRunChanged?.()
  }

  connection.on('RoomChanged', () => handlers.onRoomChanged?.())
  connection.on('RunChanged', () => handlers.onRunChanged?.())
  connection.on('BattleChanged', (lastSequence: number) => handlers.onBattleChanged?.(lastSequence))
  connection.on('Pinned', (memberId: string, screen: string, x: number, y: number) =>
    handlers.onPinned?.(memberId, screen, x, y))
  connection.on('Drawn', (memberId: string, id: string, act: number, width: number, points: number[]) =>
    handlers.onDrawn?.({ id, memberId, act, width, points }))
  connection.on('StrokesRemoved', (memberId: string, strokeIds: string[]) =>
    handlers.onStrokesRemoved?.(memberId, strokeIds))
  connection.on('RoomClosed', (reason: string) => handlers.onRoomClosed?.(reason))

  connection.onreconnecting(() => handlers.onConnectionState?.('reconnecting'))
  // ルームに残っている線を取る（切れていた間に引かれた・消された分も、これで合う）。
  const fetchStrokes = () => {
    if (!handlers.onStrokes) return
    void connection.invoke<RoomStroke[]>('Strokes').then(
      strokes => { if (!stopped) handlers.onStrokes?.(strokes ?? []) },
      () => undefined,
    )
  }

  connection.onreconnected(() => {
    handlers.onConnectionState?.('connected')
    refetch()
    fetchStrokes()
  })
  connection.onclose(() => {
    if (stopped) return
    handlers.onConnectionState?.('disconnected')
    scheduleStart()
  })

  function scheduleStart() {
    if (stopped || restartTimer !== null) return
    restartTimer = setTimeout(() => {
      restartTimer = null
      void start()
    }, RESTART_DELAY_MS)
  }

  async function start() {
    if (stopped) return
    handlers.onConnectionState?.(everConnected ? 'reconnecting' : 'connecting')
    try {
      await connection.start()
      if (stopped) return
      handlers.onConnectionState?.('connected')
      // 最初の接続では取り直さない（画面が自分で最初の状態を取る）。切れた後のつなぎ直しでは取り直す。
      if (everConnected) refetch()
      everConnected = true
      fetchStrokes()
    } catch {
      if (stopped) return
      handlers.onConnectionState?.('disconnected')
      scheduleStart()
    }
  }

  void start()

  const sendWhenConnected = (method: string, ...args: unknown[]) => {
    if (connection.state !== HubConnectionState.Connected) return
    void connection.send(method, ...args).catch(() => undefined)
  }

  return {
    pin: (screen, x, y) => sendWhenConnected('Pin', screen, x, y),
    draw: stroke => sendWhenConnected('Draw', stroke.id, stroke.act, stroke.width, stroke.points),
    undoStroke: () => sendWhenConnected('UndoStroke'),
    clearStrokes: () => sendWhenConnected('ClearStrokes'),
    back: () => sendWhenConnected('Back'),
    stop: async () => {
      stopped = true
      if (restartTimer !== null) clearTimeout(restartTimer)
      restartTimer = null
      try {
        await connection.stop()
      } catch {
        // 止める途中の失敗は捨てる（もう使わない）。
      }
    },
  }
}
