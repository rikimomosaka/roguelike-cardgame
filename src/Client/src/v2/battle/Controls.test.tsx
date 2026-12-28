// エナジーの器: 揺れる時も、跳ねる時も、中の数字が同じ親ごと動く（数字だけが止まって見えない）。
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipHost } from '../../components/Tooltip'
import { themeOf } from '../ui/heroThemes'
import { PowerConsole, TurnControls } from './Controls'
import { hudSpot } from './hudSpots'
import type { SkillView } from './battleModel'
import { state } from './testBattle'

const css = readFileSync('src/v2/styles/battle.css', 'utf8').replaceAll('\r\n', '\n')
const open = (energy: number) => {
  const { container } = render(
    <TooltipHost>
      <div className="kv-stage"><div className="kv-battle">
        <PowerConsole state={state({ energy, energyPerTurn: 3 })} skills={[]} stage={{ width: 1280, height: 720 }} theme={themeOf('default')} onSkill={vi.fn()} onTrace={null} />
      </div></div>
    </TooltipHost>,
  )
  return container.querySelector<HTMLElement>('.kv-energy')!
}
afterEach(cleanup)

it('ゲージの数字は棒と目印より手前に出し、記録を開く操作を遮らない', () => {
  const power = open(3).closest('.kv-power')!
  const digits = power.querySelector('.kv-gauge__head .kv-digits')!
  const mark = power.querySelector('.kv-gauge__bar i')!
  mark.setAttribute('data-mark', 'ultimate')
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  try {
    const number = getComputedStyle(digits)
    expect(number.position).toBe('relative')
    expect(Number(number.zIndex)).toBeGreaterThan(Number(getComputedStyle(mark).zIndex))
    expect(number.pointerEvents).toBe('none')
  } finally {
    style.remove()
  }
})

describe('エナジーの器と数字', () => {
  it.each([[0, '0'], [3, '3'], [5, '5'], [12, '12']])('エナジー %i: 器の絵と数字は、同じ親の中にある', (energy, text) => {
    const vessel = open(energy)
    expect(vessel.querySelector('.kv-energy__gem')).not.toBeNull()
    expect(vessel.querySelector('.kv-digits')?.getAttribute('aria-label')).toBe(text)
    expect(vessel.dataset.empty).toBe(energy === 0 ? 'true' : undefined)
  })

  it('ふだんの揺れは、親にだけ付ける', () => {
    const swaying = [...css.matchAll(/^(\.kv-energy[^{]*?)\s*\{([^}]*)\}/gm)].filter(([, , body]) => body.includes('kv-sway')).map(([, selector]) => selector)
    expect(swaying).toEqual(['.kv-energy'])
  })

  it('増えた時に跳ねるのも、親ごと', () => {
    const vessel = open(4)
    const moved: Element[] = []
    const animate = function (this: Element) {
      moved.push(this)
      return { cancel: () => {} } as Animation
    }
    Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true })
    try {
      hudSpot('vessel', 'full')?.glow()
      expect(moved).toEqual([vessel])
    } finally {
      Reflect.deleteProperty(Element.prototype, 'animate')
    }
  })
})

describe('戦技・奥義を見ている間の、ゲージの予告', () => {
  const view = (id: SkillView['id'], gaugeCost: number, reason: string | null): SkillView => ({
    id, kind: id === 'tactical' ? '戦技' : '奥義', name: id, description: '', gaugeCost, energyCost: 0, filled: 1, reason,
  })
  const console = (skills: readonly SkillView[], comboGauge = 5) => {
    const { container } = render(
      <TooltipHost>
        <div className="kv-stage"><div className="kv-battle">
          <PowerConsole state={state({ comboGauge })} skills={skills} stage={{ width: 1280, height: 720 }} theme={themeOf('default')} onSkill={vi.fn()} onTrace={null} />
        </div></div>
      </TooltipHost>,
    )
    const gauge = container.querySelector<HTMLElement>('.kv-gauge')!
    return {
      gauge,
      button: (id: SkillView['id']) => container.querySelector<HTMLElement>(`.kv-skill[data-skill='${id}']`)!,
      spent: () => [...gauge.querySelectorAll('.kv-gauge__bar i')].flatMap((tick, index) => tick.hasAttribute('data-spend') ? [index + 1] : []),
    }
  }

  it('使える技にカーソルを合わせると、使うと減る目盛りと数が出て、離すと消える。今の数字は、そのまま前に出ている', () => {
    const { gauge, button, spent } = console([view('tactical', 2, null), view('ultimate', 6, 'ゲージ不足 5/6')])
    expect(spent()).toEqual([])
    fireEvent.mouseEnter(button('tactical'))
    expect(spent()).toEqual([4, 5])
    expect(gauge.dataset.spend).toBe('2')
    expect(gauge.querySelector('.kv-gauge__spend')?.textContent).toBe('-2')
    expect(gauge.querySelector('.kv-gauge__head .kv-digits')?.getAttribute('aria-label')).toBe('5')
    expect(gauge.getAttribute('aria-valuenow')).toBe('5')
    fireEvent.mouseLeave(button('tactical'))
    expect(spent()).toEqual([])
    expect(gauge.dataset.spend).toBeUndefined()
    expect(gauge.querySelector('.kv-gauge__spend')).toBeNull()
  })

  it('使えない技（ゲージ不足など）では、何も出さない', () => {
    const { gauge, button, spent } = console([view('tactical', 2, 'READY 中（解除すると使えます）'), view('ultimate', 6, 'ゲージ不足 5/6')])
    for (const id of ['tactical', 'ultimate'] as const) {
      fireEvent.mouseEnter(button(id))
      expect(spent()).toEqual([])
      expect(gauge.dataset.spend).toBeUndefined()
      expect(gauge.querySelector('.kv-gauge__spend')).toBeNull()
      fireEvent.mouseLeave(button(id))
    }
  })

  it('キーでフォーカスした時も出て、外れると消える。指では、押さえている間だけ', () => {
    const { button, spent } = console([view('tactical', 2, null), view('ultimate', 5, null)])
    // 押した時のフォーカスでは出さない（:focus-visible を見ている。jsdom はボタンの :focus-visible を知らないので、答えを差し替える）。
    const byKey = vi.spyOn(button('ultimate'), 'matches')
    byKey.mockReturnValue(false)
    act(() => button('ultimate').focus())
    expect(spent()).toEqual([])
    act(() => button('ultimate').blur())
    byKey.mockReturnValue(true)
    act(() => button('ultimate').focus())
    expect(spent()).toEqual([1, 2, 3, 4, 5])
    act(() => button('ultimate').blur())
    expect(spent()).toEqual([])
    byKey.mockRestore()
    fireEvent.touchStart(button('tactical'), { touches: [{ clientX: 10, clientY: 10 }] })
    expect(spent()).toEqual([4, 5])
    fireEvent.touchEnd(button('tactical'))
    expect(spent()).toEqual([])
  })

  it('予告の目盛りは、数字より後ろ（数字は前面のまま）', () => {
    expect(css).toMatch(/\.kv-gauge__bar i\[data-spend\]::before \{[^}]*animation: kv-gauge-spend/)
    const { gauge, button } = console([view('tactical', 2, null)])
    fireEvent.mouseEnter(button('tactical'))
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    try {
      const number = getComputedStyle(gauge.querySelector('.kv-gauge__head .kv-digits')!)
      const tick = getComputedStyle(gauge.querySelector('.kv-gauge__bar i[data-spend]')!)
      expect(Number(number.zIndex)).toBeGreaterThan(Number(tick.zIndex) || 0)
    } finally {
      style.remove()
    }
  })
})

describe('READY と AUTO の並び', () => {
  const turn = (auto: boolean, over: Partial<Parameters<typeof TurnControls>[0]> = {}) => render(
    <TooltipHost>
      <div className="kv-stage"><div className="kv-battle">
        <TurnControls stage={{ width: 1280, height: 720 }} ready={false} playing={false} disabled={false} calling={false} autoReserved={false} autoRunning={false}
          advance={null} onReady={vi.fn()} onAuto={auto ? vi.fn() : undefined} onSkip={vi.fn()} {...over} />
      </div></div>
    </TooltipHost>,
  ).container
  /** 書いてある CSS を入れた時の、ボタンの上の端（px）。小さい画面は html[data-compact]。 */
  const topOf = (element: Element) => Number.parseFloat(getComputedStyle(element).top)
  const withCss = (compact: boolean, check: () => void) => {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    document.documentElement.toggleAttribute('data-compact', compact)
    try { check() } finally {
      style.remove()
      document.documentElement.removeAttribute('data-compact')
    }
  }

  it.each([false, true])('AUTO が上、READY が下。読む順（Tab の順）も上から（小さい画面 %s）', compact => {
    const box = turn(true)
    const buttons = [...box.querySelectorAll('.kv-turnbox > button')].map(button => button.className)
    expect(buttons).toEqual(['kv-auto', 'kv-ready'])
    withCss(compact, () => {
      const [auto, ready] = [box.querySelector('.kv-auto')!, box.querySelector('.kv-ready')!]
      expect(topOf(auto)).toBe(0)
      // AUTO の下の端より下に、READY の上の端。
      expect(topOf(ready)).toBeGreaterThanOrEqual(topOf(auto) + Number.parseFloat(getComputedStyle(auto).height))
    })
  })

  it.each([false, true])('AUTO が出ないアカウントでも、READY の場所は同じ（上の段を空けておく。小さい画面 %s）', compact => {
    const [withAuto, without] = [turn(true), turn(false)]
    expect(without.querySelector('.kv-auto')).toBeNull()
    withCss(compact, () => {
      const top = topOf(withAuto.querySelector('.kv-ready')!)
      expect(top).toBeGreaterThan(0)
      expect(topOf(without.querySelector('.kv-ready')!)).toBe(top)
    })
    // 場所は、AUTO があるかどうかで変えない（:has・隣のセレクターで READY を動かさない）。
    expect(css).not.toMatch(/\.kv-auto\s*[+~]\s*\.kv-ready|:has\(\.kv-auto\)|\.kv-ready:(first|only|last)-child/)
  })

  it('全員 CPU の時の「進める」・READY の後の「解除」も、同じ下の段', () => {
    const boxes = [turn(false), turn(true, { ready: true }), turn(true, { advance: { now: true } })]
    withCss(false, () => {
      const tops = boxes.map(box => topOf(box.querySelector('.kv-ready')!))
      expect(new Set(tops).size).toBe(1)
    })
    expect(boxes[2].querySelector('.kv-ready')).toHaveTextContent('進める')
  })

  it('READY を促す槍と「演出を省略」は、下の段の READY の高さにそろえる', () => {
    const box = turn(true, { calling: true, playing: true })
    withCss(false, () => {
      const ready = topOf(box.querySelector('.kv-ready')!)
      for (const selector of ['.kv-turnbox__call', '.kv-turnbox__skip']) {
        const top = topOf(box.querySelector(selector)!)
        expect(top).toBeGreaterThanOrEqual(ready)
        expect(top).toBeLessThan(ready + 54)
      }
    })
  })
})
