// 残光の分身（セラだけ）: 誰が持つか・誰の所へ行くか・どこに立つか。
import { describe, expect, it } from 'vitest'
import { cloneSpot, hasClone, nextAim } from './clone'
import type { Place } from './places'
import { participant, state } from './testBattle'

const hits = (...ids: string[]) => ids
const place = (x: number, bodyWidth: number, over: Partial<Place> = {}): Place =>
  ({ x, ground: 440, headX: x, headY: 240, topY: 230, bodyX: x, centerY: 340, bodyWidth, tag: 1, room: 200, overRoom: 200, ...over })

describe('残光の分身', () => {
  it('分身を持つのは、セラだけ（ほかの主人公と、呼んだ仲間・敵には無い）', () => {
    const base = state()
    const with_ = (characterId: string) => ({ ...base, participants: [participant(base, { characterId })] })
    expect(hasClone(with_('default'), 'hero')).toBe(true)
    expect(hasClone(with_('striker_shion'), 'hero')).toBe(false)
    expect(hasClone(with_('default'), 'e1')).toBe(false)
    expect(hasClone(base, 'hero')).toBe(false)
  })

  it('今の相手がこの一撃も受けているなら、動かない（全体攻撃）。受けていなければ、受けた人の所へ移る', () => {
    expect(nextAim(hits('e1', 'e2', 'e3'), 'e2')).toBe('e2')
    expect(nextAim(hits('e1', 'e3'), 'e2')).toBe('e1')
    expect(nextAim(hits('e3'), null)).toBe('e3')
  })

  it('誰も攻撃を受けない時は、居場所を変えない（いない敵へは向かわない）', () => {
    expect(nextAim([], 'e2')).toBe('e2')
    expect(nextAim([], null)).toBeNull()
  })

  it('相手の体のすぐ左に、同じ地面の上で立つ', () => {
    const home = place(300, 90)
    const target = place(900, 160, { bodyX: 910, ground: 438 })
    const spot = cloneSpot(home, target)
    expect(spot.ground).toBe(438)
    expect(spot.x + home.bodyWidth / 2).toBeLessThanOrEqual(target.bodyX - target.bodyWidth / 2)
    expect(spot.x + home.bodyWidth / 2).toBeGreaterThan(target.bodyX - target.bodyWidth / 2 - 24)
    // まだ誰の所へも行かない時は、本人の一歩前（重なって隠れない）。
    const beside = cloneSpot(home, undefined)
    expect(beside.x).toBeGreaterThan(home.x)
    expect(beside.x).toBeLessThan(home.x + home.bodyWidth)
  })
})
