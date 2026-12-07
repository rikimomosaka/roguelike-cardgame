import { describe, expect, it } from 'vitest'
import { OVERLAP_ALPHA, overlapMask } from './pinOverlap'

describe('overlapMask', () => {
  it('重なる物が無ければ、何も掛けない', () => {
    expect(overlapMask({ x: 100, y: 100 }, 1, [])).toBeNull()
    // 顔（半径 22）と、半径 20 の丸: 中心が 42 以上離れていれば重ならない。
    expect(overlapMask({ x: 100, y: 100 }, 1, [{ x: 143, y: 100, r: 20 }])).toBeNull()
  })

  it('重なった丸の所だけ半透明にする（位置は、ピンの箱の左上から）', () => {
    const mask = overlapMask({ x: 100, y: 100 }, 1, [{ x: 110, y: 95, r: 20 }])

    // 顔の中心は箱の (22, 22)。そこから (+10, −5)。
    expect(mask).toBe(`radial-gradient(circle at 32px 17px, rgba(0, 0, 0, ${OVERLAP_ALPHA}) 20px, #000 21px)`)
  })

  it('画面の倍率が掛かっている時は、ピンの中の px に直す', () => {
    const mask = overlapMask({ x: 100, y: 100 }, 2, [{ x: 120, y: 100, r: 30 }])

    expect(mask).toContain('circle at 32px 22px')
    expect(mask).toContain(`${OVERLAP_ALPHA}) 15px`)
  })

  it('いくつも重なっていれば、重ねて掛ける', () => {
    const mask = overlapMask({ x: 100, y: 100 }, 1, [
      { x: 110, y: 100, r: 20 }, { x: 500, y: 500, r: 20 }, { x: 90, y: 100, r: 20 },
    ])

    expect(mask?.match(/radial-gradient/g)).toHaveLength(2)
  })
})
