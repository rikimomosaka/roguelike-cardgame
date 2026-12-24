// 決まった長さの間だけ打つ絵。終わりのこまを必ず打つこと（打たずに終わると、途中の絵が、画面に残る）。
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PaintLoop, type Painter } from './PaintLoop'

const settings = vi.hoisted(() => ({ flashesEnabled: true }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ ...settings }),
}))

let next: FrameRequestCallback | null = null
const paint = vi.fn<Painter>()
beforeEach(() => {
  settings.flashesEnabled = true
  next = null
  paint.mockClear()
  vi.spyOn(performance, 'now').mockReturnValue(0)
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => {
    next = run
    return 1
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData: () => {},
  } as unknown as CanvasRenderingContext2D as never)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
/** この時刻に、画面が書き換わった。 */
const frame = (now: number) => {
  const run = next
  next = null
  run?.(now)
}
const steps = () => paint.mock.calls.map(([, t]) => Math.round(t * 100) / 100)

describe('決まった長さの間だけ打つ絵', () => {
  it('こまの途中で終わりが来ても、終わりのこまを打ってから止まる', () => {
    render(<PaintLoop width={4} height={4} dot={4} ms={1010} paint={paint} />)
    for (const now of [0, 505, 1002, 1018]) frame(now)
    expect(steps()).toEqual([0, 0.5, 0.99, 1])
    expect(next).toBeNull()
  })

  it('同じこまの間は、打ち直さない', () => {
    render(<PaintLoop width={4} height={4} dot={4} ms={1000} paint={paint} />)
    for (const now of [0, 8, 16, 24, 40]) frame(now)
    expect(steps()).toEqual([0, 0.04])
  })

  it('動かさない時は、決めたこまを 1 度だけ打つ。閃光を止めている時は、筋が流れない', () => {
    render(<PaintLoop width={4} height={4} dot={4} ms={1000} paint={paint} still stillAt={0.6} />)
    expect(steps()).toEqual([0.6])
    expect(next).toBeNull()
    cleanup()
    paint.mockClear()
    settings.flashesEnabled = false
    render(<PaintLoop width={4} height={4} dot={4} ms={1000} paint={paint} />)
    for (const now of [0, 500, 1000]) frame(now)
    expect(paint.mock.calls.map(([, , ms]) => ms)).toEqual([0, 0, 0])
  })
})
