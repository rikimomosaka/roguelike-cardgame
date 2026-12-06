import { describe, expect, it } from 'vitest'
import type { CardCatalog } from '../api/catalog'
import { cardCodeOwners, isInCharacterPool, isUnpooledCard, singlePoolClass } from './bestiaryCardList'

function card(code: string, poolClass: string, eligibleCharacterIds: string[] = []) {
  return { code, poolClass, eligibleCharacterIds } as unknown as CardCatalog[string]
}

const catalog = {
  striker_wide: card('SXWCA01', 'Striker'),
  sera_shared: card('S1KRS01', 'Striker'),
  sera_only: card('S1PEA01', 'Striker', ['default']),
  shion_shared: card('S2KCA01', 'Striker'),
  shion_only: card('S2PCS01', 'Striker', ['striker_shion']),
  shion_starter: card('S2DCA01', 'Striker', ['striker_shion']),
  future_shared: card('S9KCA01', 'Striker'),
  hidden_shared: card('S4KCA01', 'Striker'),
  hidden_only: card('S4PCA01', 'Striker', ['striker_hidden']),
  universal: card('UXWCA01', 'Universal'),
} as unknown as CardCatalog

describe('singlePoolClass', () => {
  it('is the class when exactly one class is chosen, with or without Universal', () => {
    expect(singlePoolClass(new Set(['Striker']))).toBe('Striker')
    expect(singlePoolClass(new Set(['Universal', 'Guardian']))).toBe('Guardian')
  })

  it('is null for everything else', () => {
    expect(singlePoolClass(new Set(['Striker', 'Guardian']))).toBeNull()
    expect(singlePoolClass(new Set(['Universal']))).toBeNull()
    expect(singlePoolClass(new Set(['Striker', 'unpooled']))).toBeNull()
    expect(singlePoolClass(new Set(['Striker', 'Guardian', 'Tactician', 'Enhancer', 'Universal', 'unpooled']))).toBeNull()
  })
})

describe('character card pool', () => {
  const owners = cardCodeOwners(catalog)
  const released = new Set(['default', 'striker_shion'])
  const inPool = (id: string, characterId: string) => isInCharacterPool(catalog[id], characterId, owners, released)

  it('reads who owns a shared pool from the exclusive and starter cards with the same code prefix', () => {
    expect(owners.get('S1')).toBe('default')
    expect(owners.get('S2')).toBe('striker_shion')
    expect(owners.get('S9')).toBeUndefined()
  })

  it('keeps the class-wide cards, the shared pools of released characters and the own exclusive cards', () => {
    for (const id of ['striker_wide', 'sera_shared', 'shion_shared', 'sera_only', 'universal']) {
      expect(inPool(id, 'default'), id).toBe(true)
    }
  })

  it('drops the exclusive and starter cards of other characters', () => {
    expect(inPool('shion_only', 'default')).toBe(false)
    expect(inPool('shion_starter', 'default')).toBe(false)
    expect(inPool('sera_only', 'striker_shion')).toBe(false)
    expect(inPool('shion_only', 'striker_shion')).toBe(true)
  })

  it('drops the shared pools of characters that are not released yet or have no owner', () => {
    expect(inPool('hidden_shared', 'default')).toBe(false)
    expect(inPool('future_shared', 'default')).toBe(false)
  })
})

describe('legendary cards', () => {
  const legend = (poolClass: string, eligibleCharacterIds: string[] = []) =>
    ({ code: 'SXVLA01', poolClass, poolKinds: ['Legend'], eligibleCharacterIds }) as unknown as CardCatalog[string]

  it('are not unpooled: they are boss rewards and line up with their class', () => {
    expect(isUnpooledCard(legend('Striker'))).toBe(false)
    expect(isUnpooledCard({ poolClass: 'Striker', poolKinds: [] } as unknown as CardCatalog[string])).toBe(true)
  })

  it("a character's pool keeps the class, universal and own legendaries and drops other characters'", () => {
    const owners = new Map<string, string>()
    const released = new Set(['default', 'striker_shion'])
    expect(isInCharacterPool(legend('Striker'), 'default', owners, released)).toBe(true)
    expect(isInCharacterPool(legend('Universal'), 'default', owners, released)).toBe(true)
    expect(isInCharacterPool(legend('Striker', ['default']), 'default', owners, released)).toBe(true)
    expect(isInCharacterPool(legend('Striker', ['striker_shion']), 'default', owners, released)).toBe(false)
  })
})
