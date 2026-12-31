import { describe, expect, it } from 'vitest'
import { readPng } from '../../../../../tools/art-pipeline/png.mjs'
import { mapConcept } from '../../presentation/actScenery'
import { kyoshokuChest } from '../../presentation/assets'
import { choicesSide, eventPlace, placeOf } from '../world/places'
import { CHEST, chestIdle, chestPose, paintChest } from './chestPaint'
import { TONE } from './plot'

const designs = ['shrine', 'forest', 'cave', 'hell'] as const
const concepts = designs.map((_, i) => ({
  currentAct: Math.max(1, i), firstAct: { id: i === 1 ? 'legacy' : 'wa-forest-shrine', name: '' },
}))

describe('地形別の宝箱と出会い', () => {
  const { width, height, data } = readPng('public' + kyoshokuChest)
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height)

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

  it('虚飾の金属箱は継ぎ目から開き、脚とケーブルを残して錠が下りる', () => {
    const { chest, treasure } = mapConcept({ currentAct: 2 }, { patternId: 'kyoshoku' })
    expect([chest, treasure]).toEqual(['kyoshoku', 'treasure_kyoshoku'])
    expect([width, height]).toEqual([CHEST.width, CHEST.height])
    const draw = (open: number) => {
      const out = new Uint32Array(width * height)
      paintChest({ width, height, out }, { ...chestIdle(0), open, leak: 0 }, chest, pixels)
      return out
    }
    const closed = draw(0)
    const opened = draw(1)
    const lock = 55 * width + CHEST.footX
    expect(closed[lock]).toBe(pixels[lock])
    expect(opened[lock + 10 * width]).toBe(pixels[lock])
    expect(opened[30 * width + CHEST.footX]).not.toBe(closed[30 * width + CHEST.footX])
    expect(opened.slice(77 * width)).toEqual(closed.slice(77 * width))
  })

  it.each([chestIdle(0), chestPose(4000, 3)])('発光を除いても不透明な領域の形が異なる（開き $open）', pose => {
    const masks: Uint32Array[] = []
    for (const design of [...designs, 'kyoshoku'] as const) {
      const out = new Uint32Array(width * height)
      paintChest({ width, height, out }, { ...pose, leak: 0 }, design, pixels)
      expect(out[CHEST.footY * width + CHEST.footX - 26]).toBeTruthy()
      for (const other of masks) {
        const diff = out.filter((color, i) => Boolean(color) !== Boolean(other[i]))
        expect(diff.length, design).toBeGreaterThan(100)
      }
      masks.push(out)
      for (const luck of [0, 1, 2, 3] as const) {
        const lit = chestPose(520 * luck + 10, luck)
        const frame = new Uint32Array(width * height)
        paintChest({ width, height, out: frame }, { ...lit, open: pose.open }, design, pixels)
        expect(frame.includes(TONE[lit.tone][0])).toBe(true)
      }
    }
  })
})
