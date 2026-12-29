import { describe, expect, it } from 'vitest'
import { mapConcept } from '../../presentation/actScenery'
import { choicesSide, eventPlace, placeOf } from '../world/places'
import { CHEST, chestIdle, chestPose, paintChest } from './chestPaint'
import { TONE } from './plot'

const designs = ['shrine', 'forest', 'cave', 'hell'] as const
const concepts = designs.map((_, i) => ({
  currentAct: Math.max(1, i), firstAct: { id: i === 1 ? 'legacy' : 'wa-forest-shrine', name: '' },
}))

describe('地形別の宝箱と出会い', () => {
  it('地形の登録を共有し、未知の地形には基本形を出す', () => {
    const signs = new Set<string>()
    concepts.forEach((run, i) => {
      const { chest, treasure } = mapConcept(run)
      expect(chest).toBe(designs[i])
      expect(placeOf(treasure).art).toBe(`/assets/v2/places/treasure_${chest}.png`)
      const sign = eventPlace('crossroads_signpost', 'lost_caravan', run)
      signs.add(placeOf(sign).art)
      expect(choicesSide('travelers_camp', null, run)).toBe('right')
      expect(choicesSide('crossroads_signpost', 'lost_caravan', run)).toBe('left')
    })
    expect(signs.size).toBe(4)
    for (const currentAct of [1, 9]) {
      expect(mapConcept({ currentAct, firstAct: { id: 'unknown', name: '' } })).toMatchObject({ chest: 'basic', treasure: 'treasure' })
    }
  })

  it.each([chestIdle(0), chestPose(4000, 3)])('発光を除いても不透明な領域の形が異なる（開き $open）', pose => {
    const { width, height } = CHEST
    const masks: Uint32Array[] = []
    for (const design of designs) {
      const out = new Uint32Array(width * height)
      paintChest({ width, height, out }, { ...pose, leak: 0 }, design)
      expect(out[CHEST.footY * width + CHEST.footX - 26]).toBeTruthy()
      for (const other of masks) {
        const diff = out.filter((color, i) => Boolean(color) !== Boolean(other[i]))
        expect(diff.length, design).toBeGreaterThan(100)
      }
      masks.push(out)
      for (const luck of [0, 1, 2, 3] as const) {
        const lit = chestPose(520 * luck + 10, luck)
        const frame = new Uint32Array(width * height)
        paintChest({ width, height, out: frame }, { ...lit, open: pose.open }, design)
        expect(frame.includes(TONE[lit.tone][0])).toBe(true)
      }
    }
  })
})
