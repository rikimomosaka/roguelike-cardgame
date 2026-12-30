// 位相の形の印（2026-12-30〜）: 色のほかに、足元の印の形でも静・動が分かる。
import { act, cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/battle'
import type { RunSnapshotDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { BattleView } from './BattleView'
import { PhaseMark } from './PhaseMark'
import { actor, state } from './testBattle'

vi.mock('../../api/battle', () => ({
  advanceBattle: vi.fn(), autoPlayBattle: vi.fn(), createBattleCommandId: (kind: string) => `id-${kind}`, editBattleBackpack: vi.fn(), endTurn: vi.fn(),
  finalizeBattle: vi.fn(), getBattle: vi.fn(), getBattleReplay: vi.fn(), playCard: vi.fn(), resolveCardChoice: vi.fn(), setBattleController: vi.fn(),
  setBattleReady: vi.fn(), setBattleTarget: vi.fn(), startBattle: vi.fn(), usePotion: vi.fn(), useTacticalSkill: vi.fn(), useUltimateSkill: vi.fn(),
}))
vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {}, catalog: {} }), usePotionCatalog: () => ({ names: {}, catalog: {} }) }))
vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useEnemyCatalog', () => ({ useEnemyCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: 'off', flashesEnabled: false, screenShakeEnabled: false }),
}))
vi.mock('../ui/kvHooks', async original => {
  const sound = { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() }
  return { ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => sound }
})
const mocked = vi.mocked(api)
const SNAPSHOT = { run: { characterId: 'hero', deck: [], relics: [] } } as unknown as RunSnapshotDto
const lf = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  window.innerWidth = 1280
  window.innerHeight = 720
  Object.values(mocked).forEach(fn => { if (vi.isMockFunction(fn)) fn.mockReset() })
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('位相の印（部品）', () => {
  it('静 = 丸い波、動 = とがった炎。読み上げは色ではなく位相の名前', () => {
    const { container, rerender } = render(<PhaseMark phase="calm" left={-49} />)
    const calm = screen.getByRole('img', { name: '位相: 静' })
    expect(calm).toHaveAttribute('data-phase', 'calm')
    expect(calm.style.left).toBe('-49px')
    // 静の輪郭は丸（circle）。中に波の線。
    expect(calm.querySelector('svg > circle')).not.toBeNull()
    expect(calm.querySelectorAll('svg > path')).toHaveLength(2)
    rerender(<PhaseMark phase="motion" left={49} />)
    const motion = screen.getByRole('img', { name: '位相: 動' })
    expect(motion).toHaveAttribute('data-phase', 'motion')
    // 動の輪郭は、角のある線（丸を使わない）。先が 3 つにとがる（L で折れる頂点がある）。
    expect(motion.querySelector('svg > circle')).toBeNull()
    expect(motion.querySelector('svg > path')?.getAttribute('d')).toMatch(/L.*L.*L/)
    expect(container.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1)
  })

  it('位相が無い・解除された時は出さない', () => {
    const { container, rerender } = render(<PhaseMark phase={undefined} left={0} />)
    expect(container.firstChild).toBeNull()
    rerender(<PhaseMark phase={'none' as never} left={0} />)
    expect(container.firstChild).toBeNull()
  })
})

describe('位相の印（戦闘の画面）', () => {
  it('主人公・敵の足元に出る（頭上の予告の段・足元の体力の段には入れない）。味方は体の左、敵は体の右。位相の無い人には出さない', async () => {
    mocked.getBattle.mockResolvedValue(state({
      allies: [actor('hero', { definitionId: 'hero', phase: 'calm' })],
      enemies: [actor('e1', { phase: 'motion' }), actor('e2', { slotIndex: 1 })],
    }))
    render(<TooltipHost><div className="kv-stage kv-app"><BattleView accountId="player" snapshot={SNAPSHOT} kind="Enemy" onReady={vi.fn()} onHp={vi.fn()} onResolved={vi.fn()} /></div></TooltipHost>)
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    const markOf = (id: string) => document.querySelector<HTMLElement>(`[data-actor-id="${id}"] .kv-phasemark`)
    const hero = markOf('hero')!
    const foe = markOf('e1')!
    expect(hero).toHaveAccessibleName('位相: 静')
    expect(foe).toHaveAccessibleName('位相: 動')
    expect(markOf('e2')).toBeNull()
    for (const mark of [hero, foe]) {
      expect(mark.closest('.kv-actor__over, .kv-actor__under')).toBeNull()
      expect(mark.parentElement).toHaveClass('kv-actor')
    }
    expect(Number.parseFloat(hero.style.left)).toBeLessThan(0)
    expect(Number.parseFloat(foe.style.left)).toBeGreaterThan(0)
    // 色は今までどおり（姿の縁取り）。
    expect(document.querySelector('[data-actor-id="hero"]')).toHaveAttribute('data-phase', 'calm')
  })
})

describe('位相の印（見た目の決まり）', () => {
  it('舞台の中の大きさは px と --kv-tag で書く（vw・vh・画面幅の @media を使わない）。押す邪魔をしない', () => {
    const css = lf('../styles/battle.css')
    const rules = css.split('\n').filter(line => line.includes('.kv-phasemark'))
    expect(rules.length).toBeGreaterThanOrEqual(3)
    for (const rule of rules) expect(rule).not.toMatch(/\d(vw|vh)\b|@media/)
    expect(css).toMatch(/\.kv-phasemark \{[^}]*pointer-events: none;/)
    expect(css).toMatch(/html\[data-compact\] \.kv-phasemark \{ scale: var\(--kv-tag\);/)
  })
})
