import { describe, expect, it } from 'vitest'
import type { BackpackDto, PackItem } from '../../api/types'
import { STOW, brewedSince, castsSkill, stowLead, stowTimes } from './brew'
import type { Beat } from './playback'

const item = (id: number, definitionId: string, over: Partial<PackItem> = {}): PackItem =>
  ({ id, definitionId, position: { x: id, y: 0 } as PackItem['position'], shape: '1', origin: 'Stored', consumable: true, ...over })
const bag = (...items: PackItem[]): BackpackDto => ({ width: 4, height: 3, items })
const beat = (over: Partial<Beat> = {}): Beat => ({ kind: 'effect', ms: 400, contactMs: 0, hits: [], changes: [], floats: [], startCues: [], cues: [], ...over })

describe('brewedSince: 新しくできた品', () => {
  it('戦技・奥義で増えた試薬を、バックパックの順に拾う', () => {
    const before = bag(item(1, 'health_potion'))
    const after = bag(item(1, 'health_potion'), item(2, 'arle_spark', { brewed: true }), item(3, 'arle_frost', { brewed: true }))
    expect(brewedSince(before, after).map(made => made.id)).toEqual([2, 3])
  })

  it('調合で中身が替わった品（番号は同じ）も、新しい品として拾う', () => {
    const before = bag(item(1, 'arle_spark', { brewed: true }), item(2, 'fire_potion'))
    const after = bag(item(1, 'arle_blaze', { brewed: true }))
    expect(brewedSince(before, after).map(made => made.definitionId)).toEqual(['arle_blaze'])
  })

  it('前からある試薬・調合ではない品（報酬など）・場所を替えただけの品は拾わない', () => {
    const before = bag(item(1, 'arle_spark', { brewed: true }))
    const after = bag(item(1, 'arle_spark', { brewed: true, position: { x: 3, y: 2 } as PackItem['position'] }), item(2, 'health_potion'))
    expect(brewedSince(before, after)).toEqual([])
    expect(brewedSince(null, after)).toEqual([])
    expect(brewedSince(before, undefined)).toEqual([])
  })
})

describe('飛ばす順番と間', () => {
  it('戦技・奥義で作った時は、その技の見せ場の後に、手元を離れる（前に流す拍があれば、その分だけ後）', () => {
    const tactical = beat({ kind: 'skill', skill: 'tactical', casterId: 'hero', ms: 880 })
    const ultimate = beat({ kind: 'skill', skill: 'ultimate', casterId: 'hero', ms: 2300 })
    expect(castsSkill([tactical], 'hero')).toBe(true)
    expect(stowLead([tactical], 'hero')).toBe(STOW.tactical)
    expect(stowLead([ultimate], 'hero')).toBe(STOW.ultimate)
    expect(stowLead([beat({ ms: 300 }), tactical], 'hero')).toBe(300 + STOW.tactical)
  })

  it('技を使っていない時（調合）・ほかの人の技の時は、体が動き始めてすぐ', () => {
    const other = beat({ kind: 'skill', skill: 'ultimate', casterId: 'friend', ms: 2300 })
    expect(castsSkill([beat()], 'hero')).toBe(false)
    expect(castsSkill([other], 'hero')).toBe(false)
    expect(stowLead([], 'hero')).toBe(STOW.mix)
    expect(stowLead([other], 'hero')).toBe(STOW.mix)
  })

  it('品は、同じ間で 1 つずつ続けて手元を離れ、同じ時間で着く', () => {
    const times = [0, 1, 2].map(index => stowTimes(500, index))
    expect(times.map(time => time.leave)).toEqual([500, 500 + STOW.step, 500 + STOW.step * 2])
    expect(times.every(time => time.land - time.leave === STOW.fly)).toBe(true)
  })
})
