// エナジーの器: 揺れる時も、跳ねる時も、中の数字が同じ親ごと動く（数字だけが止まって見えない）。
import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipHost } from '../../components/Tooltip'
import { themeOf } from '../ui/heroThemes'
import { PowerConsole } from './Controls'
import { hudSpot } from './hudSpots'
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
