// 当たりのよさと喜び方、宝箱が開くまでの拍。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MotionLevel } from '../../presentation'
import { world } from '../world/world'
import { CHEST, CHEST_STEP_MS, chestBeats, chestIdle, chestPose, paintChest } from './chestPaint'
import { cardLuck, cheer, LUCK_TONE, RAINBOW, relicLuck, type Luck } from './luck'
import type { PixelFx } from './pixelFx'
import { TONE, type Field } from './plot'

const LUCKS: readonly Luck[] = [0, 1, 2, 3]

describe('よさの段階', () => {
  it('カードは、コモン → レア → エピック → レジェンダリーの順に上がる', () => {
    expect([1, 2, 3, 4].map(cardLuck)).toEqual([0, 1, 2, 3])
    // プロモ・トークン・まだ分からない札は、ふつうの当たり。
    expect([0, 5, undefined].map(cardLuck)).toEqual([0, 0, 0])
  })

  it('レリックは、名前で上がる（大文字・小文字は問わない）', () => {
    expect(['Common', 'Rare', 'Epic', 'legendary', 'Promo', undefined].map(relicLuck)).toEqual([0, 1, 2, 3, 0, 0])
  })
})

describe('決まった時の光', () => {
  const at = { x: 100, y: 100 }
  const flash = vi.spyOn(world, 'flash').mockImplementation(() => {})
  const shake = vi.spyOn(world, 'shake').mockImplementation(() => {})
  beforeEach(() => { flash.mockClear(); shake.mockClear() })

  /** 打った演出を、名前ごとに数える。 */
  const run = (luck: Luck, motion: MotionLevel = 'full', options = {}) => {
    const calls: { name: string; tone: string; count: number }[] = []
    const fx = new Proxy({}, {
      get: (_, name: string) => (_at: unknown, { tone, count = 1 }: { tone: string; count?: number }) => { calls.push({ name, tone, count }) },
    }) as unknown as PixelFx
    cheer(fx, at, luck, { motion, ...options })
    return calls
  }
  const sum = (calls: ReturnType<typeof run>, name: string) => calls.filter(call => call.name === name).reduce((total, { count }) => total + count, 0)

  it('よい物ほど、輪も火花も増え、景色も強く照らす', () => {
    const shows = LUCKS.map(luck => run(luck))
    const growing = (values: number[]) => expect(values).toEqual([...values].sort((a, b) => a - b))
    growing(shows.map(calls => sum(calls, 'ring')))
    growing(shows.map(calls => sum(calls, 'sparks')))
    expect(new Set(shows.map(calls => sum(calls, 'sparks'))).size).toBe(4)
    const powers = flash.mock.calls.map(([, , options]) => options?.power ?? 0)
    growing(powers)
    expect(new Set(powers).size).toBe(4)
  })

  it('虹のかけらが降るのは、レジェンダリーだけ', () => {
    for (const luck of LUCKS) {
      const colors = run(luck).filter(call => call.name === 'shards').map(call => call.tone)
      expect(colors).toEqual(luck === 3 ? [...RAINBOW] : [])
    }
  })

  it('画面が揺れるのは、とてもよい物から', () => {
    LUCKS.forEach(luck => run(luck))
    expect(shake).toHaveBeenCalledTimes(2)
  })

  it('動きが「控えめ」なら輪を 1 つだけ、「なし」なら何も出さない', () => {
    for (const luck of LUCKS) {
      expect(run(luck, 'reduced').map(call => [call.name, call.tone])).toEqual([['ring', LUCK_TONE[luck]]])
      expect(run(luck, 'off')).toEqual([])
    }
    expect(flash).not.toHaveBeenCalled()
  })

  it('窓の中の小さな板では、後ろの景色を照らさない', () => {
    run(3, 'full', { scenery: false })
    expect(flash).not.toHaveBeenCalled()
    expect(shake).not.toHaveBeenCalled()
  })
})

describe('宝箱', () => {
  it('よい物ほど何度も跳ねて、開くまでが長い', () => {
    const beats = LUCKS.map(chestBeats)
    expect(beats.map(beat => beat.steps.length)).toEqual([1, 2, 3, 4])
    const opens = beats.map(beat => beat.open)
    expect(opens).toEqual([...opens].sort((a, b) => a - b))
    // 待たせすぎない（最高の当たりでも 3 秒まで）。
    expect(Math.max(...opens)).toBeLessThan(3000)
    for (const { steps, hold, open, shown } of beats) {
      expect(steps.at(-1)).toBeLessThan(hold)
      expect(hold).toBeLessThan(open)
      expect(open).toBeLessThan(shown)
    }
  })

  it('もれる光は、跳ねるたびに 1 段ずつよい色になる。開くまで、ふたは閉じたまま', () => {
    const tones = [0, 1, 2, 3].map(step => chestPose(step * CHEST_STEP_MS + 10, 3).tone)
    expect(tones).toEqual([...LUCK_TONE])
    const { hold, open } = chestBeats(3)
    for (let ms = 0; ms < open; ms += 40) expect(chestPose(ms, 3).open).toBe(0)
    // 開く直前に、光が 1 度細くなる。
    expect(chestPose(open - 10, 3).leak).toBeLessThan(chestPose(hold - 10, 3).leak)
    expect(chestPose(open + 1000, 3)).toMatchObject({ open: 1, leak: 1, tone: 'gold' })
  })

  it('開ける前から、中の物のよさが分かってしまわない（いつも銀の光）', () => {
    expect(new Set([0, 400, 1300, 2500].map(ms => chestIdle(ms).tone))).toEqual(new Set(['silver']))
  })

  it('どの姿も絵の中におさまり、開くと中の光の色が出る', () => {
    const paint = (pose: ReturnType<typeof chestPose>) => {
      const field: Field = { width: CHEST.width, height: CHEST.height, out: new Uint32Array(CHEST.width * CHEST.height) }
      paintChest(field, pose)
      return field.out
    }
    const has = (out: Uint32Array, tone: keyof typeof TONE) => TONE[tone].slice(0, 2).some(color => out.includes(color))
    const closed = paint(chestIdle(0))
    const opened = paint(chestPose(10_000, 2))
    expect(closed.filter(Boolean).length).toBeGreaterThan(2000)
    expect(opened.filter(Boolean).length).toBeGreaterThan(closed.filter(Boolean).length)
    expect(has(closed, 'violet')).toBe(false)
    expect(has(opened, 'violet')).toBe(true)
    // いちばん左と右の列には、箱の体が掛からない（切れて見えない）。
    for (const pose of [chestIdle(0), chestPose(100, 3), chestPose(10_000, 3)]) {
      const out = paint({ ...pose, leak: 0 })
      const edge = Array.from({ length: CHEST.height }, (_, y) => [out[y * CHEST.width], out[y * CHEST.width + CHEST.width - 1]]).flat()
      expect(edge.every(color => color === 0)).toBe(true)
    }
  })
})
