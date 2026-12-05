import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TooltipHost } from '../../components/Tooltip'
import { PotionAimOverlay } from './PotionAimOverlay'

vi.mock('../../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ names: {}, catalog: null }),
  useUnitCatalog: () => ({ names: {}, catalog: null }),
  usePotionCatalog: () => ({ names: {}, catalog: null }),
}))

const tooltip = { name: 'エナジーポーション+', rarity: 'c' as const, desc: 'エナジー+2。エナジー+2。' }

function renderOverlay(mode: 'click' | 'drag') {
  const onMove = vi.fn()
  const onPick = vi.fn()
  const onCancel = vi.fn()
  render(
    <TooltipHost>
      <PotionAimOverlay
        potionId="energy_potion+"
        from={{ x: 0, y: 0 }}
        to={{ x: 50, y: 50 }}
        overTarget={false}
        mode={mode}
        tooltip={tooltip}
        startClient={{ x: 50, y: 50 }}
        onMove={onMove}
        onPick={onPick}
        onCancel={onCancel}
      />
    </TooltipHost>,
  )
  return { onMove, onPick, onCancel }
}

describe('PotionAimOverlay', () => {
  it('shows the potion description next to the potion right away', () => {
    renderOverlay('click')
    expect(screen.getByRole('tooltip').textContent).toContain('エナジーポーション+')
  })

  it('in drag mode, follows the pointer and uses the potion on release', () => {
    const { onMove, onPick } = renderOverlay('drag')
    fireEvent.pointerMove(window, { clientX: 120, clientY: 200 })
    expect(onMove).toHaveBeenCalledWith(120, 200, expect.any(Object))
    expect(screen.getByRole('tooltip')).toBeTruthy()
    fireEvent.pointerUp(window, { clientX: 120, clientY: 200 })
    expect(onPick).toHaveBeenCalledWith(120, 200)
  })

  it('in drag mode, ignores a pointerdown on the overlay itself', () => {
    const { onPick } = renderOverlay('drag')
    fireEvent.pointerDown(screen.getByRole('dialog'), { button: 0, clientX: 5, clientY: 5 })
    expect(onPick).not.toHaveBeenCalled()
  })
})
