import { describe, expect, it } from 'vitest'
import { BAND, bandLow } from './bandPlace'

const stage = { width: 1280, height: 720 }
const box = (left: number, top: number, width = 60, height = 60) => ({ left, top, right: left + width, bottom: top + height })

describe('案内の帯を出す側', () => {
  it('ふだんは上。押す所にかぶさる時だけ、下に出す', () => {
    expect(bandLow(null, stage)).toBe(false)
    expect(bandLow(box(600, 560, 120, 150), stage)).toBe(false) // 手札
    expect(bandLow(box(70, 330), stage)).toBe(false) // 出発点
    expect(bandLow(box(600, 150), stage)).toBe(true) // 上の段のマス
    expect(bandLow(box(20, 150), stage)).toBe(false) // 帯の横
  })

  it('どちらでもよければ、今いる側のまま。かぶさる時だけ動く', () => {
    const button = box(870, 518, 200, 42) // 札のすぐ下のボタン
    expect(bandLow(button, stage)).toBe(false)
    expect(bandLow(button, stage, true)).toBe(true)
    expect(bandLow(box(870, 566, 200, 42), stage, true)).toBe(false) // 下の帯にかぶさる
    expect(bandLow(null, stage, true)).toBe(false)
  })

  it('上から下まである物には、重なりの少ない方', () => {
    expect(bandLow({ left: 300, top: 160, right: 900, bottom: 700 }, stage)).toBe(false)
    expect(bandLow({ left: 300, top: 60, right: 900, bottom: 640 }, stage)).toBe(true)
  })

  it('上と下のどちらに出しても、舞台からはみ出さず、上の帯に重ならない', () => {
    expect(BAND.high.top).toBeGreaterThanOrEqual(56)
    expect(BAND.low.bottom).toBeGreaterThan(0)
    expect(BAND.width).toBeLessThan(stage.width - 200)
  })
})
