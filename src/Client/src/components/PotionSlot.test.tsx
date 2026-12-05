import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PotionSlot } from './PotionSlot'

vi.mock('../hooks/useCardCatalog', () => ({
  usePotionCatalog: () => ({
    names: { health_potion: 'Health Potion', fire_potion: 'Fire Potion' },
    catalog: {
      health_potion: {
        id: 'health_potion',
        name: 'Health Potion',
        rarity: 1,
        usableOutsideBattle: true,
        description: 'Heal 15.',
      },
      fire_potion: {
        id: 'fire_potion',
        name: 'Fire Potion',
        rarity: 1,
        usableOutsideBattle: false,
        description: 'Deal 20 damage.',
      },
      limited_potion: {
        id: 'limited_potion',
        name: 'Limited Potion',
        rarity: 1,
        usableOutsideBattle: false,
        usesPerTurn: 1,
        description: 'ターン中1度だけ使用可能(0/1)。\nHeal 1.',
      },
    },
  }),
}))

describe('PotionSlot outside-battle use', () => {
  it('offers use for a potion marked usable outside battle', () => {
    const onUse = vi.fn()
    render(
      <PotionSlot
        slotIndex={0}
        potionId="health_potion"
        onDiscard={vi.fn()}
        onUse={onUse}
        outsideBattleUseOnly
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /health_potion/ }))
    const menu = screen.getByRole('menu')
    const buttons = menu.querySelectorAll('button')
    expect(buttons.length).toBe(3)
    fireEvent.click(buttons[0])
    expect(onUse).toHaveBeenCalledTimes(1)
  })

  it('does not offer use for a battle-only potion outside battle', () => {
    render(
      <PotionSlot
        slotIndex={0}
        potionId="fire_potion"
        onDiscard={vi.fn()}
        onUse={vi.fn()}
        outsideBattleUseOnly
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /fire_potion/ }))
    expect(screen.getByRole('menu').querySelectorAll('button').length).toBe(2)
  })

  it('does not offer use after the potion-level turn limit is reached', () => {
    render(
      <PotionSlot
        slotIndex={0}
        potionId="limited_potion"
        onDiscard={vi.fn()}
        onUse={vi.fn()}
        usesThisTurn={1}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /limited_potion/ }))
    expect(screen.getByRole('menu').querySelectorAll('button').length).toBe(2)
  })
})

describe('PotionSlot drag to use', () => {
  it('starts a drag after moving past the threshold and does not open the menu', () => {
    const onDragUse = vi.fn()
    render(
      <PotionSlot slotIndex={0} potionId="fire_potion" onDiscard={vi.fn()} onUse={vi.fn()} onDragUse={onDragUse} />,
    )
    const icon = screen.getByRole('button', { name: /fire_potion/ })
    fireEvent.pointerDown(icon, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(window, { clientX: 12, clientY: 11 })
    expect(onDragUse).not.toHaveBeenCalled()
    fireEvent.pointerMove(window, { clientX: 30, clientY: 40 })
    expect(onDragUse).toHaveBeenCalledWith(30, 40)
    fireEvent.pointerUp(window, { clientX: 30, clientY: 40 })
    fireEvent.click(icon)
    expect(screen.queryByRole('menu')).toBeNull()
    // 次のクリックはいつも通りメニューを開く。
    fireEvent.click(icon)
    expect(screen.getByRole('menu')).toBeTruthy()
  })

  it('does not drag a potion that cannot be used now', () => {
    const onDragUse = vi.fn()
    render(
      <PotionSlot
        slotIndex={0}
        potionId="limited_potion"
        onDiscard={vi.fn()}
        onUse={vi.fn()}
        usesThisTurn={1}
        onDragUse={onDragUse}
      />,
    )
    const icon = screen.getByRole('button', { name: /limited_potion/ })
    fireEvent.pointerDown(icon, { button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(window, { clientX: 60, clientY: 60 })
    expect(onDragUse).not.toHaveBeenCalled()
  })

  it('marks an upgraded potion and shows the base icon', () => {
    const { container } = render(
      <PotionSlot slotIndex={0} potionId="fire_potion+" onDiscard={vi.fn()} />,
    )
    expect(container.querySelector('.potion-slot--upgraded')).toBeTruthy()
    expect(container.querySelector('.potion-slot__plus')?.textContent).toBe('+')
    expect(container.querySelector('img')?.getAttribute('src')).toMatch(/fire_potion\.png$/)
  })
})
