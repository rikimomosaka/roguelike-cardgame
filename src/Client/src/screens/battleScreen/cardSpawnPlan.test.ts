import { describe, expect, it } from 'vitest'
import type { BattleCardInstanceDto, BattleEventStepDto } from '../../api/types'
import { parseAddCardNote, planHandSpawns } from './cardSpawnPlan'

function card(instanceId: string, cardDefinitionId: string): BattleCardInstanceDto {
  return { instanceId, cardDefinitionId, isUpgraded: false } as BattleCardInstanceDto
}

function step(kind: string, amount: number | null, note: string | null): BattleEventStepDto {
  return {
    event: { kind, order: 0, casterInstanceId: 'hero', targetInstanceId: null, amount, note },
  } as unknown as BattleEventStepDto
}

describe('parseAddCardNote', () => {
  it('reads the card id and the destination', () => {
    expect(parseAddCardNote('curse_severance:hand')).toEqual({ cardId: 'curse_severance', pile: 'hand' })
    expect(parseAddCardNote('token:a:discard')).toEqual({ cardId: 'token:a', pile: 'discard' })
  })

  it('returns null when the note is not a card generation note', () => {
    expect(parseAddCardNote(null)).toBeNull()
    expect(parseAddCardNote('curse_severance')).toBeNull()
    expect(parseAddCardNote('curse_severance:deck')).toBeNull()
  })
})

describe('planHandSpawns', () => {
  it('assigns the newly created hand cards to the AddCard steps in order', () => {
    const plan = planHandSpawns({
      steps: [
        step('Draw', 1, null),
        step('AddCard', 1, 'curse_severance:hand'),
        step('AddCard', 2, 'token_blade:hand'),
        step('AddCard', 1, 'curse_severance:discard'),
      ],
      previousInstanceIds: new Set(['old-1', 'drawn-1']),
      handAfter: [
        card('old-1', 'strike'),
        card('drawn-1', 'curse_severance'),
        card('new-1', 'curse_severance'),
        card('new-2', 'token_blade'),
        card('new-3', 'token_blade'),
      ],
    })
    expect([...plan.keys()]).toEqual([1, 2])
    expect(plan.get(1)?.map(c => c.instanceId)).toEqual(['new-1'])
    expect(plan.get(2)?.map(c => c.instanceId)).toEqual(['new-2', 'new-3'])
  })

  it('leaves out cards that overflowed to the discard pile', () => {
    const plan = planHandSpawns({
      steps: [step('AddCard', 3, 'curse_severance:hand')],
      previousInstanceIds: new Set<string>(),
      handAfter: [card('new-1', 'curse_severance')],
    })
    expect(plan.get(0)?.map(c => c.instanceId)).toEqual(['new-1'])
  })
})
