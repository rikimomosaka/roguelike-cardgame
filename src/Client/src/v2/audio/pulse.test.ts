import { afterEach, describe, expect, it } from 'vitest'
import { Pulse, hearWith, loudness } from './pulse'

const STEP = 1 / 30
/** 1 秒 30 回、seconds 秒ぶんの大きさを聞かせて、返ってきた強さを並べる。 */
const run = (pulse: Pulse, seconds: number, level: (at: number) => number) =>
  Array.from({ length: Math.round(seconds / STEP) }, (_, i) => pulse.beat(level(i * STEP), STEP))
/** 半秒ごとに太鼓が鳴る曲。 */
const drums = (volume: number) => (at: number) => volume * (at % 0.5 < 0.08 ? 2.4 : 0.8)

describe('曲の脈', () => {
  afterEach(() => hearWith(null))

  it('音が無い間は 0', () => {
    expect(loudness()).toBe(0)
    expect(Math.max(...run(new Pulse(), 3, () => 0))).toBe(0)
  })

  it('拍で強くなり、次の拍までに静まる。0〜1 に収まる', () => {
    const steady = run(new Pulse(), 8, drums(0.1)).slice(-30)
    expect(Math.max(...steady)).toBeGreaterThan(0.5)
    expect(Math.min(...steady)).toBeLessThan(0.25)
    expect(steady.every(value => value >= 0 && value <= 1)).toBe(true)
  })

  it('大きな曲でも小さな曲でも、同じように動く', () => {
    const loud = run(new Pulse(), 8, drums(0.4)).slice(-30)
    const soft = run(new Pulse(), 8, drums(0.02)).slice(-30)
    loud.forEach((value, i) => { expect(value).toBeCloseTo(soft[i], 5) })
  })

  it('曲が止まると、灯りもふだんに戻る', () => {
    const pulse = new Pulse()
    run(pulse, 4, drums(0.1))
    expect(run(pulse, 2, () => 0).at(-1)).toBeLessThan(0.01)
  })

  it('エンジンが置いた耳を聞く', () => {
    hearWith(() => 0.25)
    expect(loudness()).toBe(0.25)
    hearWith(null)
    expect(loudness()).toBe(0)
  })
})
