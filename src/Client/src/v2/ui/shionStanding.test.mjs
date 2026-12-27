import { expect, it } from 'vitest'
import { readPng } from '../../../../../tools/art-pipeline/png.mjs'
import { actorBottom } from '../../dialogue/stage'
import { STANDING_FOOT, standingOf } from './standing'

const shion = standingOf('striker_shion')

it('シオンの正本は跳ね毛まで収まり、左右の靴底が同じ接地線にある', () => {
  const { width, height, data } = readPng('../../art/source/standing_hd/striker_shion.png')
  let crown = height
  const soles = [-1, -1]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3]
      if (alpha > 0) crown = Math.min(crown, y)
      if (alpha >= 128) soles[x < shion.foot ? 0 : 1] = y
    }
  }
  expect(crown).toBeGreaterThan(0)
  expect(crown).toBe(shion.crown)
  expect(soles).toEqual([STANDING_FOOT, STANDING_FOOT])
})

it('セラと背をそろえたシオンの頭の高さはセラの±5%以内に収まる', () => {
  const ratio = ({ head: [top, chin] }) => (chin - top) / (STANDING_FOOT - top)
  const relative = ratio(shion) / ratio(standingOf('default'))
  expect(relative).toBeGreaterThanOrEqual(0.95)
  expect(relative).toBeLessThanOrEqual(1.05)
})

it('従来の会話・奥義では、描き直し前の目の高さを保つ', () => {
  // 下端を84px持ち上げた旧版の目は、原画の上から357pxの位置にあった。
  expect(shion.eyes[1] - actorBottom('striker_shion')).toBe(357 - (actorBottom('default') + 84))
})
