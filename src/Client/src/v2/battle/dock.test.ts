// 指でつかんでいる間の説明を、左右のどちらに出すか。
import { describe, expect, it } from 'vitest'
import { dockRect, dockSide } from './dock'

const DESK = { width: 1280, height: 720 }
const PHONE = { width: 1558, height: 720, compact: true }

describe('dockSide', () => {
  it.each([DESK, PHONE])('指が離れている間は動かず、近づいたら反対側へ移る。両側の間を行き来して、ちらつかない（%o）', stage => {
    const left = dockRect('left', stage)
    const right = dockRect('right', stage)
    // 左右は重ならず、舞台に収まる。
    expect(left.x).toBeGreaterThanOrEqual(0)
    expect(left.x + left.width).toBeLessThanOrEqual(right.x)
    expect(right.x + right.width).toBeLessThanOrEqual(stage.width)

    const low = { x: stage.width / 2, y: stage.height - 60 }
    expect(dockSide('left', low, stage)).toBe('left')
    expect(dockSide('right', low, stage)).toBe('right')
    const overLeft = { x: left.x + left.width / 2, y: 200 }
    expect(dockSide('left', overLeft, stage)).toBe('right')
    expect(dockSide('right', overLeft, stage)).toBe('right')
    const overRight = { x: right.x + right.width / 2, y: 200 }
    expect(dockSide('right', overRight, stage)).toBe('left')
  })

  it('真ん中で、どちらにも近い時は、動かさない', () => {
    const middle = { x: DESK.width / 2, y: 200 }
    for (const side of ['left', 'right'] as const) {
      const next = dockSide(side, middle, DESK)
      expect(dockSide(next, middle, DESK)).toBe(next)
    }
  })
})
