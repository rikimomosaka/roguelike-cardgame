import { describe, expect, it } from 'vitest'
import { findTransformedCards } from './cardTransformChanges'

const c = (id: string, upgraded = false) => ({ id, upgraded })

describe('findTransformedCards', () => {
  it('finds the cards replaced in place by a transform', () => {
    const before = [c('strike'), c('defend'), c('bash')]
    const after = [c('strike'), c('cleave'), c('bash')]
    expect(findTransformedCards(before, after)).toEqual([
      { deckIndex: 1, before: c('defend'), after: c('cleave') },
    ])
  })

  it('ignores upgrades and engraves, which keep the card', () => {
    expect(findTransformedCards([c('strike')], [c('strike', true)])).toEqual([])
  })

  it('returns nothing when the deck size changed (remove, duplicate, gain)', () => {
    expect(findTransformedCards([c('strike'), c('defend')], [c('cleave')])).toEqual([])
    expect(findTransformedCards([c('strike')], [c('cleave'), c('strike')])).toEqual([])
  })
})
