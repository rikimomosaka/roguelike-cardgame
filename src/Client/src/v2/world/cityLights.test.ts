// 虚飾の廃都の動く灯りと、「帳の塔」の画面。光の刺激を避ける決まり（ゆるやか・ばらばら・全体の明るさは変えない）を、本物の絵で確かめる。
import { describe, expect, it } from 'vitest'
import { readPng } from '../../../../../tools/art-pipeline/png.mjs'
import { CITY, GROUP_SLOTS, levelOf, lightMap, type City, type Group, type Mood } from './cityLights'
import { PLACE_NAMES, placeOf, type Place } from './places'
import { ROUGE_SPOTS } from './rougeSpots'
import { visionAt } from './vision'

const STEP = 1 / 30
const times = (seconds: number, step = STEP) => Array.from({ length: Math.round(seconds / step) }, (_, i) => i * step)

const cities = PLACE_NAMES.filter(id => placeOf(id).city).map(id => {
  const place: Place = placeOf(id)
  const pixels = readPng(`public${place.art}`)
  const { map, groups } = lightMap({ ...pixels, data: new Uint8ClampedArray(pixels.data) }, place.city!, place.screen, place.wires)
  return { id, place, city: place.city as City, ...pixels, map, groups }
})
/** 光の強さ（シェーダーと同じく、2 乗した色で足す）。 */
const lightAt = (data: Uint8Array, i: number) => 0.3 * (data[i * 4] / 255) ** 2 + 0.59 * (data[i * 4 + 1] / 255) ** 2 + 0.11 * (data[i * 4 + 2] / 255) ** 2

/** 明るくなって暗くなる（またはその逆）回数が、いちばん多い 1 秒。小さな変化（1 割未満）は数えない。 */
function mostFlashes(levels: readonly number[]): number {
  const turns: number[] = []
  let [low, high, way] = [levels[0], levels[0], 0]
  levels.forEach((level, i) => {
    low = Math.min(low, level)
    high = Math.max(high, level)
    if (way <= 0 && level - low > 0.1) { turns.push(i); way = 1; high = level }
    else if (way >= 0 && high - level > 0.1) { turns.push(i); way = -1; low = level }
  })
  const second = Math.round(1 / STEP)
  return Math.max(0, ...turns.map(from => turns.filter(at => at >= from && at < from + second).length)) / 2
}

describe('虚飾の廃都の動く灯り', () => {
  it('地図・通常・強敵・ボスの 4 つの景色にだけあり、組は席に収まる', () => {
    expect(cities.map(({ id }) => id).sort()).toEqual(['billboard_crossing', 'control_plaza', 'neon_alley', 'neon_capital'])
    expect(Object.keys(CITY)).toHaveLength(4)
    for (const { id, groups, width, height } of cities) {
      expect([width, height], id).toEqual([640, 360])
      expect(groups.length, id).toBeLessThan(GROUP_SLOTS)
      // 1 種類の光り方だけにしない。
      expect(new Set(groups.map(({ as }) => as)).size, id).toBeGreaterThanOrEqual(5)
    }
  })

  it('書いてある灯りは、どれも、絵の中の光っている所を指している', () => {
    for (const { id, city, width, data } of cities) for (const light of city.lights) {
      if ('rings' in light) continue
      const [left, top, wide, tall] = 'disc' in light ? [light.disc[0] - light.disc[2], light.disc[1] - light.disc[2], light.disc[2] * 2, light.disc[2] * 2] : light.box
      let bright = 0
      for (let y = Math.max(0, top); y < top + tall; y++) for (let x = Math.max(0, left); x < Math.min(width, left + wide); x++) {
        const i = (y * width + x) * 4
        if (Math.max(data[i], data[i + 1], data[i + 2]) > 110) bright++
      }
      // 額の電球は、箱の外側（箱の中は、描く道具では空き枠）。
      if (!('rim' in light)) expect(bright / (wide * tall), `${id} ${JSON.stringify(light)}`).toBeGreaterThan(0.04)
    }
  })

  it('どの組も、絵のどこかを照らす。上の灯りが消えれば、床の照り返しも同じ組で消える', () => {
    for (const { id, groups, map, width, city, place } of cities) {
      const seen = { above: new Set<number>(), below: new Set<number>() }
      for (let i = 0; i < map.length / 4; i++) if (map[i * 4]) (Math.floor(i / width) < city.foot(i % width) ? seen.above : seen.below).add(map[i * 4])
      for (let group = 1; group <= groups.length; group++) {
        if (group === 1 && !place.screen) continue
        expect(seen.above.has(group) || seen.below.has(group), `${id} ${group} ${groups[group - 1].as}`).toBe(true)
      }
      expect([...seen.above].filter(group => seen.below.has(group)).length, id).toBeGreaterThan(groups.length * 0.5)
    }
  })

  it('消える・点くは、なめらか。1 秒に 2 回より多くは瞬かない', () => {
    for (const { id, groups } of cities) groups.forEach((group, i) => {
      const levels = times(120).map(time => levelOf(group, time, 'full'))
      const name = `${id} ${i + 1} ${group.as}`
      expect(Math.min(...levels), name).toBeGreaterThan(0.1)
      expect(Math.max(...levels), name).toBeLessThan(1.5)
      expect(Math.max(...levels.slice(1).map((level, at) => Math.abs(level - levels[at]))), name).toBeLessThan(0.14)
      expect(mostFlashes(levels), name).toBeLessThanOrEqual(2)
    })
  })

  it('点いたり消えたりする看板がどの景色にもあり、消えるのはばらばら（半分より多くが一度に消えている時間は、5% より短い）', () => {
    for (const { id, groups } of cities) {
      const signs = groups.filter(({ as }) => as === 'lapse')
      expect(signs.length, id).toBeGreaterThanOrEqual(2)
      for (const sign of signs) {
        const levels = times(60, 0.1).map(time => levelOf(sign, time, 'full'))
        expect(Math.min(...levels), id).toBeLessThan(0.2)
        expect(Math.max(...levels), id).toBeGreaterThan(0.95)
      }
      const dark = times(300, 0.1).map(time => signs.filter(sign => levelOf(sign, time, 'full') < 0.4).length)
      // 間合いはどれも違うので、たまたま重なる事はある（全体の明るさへの影響は、次のテストで確かめる）。
      expect(dark.filter(count => count > signs.length / 2).length / dark.length, id).toBeLessThan(0.05)
    }
  })

  it('画面全体の明るさは、ほとんど変わらない（全体が明滅しない）', () => {
    for (const { id, groups, map, data } of cities) {
      const own = new Float64Array(groups.length + 1)
      let rest = 0
      for (let i = 0; i < map.length / 4; i++) {
        const light = lightAt(data, i)
        const weight = map[i * 4] ? map[i * 4 + 1] / 255 : 0
        own[map[i * 4]] += light * weight
        rest += light * (1 - weight)
      }
      const whole = times(180, 0.1).map(time => rest + groups.reduce((sum, group, i) => sum + own[i + 1] * levelOf(group, time, 'full'), 0))
      const mean = whole.reduce((sum, value) => sum + value, 0) / whole.length
      // 1 秒の間の変化と、3 分間の幅。
      expect(Math.max(...whole.slice(10).map((value, i) => Math.abs(value - whole[i]))) / mean, id).toBeLessThan(0.1)
      expect((Math.max(...whole) - Math.min(...whole)) / mean, id).toBeLessThan(0.3)
    }
  })

  it('「閃光」を止めると、わずかに息をするだけ。動きを止めると、描いてあるままの明るさで止まる', () => {
    const range = (group: Group, mood: Mood) => {
      const levels = times(60, 0.1).map(time => levelOf(group, time, mood))
      return [Math.min(...levels), Math.max(...levels)]
    }
    for (const group of cities.flatMap(({ groups }) => groups)) {
      const [low, high] = range(group, 'gentle')
      expect(low).toBeGreaterThanOrEqual(0.9)
      expect(high).toBeLessThanOrEqual(1.1)
      expect(range(group, 'still')).toEqual([1, 1])
    }
  })
})

describe('「帳の塔」の画面', () => {
  it('広告の絵の後ろの幕は、光の筋を回す目印の 4 色で塗ってある', () => {
    const veil = [0xc81a86, 0x5e1284, 0x94106e, 0x3e0c66]
    for (const spot of Object.values(ROUGE_SPOTS)) {
      const { art } = spot!
      const { width, height, data } = readPng(`public${art}`)
      const count = Array.from({ length: width * height }, (_, i) => (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]).filter(color => veil.includes(color)).length
      expect(count / (width * height), art).toBeGreaterThan(0.1)
    }
  })

  it('広告が無い・まだ届かない間は、下地の乱れた映像だけ。届くと、電波が合うように映り始める', () => {
    expect(visionAt(5, null, 'full').signal).toBe(0)
    expect(visionAt(5, 0, 'gentle').signal).toBe(0)
    const tuning = times(1.2, 0.1).map(since => visionAt(5, since, 'gentle').signal)
    expect(tuning).toEqual([...tuning].sort((a, b) => a - b))
    expect(visionAt(5, 2, 'gentle').signal).toBe(1)
  })

  it('ときどき電波が切れて下地が見え、また戻る。映っている時間の方が、ずっと長い', () => {
    const signals = times(190).map(time => visionAt(time, 60, 'full').signal)
    expect(Math.min(...signals)).toBeLessThan(0.1)
    expect(signals.filter(signal => signal > 0.95).length / signals.length).toBeGreaterThan(0.88)
    // 切れるのは、1 分に 4 回まで。
    const drops = signals.filter((signal, i) => i > 0 && signal < 0.5 && signals[i - 1] >= 0.5).length
    expect(drops).toBeGreaterThanOrEqual(8)
    expect(drops).toBeLessThanOrEqual(12)
  })

  it('広告の人は、少しだけ動く（首から上が 1 ドット）。明るさの揺れは、1 割まで', () => {
    const poses = times(60).map(time => visionAt(time, 60, 'full'))
    expect([...new Set(poses.flatMap(({ lean, lift }) => [lean, lift]))].sort()).toEqual([0, 1])
    expect(Math.max(...poses.map(({ power }) => Math.abs(power - 1)))).toBeLessThanOrEqual(0.1)
    // 帯がずれている時間は、短い。
    expect(poses.filter(({ tear }) => tear > 0.25).length / poses.length).toBeLessThan(0.15)
  })

  it('「閃光」を止めている間は、電波が切れず、帯もずれない。動きを止めると、映ったまま止まる', () => {
    for (const time of times(60, 0.1)) {
      expect(visionAt(time, 60, 'gentle')).toMatchObject({ signal: 1, tear: 0 })
      expect(visionAt(time, 60, 'still')).toEqual({ signal: 1, tear: 0, lean: 0, lift: 0, power: 1 })
    }
  })
})
