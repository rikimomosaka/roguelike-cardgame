import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cardArt, cardArtFull, heroCutin, HEROES_WITH_OWN_UI, heroUi, standingImage } from './assets'
import art from './generated/adopted-art.json'

function present(url: string | null) {
  expect(url).not.toBeNull()
  expect(existsSync(join(__dirname, '../../public', url!)), url!).toBe(true)
}

describe('採用イラストと従来版', () => {
  it.each(['rare_deterrence', 'common_immediate_response'])('つかさの %s だけを差し替える', suffix => {
    const id = 'universal_' + suffix
    const shared = '/assets/cards/art/' + id + '.png'
    const variant = cardArt(id, 'tutorial_tsukasa')
    expect(variant).toBe('/assets/cards/art/' + id + '__tutorial_tsukasa.png')
    present(variant)
    expect(cardArt(id)).toBe(shared)
    for (const hero of HEROES_WITH_OWN_UI) {
      expect(cardArt(id, hero, 'original')).toBe(shared)
      if (hero !== 'tutorial_tsukasa') expect(cardArt(id, hero)).toBe(shared)
    }
  })

  it.each(['common_jab', 'common_heavy_strike', 'common_brace', 'epic_breakthrough'])(
    '現行維持の %s に専用絵を使わない', suffix => {
      const id = 'universal_' + suffix
      expect(cardArt(id, 'tutorial_tsukasa')).toBe('/assets/cards/art/' + id + '.png')
    },
  )

  it('基本攻防は全員に絵違いがあり、従来版に戻せる', () => {
    for (const hero of HEROES_WITH_OWN_UI) {
      for (const id of ['universal_basic_attack', 'universal_basic_defense']) {
        expect(cardArt(id, hero)).toContain('__' + hero)
        present(cardArt(id, hero))
        present(cardArt(id, hero, 'original'))
      }
      present(heroCutin(hero, 'character'))
      expect(heroCutin(hero, 'original')).toBeNull()
      expect(heroUi(hero, 'combo')).toEqual(heroUi(hero, 'combo', 'original'))
    }
  })

  it('共有行動の敵を取り違えず、単独のウィスプも解決する', () => {
    for (const [id, actor] of Object.entries(art.owners)) {
      present(cardArt(id, null, 'character', actor))
      expect(cardArt(id, null, 'original', actor)).toBeNull()
      if (id.startsWith('enemy_common_')) {
        expect(cardArt(id)).toBeNull()
        expect(cardArt(id, null, 'character', 'other')).toBeNull()
      }
    }
    present(cardArt('starter_summon_3'))
  })

  it('全面絵と旧版を保持し、比較6件のうち現行維持の3件を上書きしない', () => {
    for (const id of art.full) {
      present(cardArtFull(id))
      present(cardArtFull(id, 'original'))
      expect(cardArtFull(id)).not.toBe(cardArtFull(id, 'original'))
    }
    const dawn = 'universal_legend_golden_dawn'
    present(cardArtFull(dawn))
    expect(cardArtFull(dawn)).toBe(cardArtFull(dawn, 'original'))
    for (const key of [...art.replaced, ...art.added]) {
      const [id, hero] = key.split('__')
      present(cardArt(id, hero))
      if (art.replaced.includes(key)) present(cardArt(id, hero, 'original'))
    }
    for (const id of ['striker_sera_ext_swallow_return', 'striker_phase_motion_form', 'striker_phase_quelling_shout']) {
      expect(cardArt(id)).toBe(cardArt(id, null, 'original'))
    }
    for (const id of ['striker_epic_hundred_blows', 'striker_phase_calm_blade', 'striker_sera_ext_blade_gale']) {
      expect(cardArt(id)).not.toBe(cardArt(id, null, 'original'))
    }
  })

  it('試作の立ち絵は会話に登録しない', () => {
    for (const id of ['default', 'striker_shion', 'striker_cain', 'guardian_mireille']) {
      expect(standingImage(id)).toEqual({ src: '/assets/standing_hd/' + id + '.webp', hd: true })
    }
  })
})
