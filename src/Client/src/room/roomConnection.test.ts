import { beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (...args: unknown[]) => void

const fake = vi.hoisted(() => ({
  url: '' as string,
  options: null as { accessTokenFactory?: () => string | Promise<string> } | null,
  handlers: new Map<string, (...args: unknown[]) => void>(),
  onreconnected: null as null | (() => void),
  onreconnecting: null as null | (() => void),
  onclose: null as null | (() => void),
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  send: vi.fn(async () => {}),
  invoke: vi.fn(async (): Promise<unknown> => []),
  state: 'Connected',
}))

vi.mock('@microsoft/signalr', () => {
  class HubConnectionBuilder {
    withUrl(url: string, options: typeof fake.options) {
      fake.url = url
      fake.options = options
      return this
    }
    withAutomaticReconnect() { return this }
    configureLogging() { return this }
    build() {
      return {
        on: (name: string, handler: Handler) => { fake.handlers.set(name, handler) },
        onreconnected: (cb: () => void) => { fake.onreconnected = cb },
        onreconnecting: (cb: () => void) => { fake.onreconnecting = cb },
        onclose: (cb: () => void) => { fake.onclose = cb },
        start: fake.start,
        stop: fake.stop,
        send: fake.send,
        invoke: fake.invoke,
        get state() { return fake.state },
      }
    }
  }
  return {
    HubConnectionBuilder,
    HubConnectionState: { Connected: 'Connected' },
    LogLevel: { Warning: 3 },
  }
})

import { connectRoom } from './roomConnection'

describe('connectRoom', () => {
  beforeEach(() => {
    fake.handlers.clear()
    fake.start.mockClear()
    fake.send.mockClear()
    fake.invoke.mockReset()
    fake.invoke.mockResolvedValue([])
    localStorage.clear()
  })

  it('つながり直した時に onRoomChanged と onRunChanged を 1 回ずつ呼ぶ', async () => {
    const onRoomChanged = vi.fn()
    const onRunChanged = vi.fn()
    connectRoom('alice', { onRoomChanged, onRunChanged })
    await vi.waitFor(() => expect(fake.start).toHaveBeenCalledTimes(1))
    expect(onRoomChanged).not.toHaveBeenCalled()

    fake.onreconnected?.()

    expect(onRoomChanged).toHaveBeenCalledTimes(1)
    expect(onRunChanged).toHaveBeenCalledTimes(1)
  })

  it('トークンを access_token として渡す', async () => {
    localStorage.setItem('rcg.accountToken', 'secret-token')
    connectRoom('alice', {})
    expect(fake.url).toBe('/hubs/room?accountId=alice')
    expect(await fake.options?.accessTokenFactory?.()).toBe('secret-token')
  })

  it('サーバーの知らせを、それぞれの受け手へ渡す', () => {
    const onBattleChanged = vi.fn()
    const onPinned = vi.fn()
    const onRoomClosed = vi.fn()
    connectRoom('alice', { onBattleChanged, onPinned, onRoomClosed })

    fake.handlers.get('BattleChanged')?.(12)
    fake.handlers.get('Pinned')?.('player:1', 'map', 0.25, 0.5)
    fake.handlers.get('RoomClosed')?.('hostLeft')

    expect(onBattleChanged).toHaveBeenCalledWith(12)
    expect(onPinned).toHaveBeenCalledWith('player:1', 'map', 0.25, 0.5)
    expect(onRoomClosed).toHaveBeenCalledWith('hostLeft')
  })

  it('pin は、つながっている時だけ送る', async () => {
    const connection = connectRoom('alice', {})
    await vi.waitFor(() => expect(fake.start).toHaveBeenCalled())
    connection.pin('map', 0.1, 0.2)
    expect(fake.send).toHaveBeenCalledWith('Pin', 'map', 0.1, 0.2)
  })

  it('線: つないだ時・つなぎ直した時に残っている線を取り、ほかの人の線・消した知らせを渡す', async () => {
    const kept = [{ id: 'a', memberId: 'player:1', act: 1, width: 4, points: [0.1, 0.1, 0.2, 0.2] }]
    fake.invoke.mockResolvedValue(kept)
    const onStrokes = vi.fn()
    const onDrawn = vi.fn()
    const onStrokesRemoved = vi.fn()
    connectRoom('alice', { onStrokes, onDrawn, onStrokesRemoved })
    await vi.waitFor(() => expect(onStrokes).toHaveBeenCalledWith(kept))
    expect(fake.invoke).toHaveBeenCalledWith('Strokes')

    fake.onreconnected?.()
    await vi.waitFor(() => expect(onStrokes).toHaveBeenCalledTimes(2))

    fake.handlers.get('Drawn')?.('player:1', 'b', 1, 6, [0.3, 0.3, 0.4, 0.4])
    fake.handlers.get('StrokesRemoved')?.('player:1', ['a'])
    expect(onDrawn).toHaveBeenCalledWith({ id: 'b', memberId: 'player:1', act: 1, width: 6, points: [0.3, 0.3, 0.4, 0.4] })
    expect(onStrokesRemoved).toHaveBeenCalledWith('player:1', ['a'])
  })

  it('線: 引く・ひとつ戻す・全部消すを送る', async () => {
    const connection = connectRoom('alice', {})
    await vi.waitFor(() => expect(fake.start).toHaveBeenCalled())
    connection.draw({ id: 's1', memberId: 'player:0', act: 2, width: 8, points: [0.1, 0.2, 0.3, 0.4] })
    connection.undoStroke()
    connection.clearStrokes()

    expect(fake.send).toHaveBeenCalledWith('Draw', 's1', 2, 8, [0.1, 0.2, 0.3, 0.4])
    expect(fake.send).toHaveBeenCalledWith('UndoStroke')
    expect(fake.send).toHaveBeenCalledWith('ClearStrokes')
  })
})
