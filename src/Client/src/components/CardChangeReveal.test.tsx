import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CardChangeReveal } from './CardChangeReveal'
import type { CardChangeSet } from './cardChanges'

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ catalog: null, names: { defend: '防御', cleave: '薙ぎ払い' } }),
}))

const defend = { id: 'defend', upgraded: false }

describe('CardChangeReveal', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  function cards(container: HTMLElement) {
    return [...container.querySelectorAll('.card-change-reveal__card')]
  }

  it('transform: shows the original card, then turns it into the new card, then finishes', () => {
    const onDone = vi.fn()
    const set: CardChangeSet = { kind: 'transform', changes: [{ key: '1', before: defend, after: { id: 'cleave', upgraded: false } }] }
    const { container } = render(<CardChangeReveal set={set} onDone={onDone} />)

    expect(screen.getByText('カードが変化した')).toBeInTheDocument()
    expect(cards(container)[0]).toHaveAttribute('data-card-id', 'defend')
    expect(screen.getByLabelText('変更の内容')).toHaveTextContent('防御 → ？')

    act(() => { vi.advanceTimersByTime(2000) })
    expect(cards(container)[0]).toHaveAttribute('data-card-id', 'cleave')
    expect(screen.getByLabelText('変更の内容')).toHaveTextContent('防御 → 薙ぎ払い')
    expect(onDone).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(3000) })
    expect(onDone).toHaveBeenCalled()
  })

  it('gain: the new card appears in the centre, flies to the deck button, then finishes', () => {
    const onDone = vi.fn()
    const set: CardChangeSet = { kind: 'gain', changes: [{ key: '3', before: defend, after: defend }] }
    const { container } = render(<CardChangeReveal set={set} onDone={onDone} />)

    expect(screen.getByText('カードを得た')).toBeInTheDocument()
    expect(screen.getByTestId('card-change-reveal')).toHaveAttribute('data-kind', 'gain')
    expect(cards(container)[0]).toHaveAttribute('data-card-id', 'defend')
    expect(screen.getByLabelText('変更の内容')).toHaveTextContent('防御を得た')

    act(() => { vi.advanceTimersByTime(1100) })
    expect(screen.getByTestId('card-change-reveal').className).toContain('card-change-reveal--acting')
    expect(onDone).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(1500) })
    expect(onDone).toHaveBeenCalled()
  })

  it('upgrade: the card becomes its upgraded version', () => {
    const set: CardChangeSet = { kind: 'upgrade', changes: [{ key: '0', before: defend, after: { id: 'defend', upgraded: true } }] }
    const { container } = render(<CardChangeReveal set={set} onDone={vi.fn()} />)
    expect(screen.getByText('カードを強化した')).toBeInTheDocument()
    expect(cards(container)[0]).toHaveAttribute('data-upgraded', 'false')

    act(() => { vi.advanceTimersByTime(2000) })
    expect(cards(container)[0]).toHaveAttribute('data-upgraded', 'true')
    const summary = screen.getByLabelText('変更の内容')
    expect(summary).toHaveTextContent('防御 → 防御')
    expect(within(summary).getByRole('img', { name: '強化済み' })).toBeInTheDocument()
  })

  it('remove: the card burns away and the reveal names what was removed', () => {
    const set: CardChangeSet = { kind: 'remove', changes: [{ key: '0', before: defend, after: null }] }
    const { container } = render(<CardChangeReveal set={set} onDone={vi.fn()} />)
    expect(screen.getByText('カードを削除した')).toBeInTheDocument()
    expect(screen.getByLabelText('変更の内容')).toHaveTextContent('防御を削除')

    act(() => { vi.advanceTimersByTime(2500) })
    expect(container.querySelector('.card-change-reveal')).toHaveClass('card-change-reveal--revealed')
    expect(cards(container)).toHaveLength(1)
  })

  it('duplicate: a copy slides out so two cards are shown', () => {
    const set: CardChangeSet = { kind: 'duplicate', changes: [{ key: '0', before: defend, after: defend }] }
    const { container } = render(<CardChangeReveal set={set} onDone={vi.fn()} />)
    expect(screen.getByText('カードを複製した')).toBeInTheDocument()
    expect(cards(container)).toHaveLength(1)

    act(() => { vi.advanceTimersByTime(2000) })
    expect(cards(container)).toHaveLength(2)
    expect(container.querySelector('.card-change-reveal__copy')).toHaveAttribute('data-card-id', 'defend')
    expect(screen.getByLabelText('変更の内容')).toHaveTextContent('防御 ×2')
  })

  it('can be dismissed early with a click', () => {
    const onDone = vi.fn()
    render(<CardChangeReveal set={{ kind: 'remove', changes: [{ key: '0', before: defend, after: null }] }} onDone={onDone} />)
    fireEvent.click(screen.getByTestId('card-change-reveal'))
    expect(onDone).toHaveBeenCalled()
  })
})
