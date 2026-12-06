import { describe, expect, it } from 'vitest'
import { cardChangesForOperation, inferCardChanges } from './cardChanges'

const c = (id: string, upgraded = false) => ({ id, upgraded })

describe('cardChangesForOperation', () => {
  it('pairs each chosen card with what it became for transform and upgrade', () => {
    expect(cardChangesForOperation('transform', [1], [c('strike'), c('defend')], [c('strike'), c('cleave')]))
      .toEqual({ kind: 'transform', changes: [{ key: '1', before: c('defend'), after: c('cleave') }] })
    expect(cardChangesForOperation('upgrade', [0], [c('strike'), c('defend')], [c('strike', true), c('defend')]))
      .toEqual({ kind: 'upgrade', changes: [{ key: '0', before: c('strike'), after: c('strike', true) }] })
  })

  it('shows the chosen cards that were removed or duplicated', () => {
    expect(cardChangesForOperation('remove', [0, 2], [c('a'), c('b'), c('c')], [c('b')]))
      .toEqual({ kind: 'remove', changes: [
        { key: '0', before: c('a'), after: null },
        { key: '2', before: c('c'), after: null },
      ] })
    expect(cardChangesForOperation('duplicate', [1], [c('a'), c('b')], [c('a'), c('b'), c('b')]))
      .toEqual({ kind: 'duplicate', changes: [{ key: '1', before: c('b'), after: c('b') }] })
  })

  it('returns nothing when the chosen card did not actually change', () => {
    expect(cardChangesForOperation('upgrade', [0], [c('strike', true)], [c('strike', true)])).toBeNull()
  })
})

describe('inferCardChanges', () => {
  it('reads an in-place id change as a transform and prefers it over upgrades', () => {
    expect(inferCardChanges([c('a'), c('b')], [c('x'), c('b', true)]))
      .toEqual({ kind: 'transform', changes: [{ key: '0', before: c('a'), after: c('x') }] })
  })

  it('reads an upgraded flag as an upgrade', () => {
    expect(inferCardChanges([c('a')], [c('a', true)])?.kind).toBe('upgrade')
  })

  it('finds the removed cards when the deck shrank', () => {
    expect(inferCardChanges([c('curse'), c('a'), c('curse')], [c('a')]))
      .toEqual({ kind: 'remove', changes: [
        { key: '0', before: c('curse'), after: null },
        { key: '2', before: c('curse'), after: null },
      ] })
  })

  it('reads the added cards as gained when the deck grew', () => {
    expect(inferCardChanges([c('a')], [c('a'), c('curse_greed'), c('a')]))
      .toEqual({ kind: 'gain', changes: [
        { key: '1', before: c('curse_greed'), after: c('curse_greed') },
        { key: '2', before: c('a'), after: c('a') },
      ] })
  })

  it('returns nothing when the deck did not change', () => {
    expect(inferCardChanges([c('a')], [c('a')])).toBeNull()
  })
})
