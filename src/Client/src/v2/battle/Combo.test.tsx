// コンボの表示: 「3COMBO」と「MAX 4」「NEXT 2」。5 つからは虹色とオーラになり、動きと閃光の設定に従う。
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BattleStateDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { comboView } from './battleModel'
import { ComboBadge } from './Combo'
import { state } from './testBattle'

const settings = vi.hoisted(() => ({ effectiveMotionLevel: 'full', flashesEnabled: true, screenShakeEnabled: true }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ ...settings }),
}))

const STAGE = { width: 1280, height: 720 }
/** 1 人と 1 体の時（広い）と、4 人と 3 体が向かい合う時（狭い）の、空いている幅。 */
const WIDE = { left: 420, right: 860 }
const TIGHT = { left: 562, right: 777 }
const view = (over: Partial<BattleStateDto>, room = WIDE) => {
  const now = state(over)
  return <TooltipHost><div className="kv-stage"><ComboBadge state={now} combo={comboView(now)} room={room} stage={STAGE} /></div></TooltipHost>
}
const open = (over: Partial<BattleStateDto>, room = WIDE) => {
  const shown = render(view(over, room))
  const find = (selector: string) => shown.container.querySelector<HTMLElement>(selector)!
  const badge = () => find('.kv-combo')
  const words = (part: string) => [...badge().querySelectorAll(`${part} [role="img"]`)].map(each => each.getAttribute('aria-label'))
  return { badge, find, main: () => words('.kv-combo__main'), sub: () => words('.kv-combo__sub'), turn: (next: Partial<BattleStateDto>) => shown.rerender(view(next, room)) }
}

const drawn = vi.fn()
beforeEach(() => {
  Object.assign(settings, { effectiveMotionLevel: 'full', flashesEnabled: true })
  drawn.mockClear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData: drawn,
  } as unknown as CanvasRenderingContext2D as never)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('コンボの字', () => {
  it('数と COMBO、下に MAX と NEXT を、同じドットの字で出す', () => {
    const { badge, main, sub } = open({ comboCount: 3, maxComboThisTurn: 4, lastPlayedOrigCost: 1 })
    expect(main()).toEqual(['3', 'COMBO'])
    expect(sub()).toEqual(['MAX 4', 'NEXT 2'])
    expect(badge().getAttribute('aria-label')).toBe('コンボ 3')
  })

  it('次のコストを問わない時は NEXT ANY。決まっていない時は、NEXT を出さない', () => {
    const free = open({ comboCount: 2, maxComboThisTurn: 2, lastPlayedOrigCost: 1, nextCardComboFreePass: true })
    expect(free.sub()).toEqual(['MAX 2', 'NEXT ANY'])
    free.turn({ comboCount: 0, maxComboThisTurn: 2, lastPlayedOrigCost: null })
    expect(free.main()).toEqual(['0', 'COMBO'])
    expect(free.sub()).toEqual(['MAX 2'])
    expect(free.badge().dataset.idle).toBeUndefined()
  })

  it('まだ 1 枚もつないでいない時は、薄く出して、下の段は隠す', () => {
    expect(open({ comboCount: 0, maxComboThisTurn: 0, lastPlayedOrigCost: null }).badge().dataset.idle).toBe('true')
  })

  it('人が並んで狭い時は、空いている所へ寄せて、入る大きさにする', () => {
    const { badge, main, find } = open({ comboCount: 12, maxComboThisTurn: 12 }, TIGHT)
    const [x, width] = [parseFloat(badge().style.left), parseFloat(find('.kv-combo .kv-combo__main').style.width)]
    expect(main()).toEqual(['12', 'COMBO'])
    expect([x - width / 2 >= TIGHT.left, x + width / 2 <= TIGHT.right]).toEqual([true, true])
    // オーラも、字と同じ所・同じ大きさ。人と体力を隠さないように、字とは別の、後ろの層に敷く。
    const light = find('.kv-combolight')
    expect(badge().contains(light)).toBe(false)
    expect([light.style.left, light.style.top]).toEqual([badge().style.left, badge().style.top])
    expect(find('.kv-combolight .kv-combo__main').style.width).toBe(`${width}px`)
  })

  it('いくつになっても、ほめ言葉やカタカナは出さない', () => {
    const shown = open({ comboCount: 1, maxComboThisTurn: 1 })
    for (const comboCount of [3, 5, 7, 10, 14]) {
      shown.turn({ comboCount, maxComboThisTurn: comboCount, lastPlayedOrigCost: 1 })
      expect(shown.main()).toEqual([String(comboCount), 'COMBO'])
      expect(shown.badge().textContent).toBe('')
    }
  })
})

describe('5 つからの虹とオーラ', () => {
  const parts = (badge: HTMLElement) => ({ glow: badge.parentElement!.querySelectorAll('.kv-combolight > .kv-combo__main > .kv-combo__glow').length, letters: badge.querySelectorAll('.kv-digits canvas').length })

  it('4 つまでは出さない。5 つからは、字が虹色になり、まわりにオーラが出る。切れたら消える', () => {
    const shown = open({ comboCount: 4, maxComboThisTurn: 4 })
    expect(parts(shown.badge())).toEqual({ glow: 0, letters: 0 })
    shown.turn({ comboCount: 5, maxComboThisTurn: 5 })
    expect(parts(shown.badge())).toEqual({ glow: 1, letters: 2 })
    shown.turn({ comboCount: 12, maxComboThisTurn: 12 })
    expect(parts(shown.badge())).toEqual({ glow: 1, letters: 2 })
    shown.turn({ comboCount: 0, maxComboThisTurn: 12 })
    expect(parts(shown.badge())).toEqual({ glow: 0, letters: 0 })
  })

  it.each([
    ['動きが標準で、閃光も出す', { effectiveMotionLevel: 'full', flashesEnabled: true }, true],
    ['閃光を止めている', { effectiveMotionLevel: 'full', flashesEnabled: false }, false],
    ['動きを控えめにしている', { effectiveMotionLevel: 'reduced', flashesEnabled: true }, false],
    ['動きなし', { effectiveMotionLevel: 'off', flashesEnabled: true }, false],
  ])('%s: 虹が流れるのは、動きが標準で、閃光も出す時だけ（止めていても、色と縁は出す）', (_name, chosen, runs) => {
    Object.assign(settings, chosen)
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    const { badge } = open({ comboCount: 6, maxComboThisTurn: 6 })
    expect(parts(badge())).toEqual({ glow: 1, letters: 2 })
    expect(frame.mock.calls.length > 0).toBe(runs)
    // 止めている時は、その場で 1 枚ずつ打つ（オーラと、数と、COMBO）。
    expect(drawn).toHaveBeenCalledTimes(runs ? 0 : 3)
  })
})
