import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LegendaryCardCutin } from './LegendaryCardCutin'
import { legendaryCardCutinDurationMs, shouldShowLegendaryCutin } from './legendaryCardCutinPresentation'

vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {}, catalog: null, loading: false }) }))

describe('LegendaryCardCutin', () => {
  it('同じカードは戦闘中 1 回だけ、レジェンダリー（レア度 4）だけに出す', () => {
    const shown = new Set<string>()
    expect(shouldShowLegendaryCutin(shown, 'striker_legend_peerless', 4)).toBe(true)
    expect(shouldShowLegendaryCutin(shown, 'striker_legend_peerless', 4)).toBe(false)
    // 別の名前のレジェンダリーは、それぞれ 1 回目に出す。
    expect(shouldShowLegendaryCutin(shown, 'guardian_legend_bastion', 4)).toBe(true)
    expect(shouldShowLegendaryCutin(shown, 'striker_epic_flash_finale', 3)).toBe(false)
    expect(shouldShowLegendaryCutin(shown, null, 4)).toBe(false)
    // 新しい戦闘（覚えを空にした後）では、また出す。
    shown.clear()
    expect(shouldShowLegendaryCutin(shown, 'striker_legend_peerless', 4)).toBe(true)
  })

  it('長さは再生速度で縮み、下限がある。モーション量オフでは短い止め絵', () => {
    // テンポを止めない長さ（1 秒より短い）。
    expect(legendaryCardCutinDurationMs(1, true)).toBe(800)
    expect(legendaryCardCutinDurationMs(2, true)).toBe(550)
    expect(legendaryCardCutinDurationMs(1, false)).toBe(400)
  })

  it('カードそのもの（全面の絵）と光だけを出す。文字や、画面を覆う暗がりは出さない', () => {
    const { container } = render(
      <LegendaryCardCutin burst={{
        id: 1, cardId: 'striker_legend_peerless', name: '天下無双', cost: 3, type: 'attack', rarity: 'l',
        poolClass: 'Striker', description: '', upgraded: false, durationMs: 800,
      }} />,
    )
    const cutin = container.querySelector<HTMLElement>('.legend-cutin')!
    expect(cutin).toHaveClass('legend-cutin--striker')
    expect(cutin.style.getPropertyValue('--legend-cutin-duration')).toBe('800ms')
    expect(cutin.querySelector('.legend-cutin__card .card--legendary')).not.toBeNull()
    expect(cutin.querySelector('.legend-cutin__rays')).not.toBeNull()
    // カードの中の名前以外に、文字は出さない。
    expect(cutin.querySelector('.legend-cutin__kind, .legend-cutin__name, .legend-cutin__copy')).toBeNull()
    expect(cutin.textContent).not.toContain('LEGENDARY')
    expect(cutin.querySelector('.legend-cutin__backdrop, .legend-cutin__veil')).toBeNull()
  })
})
