import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SummonCardCatalog } from '../api/summonCards'
import { SummonRevealModal } from './SummonRevealModal'

const meta: SummonCardCatalog = {
  sources: {
    slime_king: {
      id: 'slime_king', name: 'スライムキング', imageId: 'slime_king', hp: 200, isEnemy: true,
      descriptionTemplate: '召喚({hp}/200)', tier: 'Boss', baseCost: 3,
    },
  },
  bonuses: { own_strength_1: '自身の召喚ユニットに攻勢1', own_draw_1: '自身の召喚ユニットが1枚引く' },
}
const CARD = 'summon.slime_king.r4.c2.hf.own_strength_1+own_draw_1'

function renderModal(overrides: Partial<Parameters<typeof SummonRevealModal>[0]> = {}) {
  const handlers = {
    onRevealed: vi.fn(),
    onTake: vi.fn(),
    onClose: vi.fn(),
  }
  render(
    <SummonRevealModal
      cardId={CARD}
      meta={meta}
      revealed={false}
      claimed={false}
      pending={false}
      {...handlers}
      {...overrides}
    />,
  )
  return handlers
}

/** 次の 1 項目が決まるまで時間を進める。 */
function settleOne() {
  act(() => { vi.advanceTimersByTime(2600) })
}

describe('SummonRevealModal', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('hides everything at first and offers no way to take the card', () => {
    renderModal()
    const dialog = screen.getByRole('dialog', { name: 'サモンカード' })

    expect(within(dialog).queryByText('スライムキング')).toBeNull()
    expect(within(dialog).queryByText('レジェンダリー')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: '入手する' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: '見送る' })).toBeNull()
  })

  it('decides who dropped, rarity, cost, then each bonus from the top, and only then lets the player choose', () => {
    const handlers = renderModal()
    const rows = () => screen.getAllByTestId('summon-reveal-row').map(row => row.dataset.kind)
    const settled = (kind: string) => screen.getAllByTestId('summon-reveal-row')
      .filter(row => row.dataset.kind === kind && row.dataset.state === 'settled')

    settleOne()
    expect(settled('source')).toHaveLength(1)
    expect(settled('source')[0]).toHaveTextContent('スライムキング')
    expect(settled('source')[0]).toHaveTextContent('ボス')
    expect(settled('rarity')).toHaveLength(0)

    settleOne()
    expect(settled('rarity')[0]).toHaveTextContent('レジェンダリー')
    expect(settled('rarity')[0].dataset.luck).toBe('3')
    expect(settled('cost')).toHaveLength(0)

    settleOne()
    expect(settled('cost')[0]).toHaveTextContent('2')
    expect(settled('cost')[0].dataset.luck).toBe('1')
    expect(settled('bonus')).toHaveLength(0)

    settleOne()
    expect(settled('bonus')).toHaveLength(1)
    expect(settled('bonus')[0]).toHaveTextContent('自身の召喚ユニットに攻勢1')
    expect(screen.queryByRole('button', { name: '入手する' })).toBeNull()
    expect(handlers.onRevealed).not.toHaveBeenCalled()

    settleOne()
    expect(settled('bonus')).toHaveLength(2)
    expect(rows()).toEqual(['source', 'rarity', 'cost', 'bonus', 'bonus'])
    expect(handlers.onRevealed).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '入手する' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '見送る' })).toBeEnabled()
  })

  it('pressing the stage settles the current item right away', () => {
    renderModal()

    fireEvent.click(screen.getByRole('button', { name: '演出を進める' }))

    const source = screen.getAllByTestId('summon-reveal-row').find(row => row.dataset.kind === 'source')!
    expect(source.dataset.state).toBe('settled')
    expect(source).toHaveTextContent('スライムキング')
  })

  it('taking or passing is the player\'s choice once everything is shown', () => {
    const handlers = renderModal({ revealed: true })

    fireEvent.click(screen.getByRole('button', { name: '入手する' }))
    expect(handlers.onTake).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '見送る' }))
    expect(handlers.onClose).toHaveBeenCalledTimes(1)
    // もう見た物は、演出をやり直さない。
    expect(handlers.onRevealed).not.toHaveBeenCalled()
  })

  it('a card already taken can only be closed', () => {
    renderModal({ revealed: true, claimed: true })

    expect(screen.queryByRole('button', { name: '入手する' })).toBeNull()
    expect(screen.getByRole('button', { name: '閉じる' })).toBeEnabled()
  })
})
