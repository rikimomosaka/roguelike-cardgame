import { describe, expect, it } from 'vitest'
import { BACK_ICON, BIN, BIN_AT, drawBackIcon } from './cardBackIcons'
import { rgba, type Bitmap } from './pixelArt'

const paintAt = (made: Bitmap, x: number, y: number) => Array.from(made.data.slice((y * made.width + x) * 4, (y * made.width + x) * 4 + 4)).join()
const painted = (made: Bitmap, top: number, bottom: number) => {
  const found: string[] = []
  for (let y = top; y <= bottom; y++) for (let x = 0; x < made.width; x++) if (made.data[(y * made.width + x) * 4 + 3] > 0) found.push(paintAt(made, x, y))
  return found
}

describe('デッキ・山札・捨札の印', () => {
  it('捨札は、ゴミ箱に入ったカード。縁から下はゴミ箱の金物だけで、口より上にカードの裏面の縁が出ている', () => {
    const made = drawBackIcon('discard')
    expect([made.width, made.height]).toEqual([BACK_ICON.width, BACK_ICON.height])
    const bin = new Set(Object.values(BIN).map(paint => rgba(paint).join()))
    const below = painted(made, BIN_AT.lip, BIN_AT.bottom)
    expect(below.length).toBeGreaterThan(400)
    expect(below.filter(paint => !bin.has(paint))).toEqual([])
    const rim = rgba('#9BE2FF').join()
    expect(painted(made, 0, BIN_AT.back - 1).filter(paint => paint === rim).length).toBeGreaterThan(20)
  })

  it('3 つの印は、どれも違う絵', () => {
    const [deck, draw, discard] = (['deck', 'draw', 'discard'] as const).map(pile => drawBackIcon(pile).data.join())
    expect(new Set([deck, draw, discard]).size).toBe(3)
  })
})
