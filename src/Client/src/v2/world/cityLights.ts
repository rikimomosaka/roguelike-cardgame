// src/Client/src/v2/world/cityLights.ts
// 虚飾の廃都の、動く灯り。背景の絵に描いてある看板・店・窓・電球を、組に分けて、組ごとに別々の間合いで明るくしたり消したりする。
//   どこにあるか … CITY（看板や店は、絵を描く tools/art-pipeline/lib/neon-city.mjs と同じ場所。窓や細い管は、絵の画素から自動で見つける）
//   どう光るか   … levelOf（1 = 描いてあるままの明るさ）
//   絵のどの画素が、どの組か … lightMap（絵 1 枚につき 1 回だけ作る。描くのは worldEngine.ts）
// 光の刺激を避けるための決まり: 消える・点くは、必ずなめらかに。どの灯りも 1 秒に 2 回より多くは瞬かない。隣どうしは間合いをずらし、画面全体の明るさは変えない（cityLights.test.ts）。
import { blur, type Pixels } from './lights'
import { wiresOver, type Wire } from './wires'

/**
 * 光り方。
 *   breathe … ついたまま、ゆっくり息をする          lapse … ときどき、すっと消えて、少し迷ってから、また点く
 *   stutter … 古い看板。ときどき、何度か浅く沈む    shop  … 店の中。明るさが、段を移るように変わる
 *   window  … 窓。人がいるように、点いたり消えたりする   tube … 建物の縁の管。長い間合いで、わずかに息をする
 *   chase   … 明かりが、順に流れる（並んだ組を、少しずつ遅らせる）
 *   vision  … 塔の画面の照り返し（強さは vision.ts が決める）
 */
export type Glow = 'breathe' | 'lapse' | 'stutter' | 'shop' | 'window' | 'tube' | 'chase' | 'vision'
type Box = readonly [left: number, top: number, width: number, height: number]
type One = Exclude<Glow, 'window' | 'tube' | 'chase' | 'vision'>

/** 灯り 1 つ。座標は絵のドット。loose = 四角の中の、光っている画素だけ（立体映像・電球のように、すき間から後ろが見える物）。 */
export type CityLight = { loose?: boolean } & (
  | { as: One; box: Box }
  | { as: One; disc: readonly [x: number, y: number, r: number] }
  /** 並んだ灯りが、順に流れる。step ごとに count 組。back = 逆の向き。 */
  | { as: 'chase'; box: Box; along: 'x' | 'y'; step: number; count: number; back?: boolean }
  /** 額の電球: box の外側、厚さ rim の枠を、ひとまわり。 */
  | { as: 'chase'; box: Box; rim: number; step: number; count: number }
  /** 床の輪が、真ん中から外へ順に光る（tools の hub_plaza の床と同じ式）。 */
  | { as: 'chase'; rings: readonly [x: number, y: number]; count: number }
)

/** 空をゆっくり振れる光の帯（rad、0 = 真上、正 = 右）。 */
export type Beam = { x: number; y: number; turn: number; sway: number; period: number; color: readonly [number, number, number]; power: number }
/** 空を渡る車の列の道筋。 */
export type Lane = readonly [x0: number, y0: number, x1: number, y1: number]

export type City = {
  lights: readonly CityLight[]
  /** 列ごとの、床（水面）の始まる行。ここから下は、上の灯りの照り返し。 */
  foot: (x: number) => number
  beams?: readonly Beam[]
  lanes?: readonly Lane[]
}

/** 縦の看板: 光紋が、上から順に灯る。 */
const runDown = (box: Box, back = false): CityLight => ({ as: 'chase', box, along: 'y', step: 10, count: 6, back })
const shop = (left: number, right: number, top: number, floor: number): CityLight => ({ as: 'shop', box: [left - 2, top, right - left + 5, floor - top] })
const PINK = [1, 0.55, 0.88] as const
const ICE = [0.5, 0.86, 1] as const

/** 地図・通常・強敵・ボスの景色（places.ts の neon_capital・neon_alley・billboard_crossing・control_plaza）。 */
export const CITY = {
  capital: {
    foot: () => 213,
    lights: [
      // 空の立体映像と、塔の冠のまわりの輪。
      { as: 'breathe', box: [190, 60, 50, 66], loose: true }, { as: 'breathe', box: [310, 40, 196, 22], loose: true }, { as: 'breathe', box: [310, 62, 196, 20], loose: true }, { as: 'breathe', box: [384, 28, 50, 32], loose: true },
      { as: 'chase', box: [382, 105, 52, 68], rim: 6, step: 5, count: 6 },
      { as: 'breathe', box: [394, 182, 28, 32] },
      // 左から: 丸い看板・縦看板・壁の看板。
      { as: 'lapse', disc: [18, 91, 15] }, runDown([44, 101, 13, 72]), { as: 'stutter', box: [68, 115, 28, 20] }, { as: 'lapse', box: [107, 117, 11, 62] },
      { as: 'breathe', box: [259, 129, 34, 14] }, { as: 'lapse', box: [303, 129, 11, 58] }, runDown([493, 111, 11, 70], true), { as: 'breathe', box: [517, 109, 28, 24] },
      { as: 'lapse', box: [581, 93, 13, 80] }, { as: 'breathe', disc: [621, 83, 16] },
      // 岸の店。
      shop(-6, 38, 181, 213), shop(110, 156, 185, 213), shop(160, 204, 185, 213), shop(208, 250, 185, 213), shop(304, 336, 185, 213), shop(482, 506, 185, 213), shop(555, 595, 185, 213), shop(600, 646, 181, 213),
    ],
    beams: [
      { x: 300, y: 122, turn: -0.42, sway: 0.2, period: 29, color: ICE, power: 0.3 },
      { x: 530, y: 100, turn: 0.3, sway: 0.18, period: 23, color: PINK, power: 0.3 },
    ],
    lanes: [[46, 84, 326, 107], [492, 73, 594, 62]],
  },
  avenue: {
    // 真ん中の通りは、奥ほど床が上がる（canyon() と同じ式）。
    foot: x => x > 281 && x < 359 ? 170 : x > 195 && x < 445 ? Math.round(163.5 + 22.5 * Math.abs(x - 320) / 124) : 186,
    lights: [
      { as: 'breathe', box: [296, 12, 48, 46], loose: true }, { as: 'chase', box: [305, 100, 30, 40], rim: 4, step: 3, count: 6 }, { as: 'breathe', box: [311, 146, 18, 24] },
      // 奥から手前へ、張り出した看板。
      { as: 'breathe', box: [276, 109, 7, 36] }, { as: 'lapse', box: [263, 103, 9, 40] }, { as: 'stutter', box: [251, 122, 14, 10] }, { as: 'breathe', box: [235, 68, 12, 54] }, { as: 'lapse', box: [211, 75, 13, 59] },
      { as: 'lapse', box: [358, 114, 8, 32] }, { as: 'breathe', box: [371, 87, 9, 44] }, { as: 'breathe', box: [390, 98, 19, 15] }, { as: 'lapse', box: [386, 94, 10, 44] }, { as: 'breathe', box: [419, 55, 14, 72] },
      // 手前の左右の建物。
      { as: 'breathe', disc: [52, 78, 21] }, { as: 'lapse', disc: [588, 60, 23] }, runDown([101, 40, 13, 92]), runDown([526, 34, 13, 96], true),
      { as: 'breathe', box: [122, 118, 46, 13] }, { as: 'stutter', box: [462, 120, 44, 12] }, { as: 'lapse', box: [150, 44, 11, 50] }, { as: 'breathe', box: [480, 40, 32, 22] },
      shop(4, 92, 136, 186), shop(104, 190, 146, 186), shop(451, 540, 146, 186),
    ],
    beams: [
      { x: 319, y: 34, turn: -0.62, sway: 0.24, period: 31, color: PINK, power: 0.26 },
      { x: 319, y: 34, turn: 0.58, sway: 0.24, period: 25, color: ICE, power: 0.26 },
    ],
  },
  crossing: {
    foot: () => 186,
    lights: [
      { as: 'breathe', box: [216, 32, 56, 80], loose: true }, { as: 'breathe', box: [186, 50, 118, 32], loose: true },
      { as: 'chase', box: [514, 22, 104, 136], rim: 12, step: 10, count: 6 },
      // 高架: 車両の窓の光が流れる。線路の下の管は、ゆっくり息をする。
      { as: 'chase', box: [148, 88, 248, 15], along: 'x', step: 21, count: 6, loose: true, back: true }, { as: 'breathe', box: [70, 112, 417, 1] },
      { as: 'lapse', disc: [34, 76, 20] }, runDown([76, 30, 13, 72]), { as: 'stutter', box: [12, 112, 44, 14] }, { as: 'lapse', box: [414, 48, 12, 60] }, { as: 'breathe', box: [432, 44, 30, 20] },
      shop(2, 66, 140, 186), shop(120, 203, 150, 186), shop(222, 305, 150, 186), shop(324, 407, 150, 186), shop(428, 466, 150, 186),
    ],
    beams: [
      { x: 240, y: 84, turn: -0.5, sway: 0.2, period: 27, color: ICE, power: 0.24 },
      { x: 118, y: 80, turn: 0.26, sway: 0.18, period: 33, color: PINK, power: 0.22 },
    ],
    lanes: [[80, 51, 408, 73], [470, 23, 96, 34]],
  },
  plaza: {
    foot: () => 186,
    lights: [
      { as: 'breathe', disc: [320, 74, 36] }, { as: 'breathe', box: [228, 58, 184, 38], loose: true }, { as: 'breathe', box: [214, 98, 212, 34], loose: true },
      { as: 'breathe', box: [317, 118, 7, 68] },
      { as: 'chase', rings: [320, 180], count: 6 },
      // 発電の柱: 銅の輪の縁が、下から上へ順に光る。先の灯りは、ゆっくり息をする。
      ...([[60, 44, 1.25], [166, 82, 0.8], [474, 82, 0.8], [580, 44, 1.25]] as const).map(([x, top, size]): CityLight =>
        ({ as: 'chase', box: [Math.round(x - 28 * size), Math.round(top + 6 * size), Math.round(56 * size), Math.round(46 * size)], along: 'y', step: 9 * size, count: 5, loose: true, back: true })),
      { as: 'breathe', box: [57, 36, 7, 7] }, { as: 'breathe', box: [577, 36, 7, 7] }, { as: 'breathe', box: [163, 74, 7, 7] }, { as: 'breathe', box: [471, 74, 7, 7] },
      { as: 'lapse', box: [100, 94, 11, 52] }, { as: 'stutter', box: [116, 100, 17, 15] }, { as: 'breathe', box: [204, 110, 10, 42] },
      { as: 'breathe', box: [528, 90, 11, 58] }, { as: 'lapse', box: [506, 96, 17, 14] }, { as: 'lapse', box: [426, 106, 10, 46] },
    ],
  },
} as const satisfies Record<string, City>

// ---------------------------------------------------------------- どう光るか

/** 組 1 つ。seed = 間合いを決める数（0〜1）。turn = 順に流れる物の、遅れ（0〜1）。 */
export type Group = { as: Glow; seed: number; turn: number }
/** full = ふだん。gentle = 閃光を止めている時（点いたり消えたりせず、わずかに息をするだけ）。still = 動きを止めている時（描いてあるまま）。 */
export type Mood = 'full' | 'gentle' | 'still'

const TAU = Math.PI * 2
const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const fract = (value: number) => value - Math.floor(value)
/** 数から決まる、でたらめな数（0〜1）。 */
const roll = (seed: number, step: number) => fract(Math.sin(seed * 341.7 + step * 78.233 + 1.7) * 43758.5453)
/** 段が替わる時だけ、fade 秒をかけて次の段へ移る。 */
function steps(time: number, seed: number, period: number, fade: number, pick: (roll: number) => number): number {
  const at = time / period + seed * 17
  const step = Math.floor(at)
  return pick(roll(seed, step - 1)) + (pick(roll(seed, step)) - pick(roll(seed, step - 1))) * smooth(0, fade / period, at - step)
}

/** 組の、今の明るさ（1 = 描いてあるまま）。 */
export function levelOf({ as, seed, turn }: Group, time: number, mood: Mood): number {
  if (mood === 'still' || as === 'vision') return 1
  const breath = Math.sin(time * TAU / (6 + 5 * seed) + seed * 40)
  if (mood === 'gentle') return 1 + 0.08 * breath
  switch (as) {
    case 'breathe': return 1.02 + 0.34 * breath
    case 'tube': return 1.02 + 0.2 * Math.sin(time * TAU / (9 + 6 * seed) + seed * 40)
    case 'chase': return 0.72 + 0.72 * Math.max(0, Math.cos((time / (3.4 + 1.4 * seed) - turn) * TAU)) ** 2
    case 'shop': return steps(time, seed, 5.5 + 4 * seed, 1.1, value => value < 0.16 ? 0.34 : value < 0.45 ? 0.8 : value < 0.75 ? 1.1 : 1.36)
    case 'window': return steps(time, seed, 7 + 9 * seed, 0.5, value => value < 0.24 ? 0.14 : 0.95 + 0.4 * value)
    case 'lapse': {
      const period = 13 + 13 * seed
      const at = fract(time / period + seed * 7) * period
      const dark = 2.2 + 2 * fract(seed * 11)
      // 0.5 秒で消え、点く時は、いちど迷って沈んでから、しっかり点く。
      const on = at < dark ? 1 - smooth(0, 0.5, at) : 0.62 * smooth(0, 0.4, at - dark) - 0.3 * smooth(0.45, 0.8, at - dark) + 0.68 * smooth(0.85, 1.5, at - dark)
      return 0.12 + on * (0.98 + 0.12 * breath)
    }
    case 'stutter': {
      const period = 8 + 6 * seed
      const at = fract(time / period + seed * 5) * period
      const dip = at < 1.8 ? Math.sin(at / 0.6 * Math.PI) ** 2 * (0.75 + 0.25 * roll(seed, Math.floor(at / 0.6))) : 0
      return (1.08 + 0.08 * breath) * (1 - 0.5 * dip)
    }
  }
}

// ---------------------------------------------------------------- 絵のどの画素が、どの組か

/** 組の数の上限（0 番は「動かない所」）。シェーダーの uLevel の大きさ。 */
export const GROUP_SLOTS = 64
const WINDOWS = 14
const TUBES = 5
/** 看板のまわりの、描いてある照り返しも、少しだけ一緒に沈ませる幅。 */
const SPILL = 8

/** 絵の画素ごとの、組の番号（R）と、効き目（G）と、「帳の塔」の画面より手前にある印（B。電線の所だけ 255）。 */
export type LightMap = { map: Uint8Array; groups: Group[] }

/** まわりより明るい画素（窓・管・電球・立体映像）。 */
function brightOf({ width, height, data }: Pixels): Uint8Array {
  const top = new Float32Array(width * height)
  for (let i = 0; i < top.length; i++) top[i] = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) / 255
  const around = blur(top, width, height, 7)
  return Uint8Array.from(top, (value, i) => value > 0.42 && value > around[i] * 1.22 + 0.07 ? 1 : 0)
}

/** screen = 「帳の塔」の画面。1 番の組は、いつもこの画面の照り返し。wires = その手前を渡る電線。 */
export function lightMap(pixels: Pixels, city: City, screen?: Box, wires: readonly Wire[] = []): LightMap {
  const { width, height } = pixels
  const map = new Uint8Array(width * height * 4)
  const groups: Group[] = [{ as: 'vision', seed: 0, turn: 0 }]
  const add = (as: Glow, turn = 0): number => {
    // 黄金比で割りふると、隣どうしの間合いが、いつも離れる。
    groups.push({ as, seed: fract(groups.length * 0.6180339), turn })
    return groups.length
  }
  const put = (x: number, y: number, group: number, weight: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const i = (y * width + x) * 4
    if (weight * 255 < map[i + 1]) return
    map[i] = group
    map[i + 1] = Math.round(weight * 255)
  }
  const bright = brightOf(pixels)
  const isBright = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && bright[y * width + x] === 1

  // ① 名前の無い灯り: つながった明るい画素（間が 1 ドットまで）を 1 つの灯りと見る。小さい物は窓、長い物は建物の縁の管。
  const windows = Array.from({ length: WINDOWS }, () => add('window'))
  const tubes = Array.from({ length: TUBES }, () => add('tube'))
  const seen = new Uint8Array(bright.length)
  for (let start = 0; start < bright.length; start++) {
    const row = Math.floor(start / width)
    if (!bright[start] || seen[start] || row >= city.foot(start % width)) continue
    const cluster = [start]
    seen[start] = 1
    let [left, right, bottom] = [start % width, start % width, row]
    for (let at = 0; at < cluster.length; at++) {
      const [cx, cy] = [cluster[at] % width, Math.floor(cluster[at] / width)]
      left = Math.min(left, cx); right = Math.max(right, cx); bottom = Math.max(bottom, cy)
      for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) {
        if (Math.abs(x - cx) + Math.abs(y - cy) > 2 || !isBright(x, y) || seen[y * width + x] || y >= city.foot(x)) continue
        seen[y * width + x] = 1
        cluster.push(y * width + x)
      }
    }
    const small = right - left < 14 && bottom - row < 14
    const pick = Math.floor(roll(left * 0.37, row) * 997)
    const group = small ? windows[pick % WINDOWS] : tubes[pick % TUBES]
    for (const i of cluster) {
      const [x, y] = [i % width, Math.floor(i / width)]
      put(x, y, group, 1)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!isBright(x + dx, y + dy)) put(x + dx, y + dy, group, 0.45)
    }
  }

  // ② 名前のある灯り。後に書いた物ほど手前。
  for (const light of city.lights) {
    if ('rings' in light) {
      const [cx, cy] = light.rings
      const rings = Array.from({ length: light.count }, (_, i) => add(light.as, i / light.count))
      for (let y = city.foot(cx); y < height; y++) for (let x = 0; x < width; x++) {
        const far = Math.hypot((x - cx) / 3.4, y - cy)
        const near = 1 - Math.abs(far % 34 - 17) / 1.6
        if (near > 0) put(x, y, rings[Math.floor(far / 34) % light.count], near)
      }
      continue
    }
    const count = light.as === 'chase' ? light.count : 1
    const first = groups.length + 1
    for (let i = 0; i < count; i++) add(light.as, i / count)
    // 並んで流れる組は、間合いをそろえる。
    for (let i = 1; i < count; i++) groups[first - 1 + i].seed = groups[first - 1].seed
    const [left, top, wide, tall] = 'disc' in light ? [light.disc[0] - light.disc[2] - 2, light.disc[1] - light.disc[2] - 2, light.disc[2] * 2 + 5, light.disc[2] * 2 + 5] : light.box
    const [right, bottom] = [left + wide - 1, top + tall - 1]
    const rim = 'rim' in light ? light.rim : 0
    const spill = light.loose ? 0 : rim ? rim : SPILL
    const groupAt = (x: number, y: number) => {
      if (light.as !== 'chase') return first
      const part = 'rim' in light ? aroundRim(x, y, light.box) / light.step
        : (light.along === 'x' ? x - left : y - top) / light.step
      const turn = ((Math.floor(part) % count) + count) % count
      return first + ('back' in light && light.back ? count - 1 - turn : turn)
    }
    for (let y = Math.floor(top - spill); y <= bottom + spill; y++) for (let x = Math.floor(left - spill); x <= right + spill; x++) {
      if (y >= city.foot(x)) continue
      const out = 'disc' in light ? Math.hypot(x - light.disc[0], y - light.disc[1]) - light.disc[2] - 2
        : Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))
      if (rim) { if (out > 0 && out < rim * 1.5) put(x, y, groupAt(x, y), 1) }
      else if (light.loose) { if (isBright(x, y)) put(x, y, groupAt(x, y), 1) }
      // 看板の縁の 1 ドットまでは、そのまま。その外は、離れるほど弱く。
      else if (out <= 1.5) put(x, y, groupAt(x, y), 1)
      else if (out < spill) put(x, y, groupAt(x, y), 0.5 * (1 - out / spill))
    }
  }

  // 画面の手前の電線は、画面の組に入れない。つるした電球は、画面の外の電球と同じように、自分の組で光る。
  const front = screen ? wiresOver(wires, screen).map(({ x, y }) => {
    const i = (y * width + x) * 4
    return { i, group: map[i], weight: map[i + 1] }
  }) : []
  if (screen) for (let y = screen[1]; y < screen[1] + screen[3]; y++) for (let x = screen[0]; x < screen[0] + screen[2]; x++) put(x, y, 1, 1)

  // ③ 床の照り返し: 上の灯りを、逆さに写す（絵を描く道具の wetFloor と同じ行）。
  const above = map.slice()
  for (let x = 0; x < width; x++) for (let y = city.foot(x); y < height; y++) {
    const i = (y * width + x) * 4
    if (map[i]) continue
    const from = Math.round(city.foot(x) - 2 - (y - city.foot(x)) * 0.98)
    if (from < 0) break
    for (const dx of [0, 1, -1, 2, -2, 3, -3]) {
      const at = (from * width + Math.min(width - 1, Math.max(0, x + dx))) * 4
      const weight = above[at + 1] * (0.8 - Math.abs(dx) * 0.12)
      if (above[at] && weight > map[i + 1]) { map[i] = above[at]; map[i + 1] = weight }
    }
  }
  // 床の照り返しを写し終えてから戻す（床は、これまでどおり画面の色で光る）。
  for (const { i, group, weight } of front) map.set([group, weight, 255], i)
  if (groups.length >= GROUP_SLOTS) throw new Error(`灯りの組が多すぎます（${groups.length}）`)
  return { map, groups }
}

/** 枠のまわりを、左上から右回りに測った長さ。 */
function aroundRim(x: number, y: number, [left, top, wide, tall]: Box): number {
  const dx = Math.min(wide, Math.max(0, x - left)), dy = Math.min(tall, Math.max(0, y - top))
  if (y < top) return dx
  if (x >= left + wide) return wide + dy
  if (y >= top + tall) return wide + tall + (wide - dx)
  return wide * 2 + tall + (tall - dy)
}
