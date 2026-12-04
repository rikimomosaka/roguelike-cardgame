import { describe, expect, it } from 'vitest'
import { computeStageLayout } from './stage'

describe('computeStageLayout', () => {
  it('keeps 1280x720 for a 16:9 window', () => {
    expect(computeStageLayout(1920, 1080)).toEqual({ width: 1280, height: 720, scale: 1.5 })
  })

  it('stretches the stage sideways for a wide window so nothing is cut off and no bars appear', () => {
    const layout = computeStageLayout(1920, 900)
    expect(layout).toEqual({ width: 1536, height: 720, scale: 1.25 })
    expect(layout.width * layout.scale).toBe(1920)
    expect(layout.height * layout.scale).toBe(900)
  })

  it('stretches the stage downward for a squarer window', () => {
    const layout = computeStageLayout(1280, 1000)
    expect(layout.width).toBe(1280)
    expect(layout.height).toBe(1000)
    expect(layout.scale).toBe(1)
  })

  it('stops stretching at extreme ratios and leaves bars for the rest', () => {
    const layout = computeStageLayout(3440, 1000)
    expect(layout.width).toBe(Math.round(720 * 2.2))
    expect(layout.height).toBe(720)
    expect(layout.height * layout.scale).toBeCloseTo(1000)
    expect(layout.width * layout.scale).toBeLessThan(3440)
  })
})
