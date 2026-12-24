// つかんで動かす操作の終わり方。離した所の座標で決まり、舞台の外・取り消し・よそ見では、何も起きない。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inStage, startGrip } from './grip'

const STAGE = { width: 1280, height: 720 }
type At = { x: number; y: number }
type Over = Partial<PointerEventInit>

let calls: { moves: At[]; drops: At[]; ends: [boolean, boolean][] }
let allow = true
let stop = () => {}

function grab(over: Over = {}) {
  calls = { moves: [], drops: [], ends: [] }
  stop = startGrip({ pointerId: 1, clientX: 400, clientY: 600, ...over }, () => null, () => STAGE, {
    onMove: (at) => {
      calls.moves.push(at)
      return allow
    },
    onDrop: (at) => { calls.drops.push(at) },
    onEnd: (held, cancelled) => { calls.ends.push([held, cancelled]) },
  })
}
const send = (type: string, { x, y }: At, over: Over = {}) => {
  const event = new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, bubbles: true, cancelable: true, ...over })
  window.dispatchEvent(event)
  return event
}
const move = (at: At, over?: Over) => send('pointermove', at, over)
const up = (at: At, over?: Over) => send('pointerup', at, over)

beforeEach(() => { allow = true })
afterEach(() => {
  stop()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('離した所で決まる', () => {
  it('最後に動いた所ではなく、離した所の座標を渡す', () => {
    grab()
    move({ x: 500, y: 300 })
    up({ x: 640, y: 610 })
    expect(calls.drops).toEqual([{ x: 640, y: 610 }])
    expect(calls.ends).toEqual([[true, false]])
  })

  it('速く払って、動いた知らせが 1 度も来なくても、つかんで離したとみなす', () => {
    grab()
    up({ x: 700, y: 200 })
    expect(calls.moves).toEqual([{ x: 700, y: 200 }])
    expect(calls.drops).toEqual([{ x: 700, y: 200 }])
    expect(calls.ends).toEqual([[true, false]])
  })

  it('つかむのを断られたら、速く払っても離したことにならない', () => {
    allow = false
    grab()
    up({ x: 700, y: 200 })
    expect(calls.drops).toEqual([])
    expect(calls.ends).toEqual([[false, true]])
  })

  it('ほとんど動かさずに離したら、つかんでいない（押しただけ）', () => {
    grab()
    move({ x: 404, y: 603 })
    up({ x: 405, y: 604 })
    expect(calls.moves).toEqual([])
    expect(calls.drops).toEqual([])
    expect(calls.ends).toEqual([[false, false]])
  })
})

describe('舞台の外', () => {
  it.each([[-3, 300], [1284, 300], [600, -5], [600, 724]])('(%i, %i) で離すと、やめたことになる', (x, y) => {
    grab()
    move({ x: 640, y: 300 })
    up({ x, y })
    expect(calls.drops).toEqual([])
    expect(calls.ends).toEqual([[true, true]])
  })

  it('舞台の端は、舞台の中', () => {
    expect([{ x: 0, y: 0 }, { x: 1280, y: 720 }].every(at => inStage(at, STAGE))).toBe(true)
    expect([{ x: -0.5, y: 10 }, { x: 10, y: 720.5 }].some(at => inStage(at, STAGE))).toBe(false)
  })

  it('外へ出てから戻って離せば、使える', () => {
    grab()
    move({ x: -40, y: 300 })
    move({ x: 640, y: 300 })
    up({ x: 640, y: 300 })
    expect(calls.drops).toEqual([{ x: 640, y: 300 }])
  })
})

describe('途中でやめる', () => {
  const reasons: [string, () => void][] = [
    ['取り消し（電話が来た・ブラウザーが指を取り上げた）', () => { send('pointercancel', { x: 640, y: 300 }) }],
    ['ほかの窓へ移った', () => { window.dispatchEvent(new Event('blur')) }],
    ['画面が隠れた', () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    }],
    ['画面の大きさ・向きが変わった', () => { window.dispatchEvent(new Event('resize')) }],
    ['Esc', () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })) }],
    ['マウスの右ボタン', () => { send('contextmenu', { x: 640, y: 300 }, { pointerType: 'mouse' }) }],
    ['窓の外でボタンを離していた', () => { move({ x: 640, y: 300 }, { pointerType: 'mouse', buttons: 0 }) }],
    ['上に別の画面が開いた', () => { document.body.append(Object.assign(document.createElement('div'), { className: 'kv-overlay' })) }],
  ]
  it.each(reasons)('%s: その後で離しても、何も起きない', (_, cancel) => {
    grab()
    move({ x: 640, y: 300 }, { pointerType: 'mouse', buttons: 1 })
    cancel()
    up({ x: 640, y: 300 })
    expect(calls.drops).toEqual([])
    expect(calls.ends).toEqual([[true, true]])
  })

  it('つかむ前に取り消されたら、つかんでいなかったことになる', () => {
    grab()
    send('pointercancel', { x: 400, y: 600 })
    up({ x: 640, y: 300 })
    expect(calls).toEqual({ moves: [], drops: [], ends: [[false, true]] })
  })

  it('指の長押しで出るメニューは止めるだけ。そのまま動かして使える', () => {
    grab({ pointerType: 'touch' })
    const menu = send('contextmenu', { x: 400, y: 600 }, { pointerType: 'touch' })
    expect(menu.defaultPrevented).toBe(true)
    move({ x: 640, y: 300 })
    up({ x: 640, y: 300 })
    expect(calls.drops).toEqual([{ x: 640, y: 300 }])
  })
})

describe('別の指', () => {
  it('動かしても、離しても、取り消されても、つかんでいる物は変わらない', () => {
    grab()
    move({ x: 640, y: 300 })
    move({ x: 100, y: 100 }, { pointerId: 2 })
    up({ x: 100, y: 100 }, { pointerId: 2 })
    send('pointercancel', { x: 100, y: 100 }, { pointerId: 3 })
    expect(calls.ends).toEqual([])
    expect(calls.moves).toEqual([{ x: 640, y: 300 }])
    up({ x: 650, y: 310 })
    expect(calls.drops).toEqual([{ x: 650, y: 310 }])
    expect(calls.ends).toEqual([[true, false]])
  })
})
