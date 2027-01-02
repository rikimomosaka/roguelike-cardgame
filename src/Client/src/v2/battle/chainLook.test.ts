// 鎖と錠前の絵が、置き場所からはみ出して字に掛からないか。
import { describe, expect, it } from 'vitest'
import { CHAIN_PLAN, chainPaths, type ChainShape } from './chainLook'

const runs = (shape: ChainShape) => chainPaths(shape).flatMap(({ d }) =>
  [...d.matchAll(/M(-?\d+) (-?\d+)h(\d+)v1H(-?\d+)z/g)].map(([, x, y, width]) => ({ x: Number(x), y: Number(y), width: Number(width) })))

describe('鎖の絵', () => {
  it.each(['skill', 'card'] as const)('%s: 上下は枠の中に収まり、左右は端まで渡る。同じドットを 2 度塗らない', shape => {
    const { width, height } = CHAIN_PLAN[shape]
    const all = runs(shape)
    expect(all.length).toBeGreaterThan(50)
    expect(Math.min(...all.map(run => run.y))).toBeGreaterThanOrEqual(0)
    expect(Math.max(...all.map(run => run.y))).toBeLessThan(height)
    expect(Math.min(...all.map(run => run.x))).toBeLessThanOrEqual(0)
    expect(Math.max(...all.map(run => run.x + run.width))).toBeGreaterThanOrEqual(width)
    const dots = all.flatMap(run => Array.from({ length: run.width }, (_, i) => `${run.x + i},${run.y}`))
    expect(new Set(dots).size).toBe(dots.length)
  })
})
