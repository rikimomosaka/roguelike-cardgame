// コンボの見せ方: 数を重ねるほど、大きく、派手になること。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PixelFx } from '../fx/pixelFx'
import { DIGIT_TONES } from '../ui/pixelDigits'
import { world } from '../world/world'
import { breakCombo, burstCombo, comboLook, comboSpot } from './comboLook'

const at = { x: 640, y: 400 }
const flash = vi.spyOn(world, 'flash').mockImplementation(() => {})

/** 打った演出（名前と、数・大きさ）を集める。 */
function record(run: (fx: PixelFx, shake: (px: number) => void) => void) {
  const calls: { name: string; count: number; reach: number; tone: string }[] = []
  const fx = new Proxy({}, {
    get: (_, name: string) => (_at: unknown, { count = 1, radius = 0, size = 0, tone = '' }: { count?: number; radius?: number; size?: number; tone?: string }) => { calls.push({ name, count, reach: radius || size, tone }) },
  }) as unknown as PixelFx
  const shake = vi.fn<(px: number) => void>()
  run(fx, shake)
  const sum = (name: string) => calls.filter(call => call.name === name).reduce((total, { count }) => total + count, 0)
  return { calls, sum, names: calls.map(call => call.name), shaken: shake.mock.calls.map(([px]) => px) }
}
const burst = (count: number, before = count - 1) =>
  record((fx, shake) => burstCombo({ fx, at, mark: 'flame', star: [5, 2], shake }, count, before))

beforeEach(() => { flash.mockClear() })

describe('コンボの数字', () => {
  it('段が上がるほど、字は大きく、オーラは強くなる。3・5・7・10 で次の段へ', () => {
    const looks = Array.from({ length: 15 }, (_, count) => comboLook(count))
    const growing = (values: readonly number[]) => expect(values).toEqual([...values].sort((a, b) => a - b))
    growing(looks.map(look => look.tier))
    growing(looks.map(look => look.dot))
    growing(looks.map(look => look.word))
    growing(looks.map(look => look.glow))
    expect(looks.findIndex(look => look.tier === 1)).toBe(3)
    expect([5, 7, 10].map(count => looks[count].tier - looks[count - 1].tier)).toEqual([1, 1, 1])
    // いちばん上の段の数字は、始まりの 2 倍より大きい。
    expect(looks[10].dot).toBeGreaterThan(looks[1].dot * 2)
  })

  it('4 つまでは決まった色（どの色の数字も、絵がある）。5 つからは虹色で、オーラが付く', () => {
    const [low, warm, ...rainbow] = [1, 3, 5, 7, 10].map(comboLook)
    for (const { digits } of [low, warm]) expect(Object.keys(DIGIT_TONES)).toContain(digits)
    expect(warm.digits).not.toBe(low.digits)
    expect([low.glow, warm.glow]).toEqual([0, 0])
    expect(rainbow.map(look => look.digits)).toEqual(['rainbow', 'rainbow', 'rainbow'])
    expect(rainbow.every(look => look.glow > 0)).toBe(true)
  })
})

describe('字の大きさと置く所（comboSpot）', () => {
  const PC = { width: 1280, height: 720 }
  const PHONE = { width: 1558, height: 720, compact: true }
  const sizes = (counts: readonly number[], room: { left: number; right: number }, size = PC) => counts.map((count) => {
    const { line, x } = comboSpot(count, room, size)
    const half = line.width * (size === PHONE ? 1.35 : 1) / 2
    return { dot: line.number.dot, word: line.word.dot, x, left: x - half, right: x + half }
  })
  const COUNTS = [1, 2, 3, 4, 5, 6, 7, 9, 10, 14]

  it('空いていれば、段の大きさのまま、舞台の真ん中に出す', () => {
    for (const count of COUNTS) {
      const { look, line, x } = comboSpot(count, { left: 420, right: 860 }, PC)
      expect([line.number.dot, line.word.dot, x], String(count)).toEqual([look.dot, look.word, 640])
      expect(look).toEqual(comboLook(count))
    }
  })

  it('はみ出す時は、まず空いている方へ寄せる。寄せれば入るなら、字は小さくしない', () => {
    const [low, high] = sizes([3, 12], { left: 413, right: 777 })
    expect(low).toMatchObject({ dot: 5, word: 3, x: 640 })
    expect(high).toMatchObject({ dot: 10, word: 5 })
    // 右の端まで寄せる分だけで、寄せ過ぎない。
    expect(Math.round(high.right)).toBe(777)
    expect(high.left).toBeGreaterThanOrEqual(413)
  })

  it('寄せても入らない時は、「COMBO」から小さくして、数字の大きさを残す。空いている幅からは、はみ出さない', () => {
    // 4 人と 3 体が向かい合う、いちばん狭い所まで。
    for (const [left, right, size] of [[562, 716, PC], [567, 776, PHONE], [690, 976, PHONE], [562, 777, PC]] as const) {
      const shown = sizes(COUNTS, { left, right }, size)
      for (const each of shown) {
        expect(each.left).toBeGreaterThanOrEqual(left - 1)
        expect(each.right).toBeLessThanOrEqual(right + 1)
        // 始まりの大きさより小さくせず、「COMBO」が読めない大きさにもしない。
        expect(each.dot).toBeGreaterThanOrEqual(4)
        expect(each.word).toBeGreaterThanOrEqual(2)
      }
      // 桁が同じ間は、数を重ねるほど大きくなる（小さくなることは無い）。
      const digits = shown.slice(0, 8).map(each => each.dot)
      expect(digits).toEqual([...digits].sort((a, b) => a - b))
      expect(digits.at(-1)).toBeGreaterThan(digits[0] * 1.5)
      // 数が増えるたびに左右へ動いて見えないように、狭い所では、いつも同じ所に出す。
      expect(new Set(shown.slice(0, 4).map(each => each.x)).size).toBe(1)
    }
  })

  it('0 の時は、小さな白い 0', () => {
    expect(comboSpot(0, { left: 420, right: 860 }, PC).look).toMatchObject({ dot: 2, digits: 'white', glow: 0 })
  })
})

describe('つながった瞬間の光', () => {
  it('数を重ねるほど、火花が増え、輪が広がる', () => {
    const shows = [1, 2, 4, 6, 8, 11].map(count => burst(count))
    const sparks = shows.map(show => show.sum('sparks'))
    expect(sparks).toEqual([...sparks].sort((a, b) => a - b))
    const rings = shows.map(({ calls }) => Math.max(...calls.filter(call => call.name === 'ring').map(call => call.reach)))
    expect(rings).toEqual([...rings].sort((a, b) => a - b))
  })

  it('段が上がった時だけ、魔法陣で祝って、画面を揺らす', () => {
    expect(burst(4).names).not.toContain('circle')
    expect(burst(4).shaken).toEqual([])
    const ups = [3, 5, 7, 10].map(count => burst(count))
    expect(ups.every(({ names }) => names.includes('circle') && names.includes('bloom'))).toBe(true)
    const shakes = ups.map(({ shaken }) => shaken[0])
    expect(shakes).toEqual([...shakes].sort((a, b) => a - b))
    expect(new Set(shakes).size).toBe(4)
  })

  it('景色が照らされるのは 3 つながってから。主人公の印も舞う', () => {
    burst(2)
    expect(flash).not.toHaveBeenCalled()
    expect(burst(2).names).not.toContain('marks')
    expect(burst(3).names).toContain('marks')
    expect(flash).toHaveBeenCalled()
  })

  it('5 つからは、虹の色の火花が散り、つながるたびに輪の色が変わる', () => {
    const tones = (count: number, name: string) => new Set(burst(count).calls.filter(call => call.name === name).map(call => call.tone))
    expect(tones(4, 'sparks').size).toBe(1)
    expect(tones(6, 'sparks').size).toBeGreaterThanOrEqual(6)
    expect(new Set([5, 6, 7, 8, 9, 10].map(count => burst(count).calls.find(call => call.name === 'hit')?.tone)).size).toBe(6)
  })

  it('途切れたら、続いていた数の分だけ、たくさんの欠片に砕ける', () => {
    const shards = [2, 4, 6, 9, 12].map(before => record(fx => breakCombo({ fx, at }, before)).sum('shards'))
    expect(shards).toEqual([...shards].sort((a, b) => a - b))
    expect(new Set(shards).size).toBe(5)
  })
})
