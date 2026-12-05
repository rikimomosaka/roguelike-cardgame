import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TooltipHost, useTooltipTarget } from './Tooltip'

const catalog = {
  curse_severance: {
    id: 'curse_severance', name: '断絶', displayName: null, rarity: 0, cardType: 'Curse', cost: 1,
    upgradedCost: null, upgradable: false, description: '現在コンボを[N:0]にする。\n[K:exhaust]', upgradedDescription: null,
  },
}

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ names: { curse_severance: '断絶' }, catalog }),
}))

vi.mock('../hooks/useUnitCatalog', () => ({
  useUnitCatalog: () => ({ names: {} }),
}))

function Trigger({ card }: { card?: string }) {
  const tip = useTooltipTarget(card
    ? { name: '断絶', desc: '', card }
    : { name: '業招き', desc: '手札に[C:curse_severance]を加える。[C:unknown_card]も加える。' })
  return <button {...tip}>出す</button>
}

describe('cards inside tooltips', () => {
  it('shows a card named in a description as the card itself, not as text', () => {
    render(<TooltipHost><Trigger /></TooltipHost>)
    fireEvent.mouseEnter(screen.getByRole('button', { name: '出す' }), { clientX: 20, clientY: 20 })

    const tooltip = screen.getByRole('tooltip')
    const card = tooltip.querySelector('.tip__side .tip__cards .tip__card[data-card-id="curse_severance"] .card')
    expect(card).toBeInTheDocument()
    expect(card).toHaveTextContent('断絶')
    // カードの効果に出てくる用語（喪失）は、今までどおり用語の枠で説明する。
    const terms = [...tooltip.querySelectorAll('.tip__refs-panel .tip__ref')]
    expect(terms.some(term => term.classList.contains('tip__ref--keyword'))).toBe(true)
    // カタログにあるカードは、文章の補足としては出さない。カタログに無いカードだけ名前を出す。
    const cardNotes = terms.filter(term => term.classList.contains('tip__ref--card'))
    expect(cardNotes).toHaveLength(1)
    expect(cardNotes[0]).toHaveTextContent('unknown_card')
  })

  it('can show a card as the whole tooltip', () => {
    render(<TooltipHost><Trigger card="curse_severance" /></TooltipHost>)
    fireEvent.mouseEnter(screen.getByRole('button', { name: '出す' }), { clientX: 20, clientY: 20 })

    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveClass('tip--card')
    expect(tooltip.querySelector(':scope > .tip__card .card')).toHaveTextContent('断絶')
    expect(tooltip.querySelector('.tip__head')).toBeNull()
    // そのカードの効果の用語は横に出る。カード自身は横に重ねて出さない。
    expect(tooltip.querySelector('.tip__side .tip__refs-panel .tip__ref--keyword')).toBeInTheDocument()
    expect(tooltip.querySelector('.tip__side .tip__cards')).toBeNull()
  })
})
