import { describe, expect, it } from 'vitest'
import { moveTo, seatAt } from './team'

describe('チームの並び', () => {
  it.each([[0, 'cabd'], [1, 'acbd'], [2, 'abcd'], [3, 'abdc']])('c を %i 番目へ動かすと %s。ほかの人どうしの前後は変わらない', (to, after) => {
    expect(moveTo([...'abcd'], 'c', to).join('')).toBe(after)
  })

  it('右の端が先頭。左へ行くほど後ろになる', () => {
    const at = (x: number, members = 4) => seatAt(x, 400, 60, members)
    expect([395, 341, 339, 281, 279, 170].map(x => at(x))).toEqual([0, 0, 1, 1, 2, 3])
  })

  it('空いている席と、並びの外は、端の人の席とみなす', () => {
    expect([seatAt(170, 400, 60, 2), seatAt(-900, 400, 60, 4), seatAt(900, 400, 60, 4)]).toEqual([1, 3, 0])
  })
})
