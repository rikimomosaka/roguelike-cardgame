import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { TSUKASA_EXPRESSIONS, TITLE_LOGO, heroStandingHd, pickPortrait, portraitHd, standingImage } from './assets'

const PUBLIC = path.resolve(__dirname, '../../public')
const HEROES = ['default', 'striker_shion', 'striker_cain', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra', 'tutorial_tsukasa']
const STANDING = ['default', 'striker_shion', 'striker_cain', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra', 'tsukasa']
/** ドット絵ではない大きな絵 1 枚の上限。PNG のままだと 400 KB〜2 MB あり、回線の遠い人には重い（2026-12-12）。 */
const MAX_BYTES = 200 * 1024

/** 表示用の絵が WebP で置いてあり、重すぎないことを確かめる。 */
function expectLightWebp(src: string) {
  expect(src, src).toMatch(/\.webp$/)
  const file = path.join(PUBLIC, src)
  expect(fs.existsSync(file), src).toBe(true)
  expect(fs.statSync(file).size, src).toBeLessThan(MAX_BYTES)
}

describe('ドット絵ではない大きな絵（きれいな立ち絵・顔絵・タイトルロゴ）', () => {
  it('きれいな顔絵は WebP で、1 枚 200 KB 未満', () => {
    for (const id of HEROES) {
      const image = portraitHd(id)
      expect(image.hd).toBe(true)
      expectLightWebp(image.src)
      if (id === 'tutorial_tsukasa') {
        expect(image.src).toBe('/assets/portraits_hd/tutorial_tsukasa.webp')
        expectLightWebp(pickPortrait(id).src)
      } else {
        expect(pickPortrait(id)).toEqual(image)
      }
    }
  })

  it('きれいな立ち絵（会話・奥義のカットイン）は WebP で、1 枚 200 KB 未満', () => {
    for (const id of STANDING) {
      const image = standingImage(id)
      expect(image.hd).toBe(true)
      expectLightWebp(image.src)
    }
    for (const id of HEROES) expectLightWebp(heroStandingHd(id)!)
  })

  it('つかさの会話用27表情には、それぞれ専用のHDと代替のドット絵がある', () => {
    const expressions = Object.keys(TSUKASA_EXPRESSIONS)
    expect(expressions).toHaveLength(27)
    expect(expressions[7]).toBe('sparkle')
    expect(TSUKASA_EXPRESSIONS.sparkle).toBe('期待')
    expect(expressions.slice(17, 19)).toEqual(['squeeze', 'blush'])
    expect(expressions.slice(24)).toEqual(['blush_g', 'blush_i', 'blush_j'])
    for (const expression of expressions) {
      const { src, hd, fallback } = standingImage('tsukasa', expression)
      expect(hd).toBe(true)
      expect(src).toBe(expression === 'normal' ? '/assets/dialogue/tsukasa.webp' : `/assets/dialogue/tsukasa_${expression}.webp`)
      expect(fallback).toBe(`/assets/dialogue/tsukasa_${expression}.png`)
      expectLightWebp(src)
      expect(fs.existsSync(path.join(PUBLIC, fallback!))).toBe(true)
    }
  })

  it('従来版に追加表情を指定した場合は従来の通常顔を使う', () => {
    for (const expression of ['blush_g', 'blush_i', 'blush_j']) {
      expect(standingImage('tsukasa', expression, 'original')).toEqual(standingImage('tsukasa', 'normal', 'original'))
    }
  })

  it('タイトルロゴは WebP で、200 KB 未満', () => {
    expectLightWebp(TITLE_LOGO)
  })

  it('表示用の場所に、元の大きな PNG を置いていない（元の絵は art/source/ にある）', () => {
    for (const dir of ['assets/standing_hd', 'assets/portraits_hd', 'assets/ui/title']) {
      const left = fs.readdirSync(path.join(PUBLIC, dir)).filter(name => !name.endsWith('.webp'))
      expect(left, dir).toEqual([])
    }
  })

  it('きれいな絵が無い表情・キャラは、今までどおりドット絵（PNG）', () => {
    expect(standingImage('tsukasa', 'angry', 'original')).toEqual({ src: '/assets/standing/tsukasa_angry.png', hd: false })
    expect(portraitHd('new_hero_test')).toEqual({ src: '/assets/portraits/new_hero_test.png', hd: false })
  })
})
