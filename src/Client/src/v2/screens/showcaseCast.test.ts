// 実演に出る主人公の決まり事（絵がある・舞台に収まる・技の光がちゃんと打たれる）。
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { CharacterCatalog } from '../../api/catalog'
import { heroMotions } from '../../presentation/assets'
import type { PixelFx } from '../fx/pixelFx'
import { heroSheet, standSheet } from '../ui/heroSheets'
import { HERO_PLACES } from '../world/heroPlaces'
import { placeOf } from '../world/places'
import { CAST, castOf } from './showcaseCast'

/** 頼まれた事だけを覚える筆。 */
function brush() {
  const calls: { name: string; args: unknown[] }[] = []
  const fx = new Proxy({}, { get: (_, name: string) => (...args: unknown[]) => { calls.push({ name, args }) } }) as unknown as PixelFx
  return { fx, calls }
}

describe('実演の出演者', () => {
  it('どの主人公も 1 度ずつ、自分のためだけに描いた絵の前に立つ。使っていない絵は無い', () => {
    const ids = CAST.map(hero => hero.id)
    expect(new Set(ids).size).toBe(CAST.length)
    for (const { id, place } of CAST) {
      expect(placeOf(place).art, id).toBe(`/assets/v2/showcase/${id}.png`)
      expect(HERO_PLACES[id], id).toBeDefined()
      expect(existsSync(join('public', (heroSheet(id)?.src ?? standSheet('heroes', id)).replace(/\?.*$/, ''))), id).toBe(true)
    }
    expect(readdirSync('public/assets/v2/showcase').sort()).toEqual(ids.map(id => `${id}.png`).sort())
  })

  it('まだゲームに出ていないのはセレスだけで、名乗りを自分で持つ。非表示の案内役は出ない', () => {
    expect(CAST.filter(hero => hero.guest).map(hero => hero.id)).toEqual(['enhancer_ceres'])
    expect(CAST.filter(hero => !hero.guest && !heroMotions(hero.id)).map(hero => hero.id)).toEqual([])
    expect(CAST.map(hero => hero.id)).not.toContain('tutorial_tsukasa')
  })

  it('出るのは、選べる主人公だけ。準備中・非表示・データに無い人は出ない', () => {
    const entry = (over: { hidden?: boolean; playable?: boolean } = {}) => ({ name: '', ...over })
    const catalog = {
      default: entry({ playable: true }), striker_cain: entry(), enhancer_lyra: entry({ playable: false }), guardian_baldo: entry({ hidden: true }),
    } as unknown as CharacterCatalog
    expect(castOf(catalog).map(hero => hero.id).sort()).toEqual(['default', 'enhancer_ceres', 'striker_cain'])
  })

  it('誰を選べるか分からない間（データが届く前・届かない時）は、名乗りを自分で持つ人だけ', () => {
    for (const catalog of [null, {}]) expect(castOf(catalog).map(hero => hero.id)).toEqual(['enhancer_ceres'])
  })

  it.each(CAST.map(hero => [hero.id, hero] as const))('%s の技は、2 つとも舞台の中に描かれる', (_, hero) => {
    const side = hero.mirrored ? -1 : 1
    const foot = { x: 1280 * hero.x, y: 720 - hero.foot }
    const at = vi.fn((forward: number, up: number) => ({ x: foot.x + forward * side, y: foot.y - up }))
    for (const feat of hero.feats) {
      const front = brush()
      const back = brush()
      at.mockClear()
      feat.draw({ front: front.fx, back: back.fx, at, side })
      expect(front.calls.length + back.calls.length).toBeGreaterThan(0)
      for (const { value } of at.mock.results) {
        // 上下の帯（48 px と 150 px）の間に収める。
        expect(value.x).toBeGreaterThan(0)
        expect(value.x).toBeLessThan(1280)
        expect(value.y).toBeGreaterThan(48)
        expect(value.y).toBeLessThan(570)
      }
    }
  })
})
