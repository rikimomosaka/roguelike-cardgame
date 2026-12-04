import { describe, expect, it } from 'vitest'
import { idlePhaseFor } from './idlePhase'

describe('idlePhaseFor', () => {
  it('gives neighbouring slots clearly different phases on each side', () => {
    for (const side of ['player', 'enemy'] as const) {
      const phases = [0, 1, 2, 3].map(i => idlePhaseFor(side, i))
      for (const p of phases) {
        expect(p).toBeGreaterThanOrEqual(0)
        expect(p).toBeLessThan(1)
      }
      for (let i = 1; i < phases.length; i++) {
        const diff = Math.abs(phases[i] - phases[i - 1])
        expect(Math.min(diff, 1 - diff)).toBeGreaterThan(0.2)
      }
      expect(new Set(phases).size).toBe(phases.length)
    }
  })

  it('starts the enemy side at a different point from the player side', () => {
    expect(idlePhaseFor('enemy', 0)).not.toBe(idlePhaseFor('player', 0))
  })
})
