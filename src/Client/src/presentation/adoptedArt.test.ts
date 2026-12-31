import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { actorSheet, heroStandingHd, portrait, portraitHd, potionIcon, relicIcon, cardArt, cardArtFull, heroCutin, HEROES_WITH_OWN_UI, heroUi, standingImage } from './assets'
import art from './generated/adopted-art.json'
import { cardArt as artIds, cardArtFull as fullArtIds } from './generated/actor-assets.json'

function present(url: string | null) {
  expect(url).not.toBeNull()
  expect(existsSync(join(__dirname, '../../public', url!)), url!).toBe(true)
}

describe('採用イラストと従来版', () => {
  it('行動予告とシステムの原寸版を再縮小せず、デッキとゴールド報酬は16角を保つ', () => {
    for (const category of ['intent', 'system']) {
      const dir = join(__dirname, '../../public/assets/icons', category)
      for (const file of readdirSync(dir).filter(name => name.endsWith('.png'))) {
        const png = readFileSync(join(dir, file))
        const size = ['deck.png', 'reward_gold.png'].includes(file) ? 16 : 30
        expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([size, size])
      }
    }
  })

  it.each(['guardian_mireille', 'enhancer_lyra'])('%s の選択、図鑑と戦闘素材がある', id => {
    present(portrait(id))
    present(portraitHd(id).src)
    present(heroStandingHd(id))
    present(actorSheet('heroes', id))
    present(actorSheet('heroes', id, 'battle'))
    present('/assets/v2/closeup/' + id + '.webp')
    present('/assets/v2/showcase/' + id + '.png')
  })

  it('追加の所持品はIDと同名の絵を使い、強化時も元の絵を使う', () => {
    for (const id of ['tide_shell', 'falcon_whistle', 'garnet_clasp', 'sage_wreath', 'azure_sundial', 'sun_antler',
      'obsidian_knight', 'frost_cone', 'sunset_opal', 'silver_psaltery', 'dawn_coronet', 'night_armillary']) {
      expect(relicIcon(id)).toBe('/assets/icons/relics/' + id + '.png')
      present(relicIcon(id))
    }
    for (const id of ['mist_potion', 'flare_potion', 'dusk_potion', 'starlight_potion',
      'blue_ribbon', 'crackle_tube', 'violet_incense', 'amber_comb']) {
      expect(potionIcon(id)).toBe('/assets/icons/potions/' + id + '.png')
      expect(potionIcon(id + '+')).toBe(potionIcon(id))
      present(potionIcon(id))
    }
  })

  it('追加イベントの配布画像はそれぞれ異なる専用の背景', () => {
    const backgrounds = ['dew_orchard', 'windmill_hill', 'glass_kiln', 'tide_stairs', 'star_loom', 'ember_ferry']
      .map(id => {
        const path = 'backgrounds/events/' + id + '.png'
        const data = readFileSync(join(__dirname, '../../public/assets', path))
        expect(data.equals(readFileSync(join(__dirname, '../../public', path)))).toBe(true)
        return data.toString('base64')
      })
    expect(new Set(backgrounds).size).toBe(backgrounds.length)
  })

  it.each(['rare_deterrence', 'common_immediate_response', 'common_jab', 'common_heavy_strike',
    'common_brace', 'epic_breakthrough'])('つかさの %s だけを差し替える', suffix => {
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

  it('初期・報酬・伝説の全IDと、基本攻防の全キャラ差分が表示できる', () => {
    const data = join(__dirname, '../../../Core/Data')
    const entries = (folder: string) => readdirSync(join(data, folder))
      .filter(file => file.endsWith('.json'))
      .map(file => JSON.parse(readFileSync(join(data, folder, file), 'utf8')) as { id: string; poolKinds?: string[] })
    for (const { id, poolKinds } of entries('Cards')) {
      if (poolKinds?.length) present(poolKinds.includes('Legend') ? cardArtFull(id) : cardArt(id))
    }
    for (const hero of entries('Characters')) {
      for (const id of ['universal_basic_attack', 'universal_basic_defense']) {
        const url = cardArt(id, hero.id)
        expect(url).toContain('__' + hero.id)
        present(url)
      }
    }
  })

  it('共有行動は実際の持ち主の絵だけを使う', () => {
    for (const [id, actor] of Object.entries(art.owners)) {
      present(cardArt(id, null, 'character', actor))
      expect(cardArt(id, null, 'original', actor)).toBeNull()
      if (id.startsWith('enemy_common_')) {
        expect(cardArt(id)).toBeNull()
        expect(cardArt(id, null, 'character', 'other')).toBeNull()
      }
    }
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

  it('汎用6種は全員同じ絵を使い、つかさの専用と旧レジェンダリーを一覧に残さない', () => {
    for (const id of [
      'striker_common_falcon_dive', 'striker_common_morning_dew',
      'striker_rare_twin_falls', 'striker_rare_returning_wind',
      'striker_epic_hailstorm', 'striker_epic_war_horn',
    ]) {
      const shared = cardArt(id)
      present(shared)
      for (const hero of HEROES_WITH_OWN_UI) expect(cardArt(id, hero)).toBe(shared)
    }
    expect(artIds.filter(id => id.startsWith('striker_tsukasa_'))).toEqual([])
    expect(fullArtIds.filter(id => id.startsWith('universal_legend_'))).toEqual(['universal_legend_golden_dawn'])
  })

  it('試作の立ち絵は会話に登録しない', () => {
    for (const id of ['default', 'striker_shion', 'striker_cain', 'guardian_mireille']) {
      expect(standingImage(id)).toEqual({ src: '/assets/standing_hd/' + id + '.webp', hd: true })
    }
  })
})
