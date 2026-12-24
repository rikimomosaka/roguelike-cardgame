import { describe, expect, it } from 'vitest'
import { placeNote } from './cardNote'
import { describesStats } from './cardText'
import { formatPlayTime, skillCost } from './labels'

describe('placeNote（添え書きの置き場所）', () => {
  const stage = { width: 1280, height: 720 }
  const note = { width: 260, height: 180 }

  it('右に入れば右、入らなければ左に出す', () => {
    const at = placeNote({ left: 200, top: 300, width: 112, height: 157 }, note, stage)
    expect(at).toMatchObject({ side: 'right', left: 324 })
    expect(placeNote({ left: 1100, top: 300, width: 112, height: 157 }, note, stage)).toMatchObject({ side: 'left', left: 828 })
  })

  it('舞台の上下からはみ出さない', () => {
    expect(placeNote({ left: 200, top: 0, width: 112, height: 40 }, note, stage).top).toBeGreaterThanOrEqual(0)
    const low = placeNote({ left: 200, top: 700, width: 112, height: 157 }, note, stage)
    expect(low.top + note.height).toBeLessThanOrEqual(stage.height)
  })

  it('どちらにも入らない時は、広い方へ寄せて舞台の中に収める', () => {
    const at = placeNote({ left: 200, top: 300, width: 900, height: 157 }, note, stage)
    expect(at.left).toBeGreaterThanOrEqual(0)
    expect(at.left + note.width).toBeLessThanOrEqual(stage.width)
  })
})

describe('describesStats', () => {
  it('能力値を参照する文だけを見分ける', () => {
    expect(describesStats('敵単体に[N:6]アタック。')).toBe(false)
    expect(describesStats('敵単体に[V:A|自身のA]アタック。')).toBe(true)
    expect(describesStats('')).toBe(false)
  })
})

describe('labels', () => {
  it('遊んだ時間と、技のコスト', () => {
    expect([5, 65, 3725].map(formatPlayTime)).toEqual(['0:05', '1:05', '1:02:05'])
    expect(skillCost({ comboGaugeCost: 3 })).toBe('ゲージ 3')
    expect(skillCost({ comboGaugeCost: 7, energyCost: 1 })).toBe('ゲージ 7・エナジー 1')
  })
})
