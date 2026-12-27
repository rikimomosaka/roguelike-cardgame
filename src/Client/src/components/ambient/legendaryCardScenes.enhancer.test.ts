import { describe, expect, it } from 'vitest'
import { legendaryCardScene } from './legendaryCardScenes'

/** エンハンサーの本人専用レジェンダリー（リラ・セレス・リリス）。絵に合わせた演出を持つ。 */
const ENHANCER_OWNED = [
  'enhancer_lyra_legend_galaxy_song',
  'enhancer_ceres_legend_dawn_lamp',
  'enhancer_lilith_legend_dusk_vortex',
] as const
/** 絵に合わせた演出を持つ、エンハンサーとユニバーサルのレジェンダリー全部。 */
const TUNED = [...ENHANCER_OWNED, 'enhancer_legend_hymn', 'universal_legend_golden_dawn'] as const

const sceneOf = (id: string) => legendaryCardScene(id, id.startsWith('universal') ? 'universal' : 'enhancer', `/art/${id}.png`)

describe('legendaryCardScene (enhancer / universal)', () => {
  it.each(ENHANCER_OWNED)('%s は所属の既定ではなく、絵に合わせた演出を持つ', id => {
    const fallback = legendaryCardScene('no_such_card', 'enhancer', `/art/${id}.png`)
    const scene = sceneOf(id)
    expect(scene).not.toEqual(fallback)
    // ストライカーの本人専用（光 3〜5・粒 2〜3 系統）を基準にした密度: 光 3〜6・粒 2 系統以上・周期をずらす。
    expect(scene.glows?.length ?? 0).toBeGreaterThanOrEqual(3)
    expect(scene.glows?.length ?? 0).toBeLessThanOrEqual(6)
    expect(scene.particles?.length ?? 0).toBeGreaterThanOrEqual(2)
    expect(new Set(scene.glows?.map(glow => `${glow.period}:${glow.delay ?? 0}`)).size).toBe(scene.glows?.length)
  })

  it.each(TUNED)('%s の光と粒は、絵（112×157）の中に置く', id => {
    const scene = sceneOf(id)
    expect([scene.width, scene.height]).toEqual([112, 157])
    for (const glow of scene.glows ?? []) {
      expect(glow.x, 'glow x').toBeGreaterThanOrEqual(0)
      expect(glow.x, 'glow x').toBeLessThanOrEqual(112)
      expect(glow.y, 'glow y').toBeGreaterThanOrEqual(0)
      expect(glow.y, 'glow y').toBeLessThanOrEqual(157)
      expect(glow.min, 'glow min').toBeLessThan(glow.max)
      // 主役なので背景より強くてよいが、絵を白く飛ばさない。
      expect(glow.max, 'glow max').toBeLessThanOrEqual(0.6)
    }
    for (const ray of scene.rays ?? []) {
      expect(ray.x, 'ray x').toBeGreaterThanOrEqual(0)
      expect(ray.x, 'ray x').toBeLessThanOrEqual(112)
      expect(ray.min, 'ray min').toBeLessThan(ray.max)
      expect(ray.max, 'ray max').toBeLessThanOrEqual(0.6)
    }
    for (const group of scene.particles ?? []) {
      expect(group.count, 'particle count').toBeGreaterThan(0)
      expect(group.colors.length, 'particle colors').toBeGreaterThan(0)
      // 粒が出る範囲は、絵に掛かっている（落ちてくる花びらは上・右の外から入ってよい）。
      expect(group.area.x, 'area x').toBeLessThan(112)
      expect(group.area.y, 'area y').toBeLessThan(157)
      expect(group.area.x + group.area.w, 'area right').toBeGreaterThan(0)
      expect(group.area.y + group.area.h, 'area bottom').toBeGreaterThan(0)
    }
    // 1 枚あたりの粒は、ストライカーの本人専用（多い物で 34）と同じくらいまで。
    const particles = (scene.particles ?? []).reduce((sum, group) => sum + group.count, 0)
    expect(particles).toBeLessThanOrEqual(40)
  })
})
