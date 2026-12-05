import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CardTransformReveal } from './CardTransformReveal'

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ catalog: null, names: { defend: '防御', cleave: '薙ぎ払い' } }),
}))

describe('CardTransformReveal', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const changes = [{ deckIndex: 1, before: { id: 'defend', upgraded: false }, after: { id: 'cleave', upgraded: false } }]

  it('shows the original card first, then turns it into the new card, then finishes', () => {
    const onDone = vi.fn()
    const { container } = render(<CardTransformReveal changes={changes} onDone={onDone} />)

    expect(container.querySelector('.card-transform-reveal__card')).toHaveAttribute('data-card-id', 'defend')
    expect(screen.getByLabelText('変化の内容')).toHaveTextContent('防御 → ？')

    act(() => { vi.advanceTimersByTime(2000) })
    expect(container.querySelector('.card-transform-reveal__card')).toHaveAttribute('data-card-id', 'cleave')
    expect(screen.getByLabelText('変化の内容')).toHaveTextContent('防御 → 薙ぎ払い')
    expect(onDone).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(3000) })
    expect(onDone).toHaveBeenCalled()
  })

  it('can be dismissed early with a click', () => {
    const onDone = vi.fn()
    render(<CardTransformReveal changes={changes} onDone={onDone} />)
    fireEvent.click(screen.getByTestId('card-transform-reveal'))
    expect(onDone).toHaveBeenCalled()
  })
})
