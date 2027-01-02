// エナジーの器: 揺れる時も、跳ねる時も、中の数字が同じ親ごと動く（数字だけが止まって見えない）。
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CombatActorDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BASE, FOE, HERO_THEMES, themeOf, type HeroTheme } from '../ui/heroThemes'
import { Pile, PowerConsole, TurnControls } from './Controls'
import { hudSpot } from './hudSpots'
import type { SkillView } from './battleModel'
import { actor, state } from './testBattle'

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

describe('位相のオーラ（静・動を持つ器 = シオンのエナジー）', () => {
  const shion = themeOf('striker_shion')
  type Look = { phase?: CombatActorDto['phase']; energy?: number; theme?: HeroTheme; owner?: CombatActorDto }
  const desk = ({ phase, energy = 3, theme = shion, owner }: Look = {}) => (
    <TooltipHost>
      <div className="kv-stage"><div className="kv-battle">
        <PowerConsole state={state({ energy, energyPerTurn: 3, allies: [actor('hero', { definitionId: 'hero', phase })] })} skills={[]} stage={{ width: 1280, height: 720 }}
          theme={theme} onSkill={vi.fn()} onTrace={null} owner={owner} />
      </div></div>
    </TooltipHost>
  )
  const read = (container: HTMLElement) => {
    const vessel = container.querySelector<HTMLElement>('.kv-energy')!
    return { vessel, gem: vessel.querySelector<HTMLElement>('.kv-energy__gem')!, aura: vessel.querySelector<HTMLElement>('.kv-energy__aura') }
  }
  /** battle.css の決まりを、セレクターと中身に分ける（@keyframes の中は、こまの % がセレクターになる）。 */
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }))
  const bodyOf = (selector: string) => rules.find(rule => rule.selector === selector)?.body ?? ''

  it('静でも動でも、器の絵は同じ物のまま。位相で切り替わるのは、オーラの色だけ', () => {
    const { container, rerender } = render(desk({ phase: 'calm' }))
    const calm = read(container)
    expect([calm.vessel.dataset.phase, calm.vessel.dataset.empty]).toEqual(['calm', undefined])
    expect(calm.aura).not.toBeNull()
    rerender(desk({ phase: 'motion' }))
    const motion = read(container)
    expect(motion.vessel.dataset.phase).toBe('motion')
    expect(motion.aura).not.toBeNull()
    // 器の絵は作り直さない（回さない・動かさない）。オーラは作り直して、切り替わりの光を 1 回出す。
    expect(motion.gem).toBe(calm.gem)
    expect(motion.aura).not.toBe(calm.aura)
    // オーラは器の絵の下（先に置く）。押す所ではない。
    expect([...motion.vessel.children].map(node => node.className.split(' ')[0])).toEqual(['kv-energy__aura', 'kv-energy__gem', 'kv-energy__num'])
    expect(bodyOf('.kv-energy__aura')).toContain('pointer-events: none')
  })

  it('器の絵は、ふだんの絵と使い切りの絵の 2 つだけ。位相で替える絵も、回す動きも無い', () => {
    const gem = rules.filter(rule => rule.selector.includes('.kv-energy__gem'))
    expect(gem.length).toBeGreaterThan(0)
    expect([...new Set(gem.flatMap(rule => [...rule.body.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name)))].sort()).toEqual(['--kv-energy', '--kv-energy-low'])
    expect(gem.filter(rule => /data-phase|data-orb/.test(rule.selector) || /animation|rotate|transform|filter/.test(rule.body))).toEqual([])
    expect(css).not.toMatch(/energy-alt|kv-orb-turn|data-orb/)
  })

  it('オーラの色は、静 = 青 #3A80F5、動 = 赤 #E93B36。どちらの位相でも出る', () => {
    expect(bodyOf(".kv-energy[data-phase='calm']")).toContain('--kv-phase: #3A80F5;')
    expect(bodyOf(".kv-energy[data-phase='motion']")).toContain('--kv-phase: #E93B36;')
    // 内の段は位相の色そのまま、外の段はその色を薄めた物。どちらの位相も、同じ決まりで出す。
    expect(bodyOf('.kv-energy__aura')).toContain('filter: var(--kv-phase-ring) var(--kv-phase-ring-far);')
    expect(bodyOf('.kv-energy[data-phase]')).toMatch(/--kv-phase-ring: (drop-shadow\([^)]*var\(--kv-phase\)\)\s*){4};/)
  })

  it('使い切り: 器は暗い絵、オーラは弱めて残す（位相の色は分かる）', () => {
    for (const phase of ['calm', 'motion'] as const) {
      const { vessel, aura } = read(render(desk({ phase, energy: 0 })).container)
      expect([vessel.dataset.empty, vessel.dataset.phase]).toEqual(['true', phase])
      expect(aura).not.toBeNull()
      cleanup()
    }
    expect(bodyOf('.kv-energy[data-empty] :is(.kv-energy__gem, .kv-energy__aura)')).toContain('background-image: var(--kv-energy-low);')
    const weak = bodyOf('.kv-energy[data-empty] .kv-energy__aura')
    const opacity = Number(/opacity: ([\d.]+);/.exec(weak)?.[1])
    expect(opacity).toBeGreaterThanOrEqual(0.4)
    expect(opacity).toBeLessThan(1)
    // 光は内の 1 段だけ。明滅はしない。
    expect(weak).toContain('filter: var(--kv-phase-ring);')
    expect(weak).not.toContain('kv-energy-aura-breathe')
  })

  it('位相が無い間は、オーラを出さない', () => {
    const { container, rerender } = render(desk({ phase: 'none' }))
    expect([read(container).vessel.dataset.phase, read(container).aura]).toEqual([undefined, null])
    rerender(desk())
    expect([read(container).vessel.dataset.phase, read(container).aura]).toEqual([undefined, null])
  })

  it('シオン以外（ほかの主人公・敵向けの姿・呼んだ仲間の元の姿）は、位相があってもオーラを出さず、今までどおり', () => {
    const others = [BASE, FOE, ...HERO_THEMES].filter(theme => theme !== shion)
    expect(others).toHaveLength(HERO_THEMES.length + 1)
    const { container, rerender } = render(desk({ phase: 'calm', theme: BASE }))
    for (const theme of others) {
      for (const phase of ['calm', 'motion'] as const) {
        rerender(desk({ phase, theme }))
        const { vessel, aura } = read(container)
        expect([theme.id, vessel.dataset.phase, aura]).toEqual([theme.id, undefined, null])
        expect([...vessel.children].map(node => node.className.split(' ')[0])).toEqual(['kv-energy__gem', 'kv-energy__num'])
      }
    }
  })

  it('行動確認でほかの人の画面を見ている間は、見ている人の位相と器で決まる', () => {
    // 自分（動のシオン）が、静のシオンを見ている。
    const { container, rerender } = render(desk({ phase: 'motion', owner: actor('h2', { definitionId: 'hero', phase: 'calm' }) }))
    expect(read(container).vessel.dataset.phase).toBe('calm')
    // 位相の無いシオンを見ている: 自分の位相は出さない。
    rerender(desk({ phase: 'motion', owner: actor('h2', { definitionId: 'hero' }) }))
    expect([read(container).vessel.dataset.phase, read(container).aura]).toEqual([undefined, null])
    // 位相のある敵・ほかの主人公を見ている: その人の器には、オーラが無い。
    for (const theme of [FOE, themeOf('striker_cain')]) {
      rerender(desk({ phase: 'motion', theme, owner: actor('e1', { phase: 'calm' }) }))
      expect([read(container).vessel.dataset.phase, read(container).aura]).toEqual([undefined, null])
    }
  })

  it('動きを減らす設定では、明滅と切り替わりの光を止めて、止まったオーラだけを残す。数字ごとの揺れは、親のまま', () => {
    const { container } = render(desk({ phase: 'calm' }))
    expect(read(container).aura?.dataset.kvMotion).toBe('decor')
    const still = rules.find(rule => rule.selector.startsWith("html[data-motion='reduced'] .kv-stage :is(") && rule.selector.includes('.kv-energy__aura'))
    expect(still?.body).toContain('animation: none !important')
    // 明滅するのは、オーラの層だけ（器の絵と数字は、明滅しない）。
    expect(rules.filter(rule => rule.body.includes('kv-energy-aura-breathe')).map(rule => rule.selector)).toEqual(['.kv-energy__aura'])
    expect(bodyOf('.kv-energy')).toContain('animation: kv-sway')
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

describe('停滞の時のゲージと、封印の時の戦技・奥義', () => {
  const view = (id: SkillView['id'], over: Partial<SkillView> = {}): SkillView => ({
    id, kind: id === 'tactical' ? '戦技' : '奥義', name: id, description: '', gaugeCost: id === 'tactical' ? 2 : 6, energyCost: 0, filled: 1, reason: null, ...over,
  })
  const desk = (comboGauge: number, statuses: Record<string, number>, skills: readonly SkillView[] = [view('tactical'), view('ultimate')]) => (
    <TooltipHost>
      <div className="kv-stage"><div className="kv-battle">
        <PowerConsole state={state({ comboGauge, allies: [actor('hero', { definitionId: 'hero', statuses })] })} skills={skills} stage={{ width: 1280, height: 720 }}
          theme={themeOf('default')} onSkill={vi.fn()} onTrace={null} />
      </div></div>
    </TooltipHost>
  )
  const read = (container: HTMLElement) => {
    const gauge = container.querySelector<HTMLElement>('.kv-gauge')!
    const ticks = [...gauge.querySelectorAll('.kv-gauge__bar i')]
    return { slots: ticks.length, lit: ticks.filter(tick => tick.hasAttribute('data-on')).length, stopped: gauge.dataset.stopped, word: gauge.querySelector('.kv-gauge__stop')?.textContent, spoken: gauge.getAttribute('aria-valuetext') }
  }

  it('枠の数は、停滞の間だけ今のゲージと同じ。使うと減り、解けると 10 に戻る', () => {
    const { container, rerender } = render(desk(4, { stagnation: 2 }))
    expect(read(container)).toEqual({ slots: 4, lit: 4, stopped: 'true', word: '停滞', spoken: '4（停滞中）' })
    rerender(desk(2, { stagnation: 2 }))
    expect(read(container)).toMatchObject({ slots: 2, lit: 2 })
    rerender(desk(0, { stagnation: 1 }))
    expect(read(container)).toMatchObject({ slots: 0, lit: 0, stopped: 'true' })
    // 停滞の間に増えても、枠が足りなくならない。
    rerender(desk(3, { stagnation: 1 }))
    expect(read(container)).toMatchObject({ slots: 3, lit: 3 })
    rerender(desk(3, {}))
    expect(read(container)).toEqual({ slots: 10, lit: 3, stopped: undefined, word: undefined, spoken: null })
  })

  it('封印された技のボタンにだけ、鎖が掛かる。字と数は残り、解けると外れる', () => {
    const chained = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.kv-skill')].map(button => button.querySelector('.kv-chains') !== null)
    const sealed = { sealed: true, reason: '戦技・奥義が封印中' }
    const { container, rerender } = render(desk(8, { seal: 1 }, [view('tactical', sealed), view('ultimate', sealed)]))
    expect(chained(container)).toEqual([true, true])
    const button = container.querySelector<HTMLElement>('.kv-skill')!
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.querySelector('.kv-skill__name')?.textContent).toBe('tactical')
    rerender(desk(8, {}, [view('tactical'), view('ultimate', sealed)]))
    expect(chained(container)).toEqual([false, true])
    rerender(desk(8, {}))
    expect(chained(container)).toEqual([false, false])
    // 鎖は、押す操作を受けない。
    expect(css).toMatch(/\.kv-chains \{[^}]*pointer-events: none/)
  })
})

describe('エナジーと山札の間の「LOG」', () => {
  const console = (onLog?: (() => void) | null) => render(
    <TooltipHost>
      <div className="kv-stage"><div className="kv-battle">
        <PowerConsole state={state({ energy: 3, energyPerTurn: 3 })} skills={[]} stage={{ width: 1280, height: 720 }} theme={themeOf('default')} onSkill={vi.fn()} onTrace={null} onLog={onLog} />
        <Pile id="draw" count={7} stage={{ width: 1280, height: 720 }} />
      </div></div>
    </TooltipHost>,
  ).container

  it('並びは、エナジー → LOG → 山札。押すと開く', () => {
    const onLog = vi.fn()
    const box = console(onLog)
    const order = [...box.querySelectorAll('.kv-energy, .kv-logbtn, .kv-pile')].map(node => node.className.split(' ')[0])
    expect(order).toEqual(['kv-energy', 'kv-logbtn', 'kv-pile'])
    const log = box.querySelector<HTMLElement>('.kv-logbtn')!
    expect([log.textContent, log.getAttribute('aria-label'), log.getAttribute('aria-disabled')]).toEqual(['LOG', 'LOG（行動の記録）', null])
    fireEvent.click(log)
    expect(onLog).toHaveBeenCalledTimes(1)
  })

  it('開けない間（ターンの解決を流している間など）は、出したまま、押しても何も起きない。渡さない時（練習・行動確認）は、出さない', () => {
    const closed = console(null).querySelector<HTMLElement>('.kv-logbtn')!
    expect(closed.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(closed)
    cleanup()
    expect(console().querySelector('.kv-logbtn')).toBeNull()
  })

  it('広い画面は、器を上げて間を空ける。小さい画面は、もともと空いている間に入れる。どちらも、器と山札に重ねない', () => {
    const rule = (selector: string) => css.split('\n').find(line => line.startsWith(`${selector} {`)) ?? ''
    const px = (line: string, name: string) => Number(new RegExp(`[ ;{]${name}: (-?\\d+)(?:px)?[;\\s]`).exec(line)?.[1])
    // 広い画面: 器は -26〜54、LOG は 58〜82、山札の上の端は 84（左下の窓の上の端から。layout.ts の DESK: 140 - 34 - 22）。
    const [energy, log] = [rule('.kv-energy'), rule('.kv-logbtn')]
    expect(px(energy, 'top') + px(energy, 'height')).toBeLessThanOrEqual(px(log, 'top'))
    expect(px(log, 'top') + px(log, 'height')).toBeLessThanOrEqual(140 - 34 - 22)
    // 小さい画面（1.42 倍）: 器は 0〜80、LOG は 81〜101、山札の上の端は (217 - 41) / 1.42 - 22 = 101.9。
    const [palmEnergy, palmLog] = [rule('html[data-compact] .kv-energy'), rule('html[data-compact] .kv-logbtn')]
    expect(px(palmEnergy, 'top') + 80).toBeLessThanOrEqual(px(palmLog, 'top'))
    expect(px(palmLog, 'top') + px(palmLog, 'height')).toBeLessThanOrEqual((217 - 41) / 1.42 - 22)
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

  it('「演出を省略」は、働きを渡した時だけ出る。渡さなくても、AUTO と READY の並びは同じ', () => {
    const buttons = (box: HTMLElement) => [...box.querySelectorAll('.kv-turnbox > button')].map(button => button.className)
    expect(buttons(turn(true, { playing: true, onSkip: undefined }))).toEqual(['kv-auto', 'kv-ready'])
    expect(turn(true, { playing: true }).querySelector('.kv-turnbox__skip')).toHaveTextContent('演出を省略')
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
