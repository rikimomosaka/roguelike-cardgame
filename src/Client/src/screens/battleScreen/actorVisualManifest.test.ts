import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  actorSizeClassForTier,
  PLAYABLE_ACTOR_VISUAL_IDS,
  resolveActorImpactAnchorY,
  resolveActorImpactCenterRatio,
  resolveActorStageProfile,
  resolveActorVisual,
} from './actorVisualManifest'
import actorAssets from '../../presentation/generated/actor-assets.json'

const metrics = actorAssets.actors as Record<string, { centerY: number; footprint: number; top: number; bottom: number }>

describe('actorVisualManifest', () => {
  it.each(PLAYABLE_ACTOR_VISUAL_IDS)('provides square sheets and stage metrics for %s', (id) => {
    const visual = resolveActorVisual({
      isHero: true,
      characterId: id,
      side: 'Ally',
    })

    expect(visual?.image).toBe(`/assets/actors/heroes/${id}/stand.png`)
    expect(visual?.portrait).toBe(id === 'enhancer_ceres' ? visual?.image : `/assets/portraits/${id}.png`)
    const size = id === 'tutorial_tsukasa' ? 256 : 128
    for (const sheet of Object.values(visual?.animations ?? {})) {
      expect(sheet.src).toBe(`/assets/actors/heroes/${id}/battle.png` + (id === 'default' ? '?v=991bf2fbfcd6' : ''))
      expect(sheet.atlas).toMatchObject({ size, columns: 8 })
      expect(sheet.frameWidth).toBe(size)
      expect(sheet.frameHeight).toBe(size)
    }
    expect(visual?.animations?.idle?.loop).toBe(true)
    expect(visual?.stage?.footGap).toBe(8)
    expect(visual?.stage?.displayHeight).toBe(256)
  })

  it('セラの待機は配布シートと同じ版で、斬撃を含まない先頭2行だけをループする', () => {
    const anim = resolveActorVisual({ isHero: true, characterId: 'default', side: 'Ally' })!.animations!
    const png = readFileSync('public/assets/actors/heroes/default/battle.png')
    const version = createHash('sha256').update(png).digest('hex').slice(0, 12)
    expect(anim.idle!.src).toBe(`/assets/actors/heroes/default/battle.png?v=${version}`)
    expect(anim.idle!.atlas!.indices).toEqual(Array.from({ length: 16 }, (_, i) => i))
    expect(anim.still!.atlas!.indices).toEqual([8])
    for (const attack of [anim.attack!, anim.attackAlt!, anim.attackThird!]) {
      expect(attack.loop).toBe(false)
      expect(attack.atlas!.indices.slice(1, -1).every(i => i >= 16)).toBe(true)
    }
  })

  it.each(PLAYABLE_ACTOR_VISUAL_IDS)('maps approved frames for %s', id => {
    const anim = resolveActorVisual({ isHero: true, characterId: id, side: 'Ally' })?.animations
    const tsukasa = id === 'tutorial_tsukasa'
    expect(anim?.idle).toMatchObject({ frameCount: 16, durationMs: tsukasa ? 3600 : 1600 })
    expect(anim?.still).toMatchObject({ frameCount: 1, loop: true })
    for (const name of ['attack', 'attackAlt', 'attackThird'] as const) {
      expect(anim?.[name]).toMatchObject({ frameCount: 16, durationMs: 600, loop: false })
    }
    for (const name of ['guard', 'cast', 'down'] as const) {
      expect(anim?.[name]).toMatchObject({ frameCount: 16, durationMs: 720, loop: false })
    }
    expect(anim?.hurt).toMatchObject({ frameCount: tsukasa ? 11 : 12, durationMs: 400 })
    expect(anim?.skill).toMatchObject({ frameCount: 16, durationMs: 800 })
    expect(anim?.tactical).toMatchObject({ frameCount: tsukasa ? 10 : 16, durationMs: tsukasa ? 720 : 800 })
    if (id === 'striker_shion') {
      expect(anim?.tacticalReturn).toMatchObject({ frameCount: 16, durationMs: 800 })
      expect(anim?.tacticalReturn?.atlas?.indices).not.toEqual(anim?.tactical?.atlas?.indices)
    }
    for (const sheet of Object.values(anim ?? {})) {
      expect(sheet.atlas?.indices).toHaveLength(sheet.frameCount)
      if (!tsukasa && !sheet.loop) {
        const ms = sheet.atlas!.frameMs!
        expect(ms).toHaveLength(sheet.frameCount)
        expect(ms.every(value => value > 0)).toBe(true)
        expect(ms.reduce((total, value) => total + value, 0)).toBe(sheet.durationMs)
      }
    }
  })

  it.each([
    'default', 'striker_shion', 'striker_cain',
    'guardian_mireille', 'guardian_sylvie', 'guardian_baldo',
    'tactician_yuno', 'tactician_theo', 'tactician_arle',
    'enhancer_lyra', 'enhancer_ceres', 'enhancer_lilith',
  ])('uses the closed pose once per idle loop for %s', id => {
    const anim = resolveActorVisual({ isHero: true, characterId: id, side: 'Ally' })!.animations!
    const [closed] = anim.still!.atlas!.indices
    const sequence = anim.idle!.atlas!.indices
    expect(sequence[8]).toBe(closed)
    expect(sequence.filter((cell, i) => cell !== sequence[(i + 1) % sequence.length]).length)
      .toBeGreaterThanOrEqual(14)
    expect(anim.idle!.atlas!.indices.filter(cell => cell === closed)).toHaveLength(1)
  })

  it('blinks once per Tsukasa idle loop and holds the same closed eyes for still', () => {
    const anim = resolveActorVisual({ isHero: true, characterId: 'tutorial_tsukasa', side: 'Ally' })!.animations!
    const { indices, frameMs } = anim.idle!.atlas!
    expect(frameMs).toEqual([200, 100, 300, 100, 700, 100, 300, 100, 50, 100, 50, 500, 100, 300, 100, 500])
    expect(indices[8]).toBe(indices[10])
    expect(indices.filter(cell => cell === indices[8])).toHaveLength(2)
    expect(indices.filter(cell => cell === indices[9])).toHaveLength(1)
    expect(anim.still!.atlas!.indices).toEqual([indices[9]])
  })

  it('reuses Tsukasa’s open-eyed idle pose at motion boundaries', () => {
    const anim = resolveActorVisual({ isHero: true, characterId: 'tutorial_tsukasa', side: 'Ally' })!.animations!
    const idlePose = anim.idle!.atlas!.indices[0]
    for (const name of ['attack', 'attackAlt', 'attackThird', 'guard', 'cast', 'tactical', 'skill', 'hurt'] as const) {
      const cells = anim[name]!.atlas!.indices
      expect(cells[0], name).toBe(idlePose)
      expect(cells.at(-1), name).toBe(idlePose)
    }
    expect(anim.down!.atlas!.indices[0]).toBe(idlePose)
  })

  it.each([
    'guardian_mireille', 'guardian_sylvie', 'guardian_baldo',
    'tactician_yuno', 'tactician_theo', 'tactician_arle',
    'enhancer_lilith', 'enhancer_lyra', 'enhancer_ceres',
  ])('returns to the initial pose except for the held closed eyes and down pose of %s', id => {
    const hero = resolveActorVisual({ isHero: true, characterId: id, side: 'Ally' })!
    expect(hero.image).toBe(`/assets/actors/heroes/${id}/stand.png`)
    const anim = hero.animations!
    const start = anim.idle!.atlas!.indices[0]
    expect(anim.still!.atlas!.indices[0]).not.toBe(start)
    for (const name of ['attack', 'attackAlt', 'attackThird', 'guard', 'cast', 'tactical', 'skill', 'hurt', 'down'] as const) {
      const cells = anim[name]!.atlas!.indices
      expect(cells[0], name).toBe(start)
      if (name === 'down') expect(cells.at(-1)).not.toBe(start)
      else expect(cells.at(-1), name).toBe(start)
    }
  })

  it('routes enemy and summon art to separate asset namespaces', () => {
    expect(resolveActorVisual({
      isHero: false,
      imageId: 'slime_king',
      side: 'Enemy',
    })?.image).toBe('/assets/actors/enemies/slime_king/stand.png')
    expect(resolveActorVisual({
      isHero: false,
      imageId: 'wisp',
      side: 'Ally',
    })?.image).toBe('/assets/actors/units/wisp/stand.png')
  })

  it('falls back to the striker visual for an unknown hero id', () => {
    expect(resolveActorVisual({
      isHero: true,
      characterId: 'future_character',
      side: 'Ally',
    })?.image).toBe('/assets/actors/heroes/default/stand.png')
  })

  it('classifies height tiers into stable presentation sizes', () => {
    expect(actorSizeClassForTier(1)).toBe('small')
    expect(actorSizeClassForTier(3)).toBe('small')
    expect(actorSizeClassForTier(4)).toBe('medium')
    expect(actorSizeClassForTier(6)).toBe('medium')
    expect(actorSizeClassForTier(7)).toBe('large')
    expect(actorSizeClassForTier(10)).toBe('large')
  })

  it('draws every actor at the same scale: the size difference lives inside the 128x128 canvas', () => {
    const slime = resolveActorVisual({ isHero: false, imageId: 'slime_green_s', side: 'Enemy' })
    const boss = resolveActorVisual({ isHero: false, imageId: 'act2_boss', side: 'Enemy' })
    expect(slime?.stage?.displayHeight).toBe(256)
    expect(boss?.stage?.displayHeight).toBe(256)
    // 影の幅はキャラの横幅で決まるので、小さい敵ほど狭い。
    expect(slime!.stage!.shadowWidth).toBeLessThan(boss!.stage!.shadowWidth)
    // 位相の輪はドットの横幅そのもの（影のように 0.8 倍にしない）。
    expect(slime!.stage!.bodyWidth).toBeLessThan(boss!.stage!.bodyWidth)
    expect(slime!.stage!.bodyWidth).toBeGreaterThan(slime!.stage!.shadowWidth)
    expect(slime!.stage!.footGap).toBeGreaterThanOrEqual(0)
  })

  it.each([
    '/assets/actors/enemies/cave_bat_a/stand.png',
    '/assets/actors/enemies/cave_bat_b/stand.png',
    '/assets/actors/units/wisp/stand.png',
    '/assets/actors/enemies/six_ghost/stand.png',
  ])('keeps flying actors in the air inside the art, never lifting the sprite: %s', (image) => {
    expect(resolveActorStageProfile(image)).toEqual({ airborne: true, liftRatio: 0 })
  })

  it('marks the head of the curled-up sleeping dragon, and leaves upright actors unmarked', () => {
    const dragon = resolveActorVisual({ isHero: false, imageId: 'dragon_sleep', side: 'Enemy' })
    const hero = resolveActorVisual({ isHero: true, characterId: 'default', side: 'Ally' })

    // 頭は絵の左下にある（頭頂 headTop は翼の先なので、そこからは出さない）。
    expect(dragon?.stage?.headAnchor).toEqual({ x: 92, y: 196 })
    expect(dragon!.stage!.headAnchor!.y).toBeGreaterThan(dragon!.stage!.headTop + 60)
    expect(dragon!.stage!.headAnchor!.x).toBeLessThan(dragon!.stage!.displayHeight / 2)
    expect(hero?.stage?.headAnchor).toBeUndefined()
  })

  it('treats grounded and unknown actors as grounded', () => {
    expect(resolveActorStageProfile('/assets/actors/enemies/slime_big/stand.png')).toEqual({ airborne: false, liftRatio: 0 })
    expect(resolveActorStageProfile('/assets/actors/enemies/future_enemy/stand.png')).toEqual({ airborne: false, liftRatio: 0 })
  })

  it('anchors impact feedback to the visible silhouette measured at build time', () => {
    expect(resolveActorImpactCenterRatio('/assets/actors/enemies/cave_bat_a/stand.png'))
      .toBe(metrics['enemies/cave_bat_a'].centerY)
    expect(resolveActorImpactCenterRatio('/assets/actors/heroes/default/stand.png'))
      .toBe(metrics['heroes/default'].centerY)
    expect(resolveActorImpactCenterRatio('/assets/actors/enemies/future_enemy/stand.png')).toBe(0.6)
    // キャンバス下端 y=198、表示 256px のとき、中心は 198 − 256 × (1 − centerY)。
    const bat = metrics['enemies/cave_bat_a'].centerY
    expect(resolveActorImpactAnchorY('/assets/actors/enemies/cave_bat_a/stand.png', 256, 198))
      .toBe(Math.round(198 - 256 * (1 - bat)))
  })
})
