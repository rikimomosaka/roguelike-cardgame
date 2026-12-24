// 頭と体の位置の表: 名前の打ち間違いがなく、絵の中におさまり、左右を裏返しても合っていること。
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CharacterDemo } from '../../screens/BattleScreen'
import { anchorsOf, HEADS, SPRITE, SPRITE_FOOT } from './heads'

const shape: CharacterDemo['stage'] = { bodyLeft: 80, bodyWidth: 90, headTop: 100, centerY: 0.6 } as CharacterDemo['stage']
const look = (image: string, over: Partial<Pick<CharacterDemo, 'mirrored' | 'stage'>> = {}) =>
  anchorsOf({ image: `/assets/actors/${image}/idle.png`, mirrored: false, stage: shape, ...over })

describe('頭の位置の表', () => {
  it('表の名前は、どれも本当にある絵の置き場所', () => {
    expect(Object.keys(HEADS).filter(key => !existsSync(`public/assets/actors/${key}`))).toEqual([])
  })

  it('頭も体も、128×128 の絵の中にあり、頭は足元より上にある', () => {
    for (const [key, [headX, headTop, bodyX = headX]] of Object.entries(HEADS)) {
      expect(headX, key).toBeGreaterThan(30)
      expect(headX, key).toBeLessThan(98)
      expect(headTop * 2, key).toBeLessThan(SPRITE_FOOT - 20)
      // 体の真ん中は、頭から大きくは離れない。
      expect(Math.abs(bodyX - headX), key).toBeLessThan(20)
    }
  })
})

describe('頭上に置く物の位置', () => {
  it('表にある絵は、見えている所の真ん中ではなく、頭の真ん中へ出す', () => {
    const [headX, headTop] = HEADS['enemies/act2_boss']
    expect(look('enemies/act2_boss')).toMatchObject({ headX: headX * 2, headTop: headTop * 2 })
    // 頭より高い所に武器や翼が無ければ、上端は頭のてっぺん。
    expect(look('enemies/act2_boss').top).toBe(Math.min(100, headTop * 2))
  })

  it('裏返した絵（右を向いた敵を左向きに出す時など）では、位置も裏返る', () => {
    const [headX, , bodyX] = HEADS['enemies/act2_brute']
    const flipped = look('enemies/act2_brute', { mirrored: true })
    expect(flipped.headX).toBe(SPRITE - headX * 2)
    expect(flipped.bodyX).toBe(SPRITE - bodyX! * 2)
    expect(flipped.headTop).toBe(look('enemies/act2_brute').headTop)
  })

  it('表に無い絵は、見えている所の真ん中と上端を使う', () => {
    expect(look('enemies/someone_new')).toMatchObject({ headX: 125, headTop: 100, bodyX: 125, top: 100 })
    // 寸法も無い古い絵は、絵の真ん中。
    expect(look('enemies/someone_new', { stage: undefined })).toMatchObject({ headX: SPRITE / 2, bodyX: SPRITE / 2 })
  })
})
