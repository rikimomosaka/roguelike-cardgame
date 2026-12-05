import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { HEROES_WITH_OWN_UI, cardBack, heroUi, heroUiGlow, type HeroUiPart } from './assets'

const PUBLIC = path.resolve(__dirname, '../../public')
const PARTS: HeroUiPart[] = ['combo', 'tactical', 'ultimate', 'ready', 'energy', 'intent_plate']

describe('主人公ごとの戦闘操作UI', () => {
  it('選べるキャラとチュートリアルのつかさは、全員が専用UIを持つ（全部品の絵がある）', () => {
    for (const id of ['default', 'striker_shion', 'striker_cain', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra', 'tutorial_tsukasa']) {
      expect(HEROES_WITH_OWN_UI.has(id)).toBe(true)
      for (const part of PARTS) expect(fs.existsSync(path.join(PUBLIC, heroUi(id, part)))).toBe(true)
    }
  })

  it('専用UIが無いキャラ（新キャラの試作・設定抜け）は汎用の枠と汎用の光の色', () => {
    expect(heroUi('new_hero_test', 'ready')).toBe('/assets/ui/heroes/default_frame/ready.png')
    expect(heroUi(null, 'energy')).toBe('/assets/ui/heroes/default_frame/energy.png')
    for (const part of PARTS) expect(fs.existsSync(path.join(PUBLIC, heroUi(undefined, part)))).toBe(true)
    expect(heroUiGlow('new_hero_test')).toBe('#e8c87a')
    expect(heroUiGlow('striker_shion')).not.toBe('#e8c87a')
  })

  it('カードの背面の絵がある', () => {
    expect(fs.existsSync(path.join(PUBLIC, cardBack()))).toBe(true)
  })
})
