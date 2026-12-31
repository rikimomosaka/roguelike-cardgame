// 「虚飾の廃都」の景色を、コードで描く部品（2026-12-31〜）。ファイルの読み書きも、ほかの部品の読み込みもしない（ブラウザーの中でも、そのまま動く）。
//   paintCity(名前, 広告) … 景色 1 枚（640×360・不透明・96 色まで）
//     neon_capital       … 地図。水に沈んだ大通りの向こうの、街の全景。右寄りに「帳の塔」が、冠から土台まで全部見える
//     curtain_avenue     … 通常の敵。看板の並ぶ通りの突き当たりに、小さく「帳の塔」
//     curtain_crossing   … 強敵。右端に「帳の塔」の足元と、大きな広告の画面
//     hub_plaza          … ボス。中枢塔の前の広場（広告も「帳の塔」も無い）
//   paintVision(大きさ, 似顔絵) … 「帳の塔」の画面に映す、ルージュの広告（大・中・小）
//
// 「帳の塔」= 街の象徴。開いた緞帳の形の翼・金の電球の額・冠・三段の土台を、どの距離でも同じ形で描く（tower()）。
// 看板の字は、どの言語の字でもない「光紋」だけ（SIGILS と orbit()）。字に見えてよいが、読めてはいけない。ここに字体や文字を持ち込まない。
//
// 描き方: 物の色（base）と光（emi）を分けて塗り、光をぼかして壁・霧・路面を照らし、最後に網目（4×4）で 96 色へ落とす。

export const W = 640, H = 360
/** 戦場の床の始まる行（ほかの戦場と同じ）。 */
export const FLOOR = 186
/** 広告の画面（内のり。左・上・幅・高さ）。src/Client/src/v2/world/rougeSpots.ts と同じ値にする（world.test.ts が確かめる）。 */
export const SCREENS = { neon_capital: [382, 105, 52, 68], curtain_avenue: [305, 100, 30, 40], curtain_crossing: [514, 22, 104, 136] }

const clamp = (value, low = 0, high = 1) => value < low ? low : value > high ? high : value
const mix = (a, b, t) => a + (b - a) * t
const ease = (from, to, value) => { const t = clamp((value - from) / (to - from)); return t * t * (3 - 2 * t) }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(value => (value + 0.5) / 16)
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)]

/** 種を決めた乱数（何度作っても同じ絵になる）。 */
function dice(seed) {
  let state = seed >>> 0
  const roll = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  roll.int = (low, high) => low + Math.floor(roll() * (high - low + 1))
  roll.pick = list => list[Math.floor(roll() * list.length)]
  return roll
}
/** 升目ごとに決まった数（0〜1）。 */
function cell(x, y, seed = 0) {
  let h = Math.imul(x + 374761, 668265263) ^ Math.imul(y + 1274126, 374761393) ^ Math.imul(seed + 77, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** なめらかな雑音（0〜1）。 */
function noise(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  return mix(mix(cell(ix, iy, seed), cell(ix + 1, iy, seed), sx), mix(cell(ix, iy + 1, seed), cell(ix + 1, iy + 1, seed), sx), sy)
}

/** 色（#rrggbb）を、光の量に直す（足し合わせられるように、2 乗で持つ）。 */
const known = new Map()
function lin(color) {
  if (typeof color !== 'string') return color
  let made = known.get(color)
  if (!made) known.set(color, made = [1, 3, 5].map(at => (parseInt(color.slice(at, at + 2), 16) / 255) ** 2))
  return made
}
const blend = (a, b, t) => { const [p, q] = [lin(a), lin(b)]; return [mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t)] }
/** 色の段の、途中の色。 */
function along(ramp, t) {
  const at = clamp(t) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(at))
  return blend(ramp[i], ramp[i + 1], at - i)
}

class Scene {
  base = new Float32Array(W * H * 3)
  emi = new Float32Array(W * H * 3)
  /** まわりを照らす強さ（空のように、光って見えるだけで照らさない物は 0）。 */
  ray = new Float32Array(W * H)
  /** 列ごとの、床の始まる行。 */
  foot = new Int16Array(W).fill(FLOOR)
  /** 描く位置を、まるごと下げる行数（地図: 塔の冠が、画面の上の帯に隠れない高さまで下げる）。 */
  down = 0

  px(x, y, color, glow = 0, ray = glow) {
    x = Math.round(x); y = Math.round(y) + this.down
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const c = lin(color), i = (y * W + x) * 3
    for (let k = 0; k < 3; k++) { this.base[i + k] = c[k]; this.emi[i + k] = c[k] * glow }
    this.ray[y * W + x] = ray
  }
  rect(x0, y0, x1, y1, color, glow = 0, ray = glow) {
    for (let y = Math.max(-this.down, Math.round(y0)); y <= Math.min(H - 1, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x <= Math.min(W - 1, Math.round(x1)); x++) this.px(x, y, color, glow, ray)
  }
  line(x0, y0, x1, y1, color, glow = 0, ray = glow) {
    const steps = Math.max(1, Math.abs(Math.round(x1) - Math.round(x0)), Math.abs(Math.round(y1) - Math.round(y0)))
    for (let i = 0; i <= steps; i++) this.px(mix(x0, x1, i / steps), mix(y0, y1, i / steps), color, glow, ray)
  }
  /** 光だけを足す（立体映像・光の帯）。 */
  add(x, y, color, power, ray = 0) {
    x = Math.round(x); y = Math.round(y) + this.down
    if (x < 0 || y < 0 || x >= W || y >= H || power <= 0) return
    const c = lin(color), i = (y * W + x) * 3
    for (let k = 0; k < 3; k++) this.emi[i + k] += c[k] * power
    this.ray[y * W + x] = Math.max(this.ray[y * W + x], ray)
  }
  /** ここまでに描いた物へ、霧を掛ける。 */
  haze(color, at) {
    const c = lin(color)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const power = at(x, y - this.down)
      if (power <= 0) continue
      const i = (y * W + x) * 3
      for (let k = 0; k < 3; k++) { this.emi[i + k] = mix(this.emi[i + k], c[k], power); this.base[i + k] *= 1 - power }
      this.ray[y * W + x] *= 1 - power
    }
  }
}

/** 四角い平均で 2 度ぼかす。 */
function blur(values, radius) {
  let from = values
  for (let turn = 0; turn < 2; turn++) for (const [length, lines, step, jump] of [[W, H, 3, W * 3], [H, W, W * 3, 3]]) {
    const to = new Float32Array(from.length)
    for (let line = 0; line < lines; line++) for (let k = 0; k < 3; k++) {
      const start = line * jump + k
      let sum = 0
      for (let i = -radius; i <= radius; i++) sum += from[start + clamp(i, 0, length - 1) * step]
      for (let i = 0; i < length; i++) {
        to[start + i * step] = sum / (radius * 2 + 1)
        sum += from[start + Math.min(length - 1, i + radius + 1) * step] - from[start + Math.max(0, i - radius) * step]
      }
    }
    from = to
  }
  return from
}

/** 塗った物を照らして、見える光の量にする。 */
function light(s, { ambient, spill = 1, air = 1 }) {
  const source = new Float32Array(W * H * 3)
  for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) source[i * 3 + k] = s.emi[i * 3 + k] > 0 ? Math.min(1.4, s.emi[i * 3 + k]) * Math.min(1.5, s.ray[i]) : 0
  const [near, mid, far] = [2, 9, 34].map(radius => blur(source, radius))
  const dark = lin(ambient)
  const out = new Float32Array(W * H * 3)
  for (let i = 0; i < out.length; i++) {
    // すぐそばの灯りで、明るくなりすぎないように丸める。
    const lamp = near[i] * 0.9 + mid[i] * 2.6 + far[i] * 4.4
    out[i] = s.base[i] * (dark[i % 3] * 4 + 1.5 * (1 - Math.exp(-lamp * 1.5 * spill))) + s.emi[i] + (near[i] * 0.12 + mid[i] * 0.3 + far[i] * 0.5) * air
  }
  return out
}

/** 路面: 上の景色を、縦に長くにじませて映す。水たまりの中ほど、はっきり映る。返すのは、照らす前の絵へ書き戻した物。 */
function wetFloor(s, seen, { ground, gloss = 1, seed = 5, vanish = [W / 2, 160], pool = 0.5, ripple = 1, dry = 0.26 }) {
  const ramp = ground.map(lin)
  for (let x = 0; x < W; x++) {
    const foot = s.foot[x]
    for (let y = foot; y < H; y++) {
      const d = y - foot, deep = d / (H - foot)
      const gap = Math.max(3, y - vanish[1])
      const [gx, gz] = [(x - vanish[0]) / gap, 100 / gap]
      // 水たまり: 奥ほど平たい、横に長い形。
      const wetness = noise(x * 0.007 + gx * 0.4 + 40, Math.log(gap) * 8.5, seed) * 0.56 + noise(x * 0.021 + gx, Math.log(gap) * 21, seed + 1) * 0.3 + noise(x * 0.06, y * 0.8, seed + 2) * 0.14
      const puddle = ease(pool - 0.05, pool + 0.05, wetness)
      const wave = Math.round((Math.sin(y * 0.83 + x * 0.017 + seed) + Math.sin(y * 2.1 + x * 0.05) * 0.6) * (0.3 + d * 0.012) * ripple)
      const smear = 1.2 + d * (0.2 - puddle * 0.09)
      const sum = [0, 0, 0]
      let weight = 0
      for (let k = -4; k <= 4; k++) {
        const row = Math.round(foot - 2 - d * 0.98 + k * smear * 0.5)
        if (row < 0 || row >= foot) continue
        const share = 1 - Math.abs(k) * 0.16
        const at = (row * W + clamp(x + wave, 0, W - 1)) * 3
        for (let c = 0; c < 3; c++) sum[c] += seen[at + c] * share
        weight += share
      }
      const strength = mix(dry, 0.86, puddle) * (1 - deep * 0.55) * gloss
      const grain = cell(Math.floor(x / 2), y, seed) * 0.22 + cell(Math.floor(gx * 6), Math.floor(gz * 9), seed) * 0.2
      const stone = along(ramp, 0.85 - deep * 0.75 + grain - 0.2)
      const i = (y * W + x) * 3
      for (let c = 0; c < 3; c++) {
        s.base[i + c] = stone[c] * (1 - puddle * 0.7)
        s.emi[i + c] = weight ? sum[c] / weight * strength : 0
      }
      s.ray[y * W + x] = 0
    }
  }
}

/** 見える光の量を、96 色までのドット絵にする。 */
function develop(out, { colors = 96, vignette = 0.3, lift = 1 } = {}) {
  const sharp = new Float32Array(W * H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3
    const off = Math.hypot((x / W - 0.5) * 1.1, y / H - 0.5)
    const shade = lift * (1 - vignette * ease(0.3, 0.75, off))
    const top = Math.max(out[i], out[i + 1], out[i + 2]) * shade
    // 明るすぎる所は、色を残したまま、少しだけ白へ寄せる。
    const over = Math.max(0, top - 0.8), fit = top > 0 ? (top > 0.8 ? 0.8 + 0.2 * (1 - Math.exp(-over * 1.6)) : top) / top : 1
    const white = 0.3 * (1 - Math.exp(-over * 1.2))
    for (let k = 0; k < 3; k++) sharp[i + k] = 255 * Math.sqrt(clamp(mix(out[i + k] * shade * fit, 1, white)))
  }
  const palette = pickColors(sharp, colors)
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    const [r, g, b] = [sharp[i * 3], sharp[i * 3 + 1], sharp[i * 3 + 2]]
    const nudge = (bayer(x, y) - 0.5) * (7 + Math.max(r, g, b) * 0.055)
    const [pr, pg, pb] = nearest(palette, r + nudge, g + nudge, b + nudge)
    data.set([pr, pg, pb, 255], i * 4)
  }
  return { width: W, height: H, data }
}
function nearest(palette, r, g, b) {
  let best = palette[0], least = Infinity
  for (const color of palette) {
    const far = (color[0] - r) ** 2 * 0.9 + (color[1] - g) ** 2 * 1.3 + (color[2] - b) ** 2 * 0.8
    if (far < least) { least = far; best = color }
  }
  return best
}
/** 使う色を選ぶ（いちばん離れた色から順に拾い、平均で落ち着かせる）。 */
function pickColors(values, count) {
  const sample = []
  for (let i = 0; i < W * H; i += 5) sample.push([values[i * 3], values[i * 3 + 1], values[i * 3 + 2]])
  const far = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
  const centers = [[0, 1, 2].map(k => sample.reduce((sum, p) => sum + p[k], 0) / sample.length)]
  const gap = sample.map(p => far(p, centers[0]))
  while (centers.length < count) {
    let most = 0
    for (let i = 1; i < sample.length; i++) if (gap[i] > gap[most]) most = i
    if (gap[most] < 4) break
    const added = sample[most].slice()
    centers.push(added)
    for (let i = 0; i < sample.length; i++) gap[i] = Math.min(gap[i], far(sample[i], added))
  }
  for (let turn = 0; turn < 10; turn++) {
    const sums = centers.map(() => [0, 0, 0, 0])
    for (const p of sample) {
      let at = 0, least = Infinity
      for (let c = 0; c < centers.length; c++) { const d = far(p, centers[c]); if (d < least) { least = d; at = c } }
      for (let k = 0; k < 3; k++) sums[at][k] += p[k]
      sums[at][3]++
    }
    sums.forEach((sum, c) => { if (sum[3]) centers[c] = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]] })
  }
  return centers.map(color => color.map(value => Math.round(clamp(value, 0, 255))))
}

// ------------------------------------------------------------------ 色

/** ネオンの色（沈んだ地・管・芯）。 */
const NEON = {
  magenta: ['#3a0a34', '#ff2fa0', '#ffc0ea'], cyan: ['#06304a', '#22e4ff', '#d6ffff'], violet: ['#1e1258', '#8f5cff', '#e0d0ff'], red: ['#42081a', '#ff3048', '#ffc4b4'],
  lime: ['#143a18', '#8cff3c', '#eaffc8'], gold: ['#4a2606', '#ffae2c', '#fff0b8'], azure: ['#081c56', '#3c80ff', '#cfe2ff'], coral: ['#4a140c', '#ff6a3c', '#ffd8bc'],
}
const TONES = Object.keys(NEON)
const LIT = { warm: ['#ffc46a', '#ff9a4a', '#ffe0a0'], cool: ['#6ad8ff', '#a8f0ff', '#4aa0ff'], pink: ['#ff6ac0', '#ff9ad8', '#c070ff'], mix: ['#ffc46a', '#6ad8ff', '#ff6ac0', '#ffe0a0', '#a07cff'] }

// ------------------------------------------------------------------ 光紋（どの言語の字でもない印）

/**
 * 小さい光紋。粒・花びら・弧・棘だけで組む。まっすぐな縦横の画の組み合わせ（かな・漢字・ハングル・ローマ字・数字に見える形）は使わない。
 * 足す時は、左右・上下に返しても、どの言語の字にも見えない事を確かめる。
 */
const SIGILS = {
  7: [
    ['..###..', '.#...#.', '#..#..#', '#.###.#', '.......', '#.#.#.#', '.#...#.'], // 傘と触手
    ['...#...', '.#...#.', '.......', '#..#..#', '..#.#..', '...#..#', '.#.....'], // こぼれる蜜
    ['....##.', '..##...', '.#...##', '.#.##..', '#.#..#.', '#.#.##.', '#.#..##'], // 重なる弧と粒
    ['..#....', '..##..#', '.####..', '.##.##.', '..####.', '#..##..', '....#..'], // 揺れる火
    ['#......', '##..#..', '.##..#.', '..##..#', '#..##..', '.#..##.', '..#..##'], // 爪の跡
    ['.#...##', '....##.', '##.....', '##..#..', '....##.', '.#.....', '...#..#'], // 散る粒
    ['.#..#..', '##.##.#', '.......', '..#..#.', '.##.##.', '.......', '#..#..#'], // 降る雫
    ['..#.#..', '.......', '.#####.', '#.....#', '#.###.#', '.#####.', '..#.#..'], // まぶた
    ['....###', '..##..#', '.#..##.', '#.##..#', '.#..##.', '.##....', '#...#.#'], // 畳んだ羽
  ],
  5: [
    ['.###.', '#...#', '#.#.#', '.....', '#.#.#'], ['#..#.', '.#..#', '..#..', '#..#.', '.#..#'], ['#.#..', '...#.', '#.#.#', '.#...', '..#.#'],
    ['..###', '.#...', '#..##', '#.#..', '#.#.#'], ['.#.#.', '##.##', '.....', '#..#.', '.#.##'], ['#..#.', '..#..', '#....', '..#.#', '.#...'],
  ],
}
function sigil(s, x, y, size, pick, color, glow = 1.1) {
  const rows = SIGILS[size][pick % SIGILS[size].length]
  rows.forEach((row, dy) => [...row].forEach((dot, dx) => { if (dot === '#') s.px(x + dx, y + dy, color, glow) }))
}
/** 大きい光紋: 切れた輪・まわる粒・外へ出る棘。輪は、必ず 3 か所で切る（1 か所だけだと、ローマ字の C や G に見える）。 */
function orbit(s, cx, cy, r, seed, tone, glow = 1.15) {
  const roll = dice(seed)
  const [, tube, core] = NEON[tone]
  const rings = r > 9 ? [r, r * 0.62] : [r]
  rings.forEach((radius, index) => {
    const start = roll() * 6.28, turn = 6.28 / 3
    for (let part = 0; part < 3; part++) {
      const span = turn * (0.5 + roll() * 0.22), from = start + part * turn
      for (let a = 0; a < span; a += 0.4 / radius) s.px(cx + Math.cos(from + a) * radius, cy + Math.sin(from + a) * radius, index % 2 ? core : tube, glow)
      const at = from + (span + turn) / 2
      if (radius > 6) s.px(cx + Math.cos(at) * radius, cy + Math.sin(at) * radius, core, glow)
    }
  })
  // 真ん中の、離れた三つの粒（線でつなぐと、時計の針に見える）。
  const spin = roll() * 6.28, reach = Math.max(2, r * 0.26)
  for (let part = 0; part < 3; part++) {
    const [px, py] = [Math.round(cx + Math.cos(spin + part * 2.09) * reach), Math.round(cy + Math.sin(spin + part * 2.09) * reach)]
    s.px(px, py, core, glow)
    if (r > 9) { s.px(px + 1, py, tube, glow); s.px(px, py + 1, tube, glow) }
  }
  for (let k = 0; k < 3; k++) {
    const a = roll() * 6.28
    for (let d = r * 0.7; d < r * 1.25; d += 1) if (Math.floor(d) % 3) s.px(cx + Math.cos(a) * d, cy + Math.sin(a) * d, tube, glow * 0.9)
  }
}

// ------------------------------------------------------------------ 看板

/** 看板 1 枚。中身は光紋か、読む物の無い模様（波・帯・うろこ・花）。 */
function board(s, x, y, w, h, tone, { kind = 'sigils', seed = 1, dead = false, power = 1, edge = true } = {}) {
  const roll = dice(seed)
  const [deep, tube, core] = dead ? ['#131026', '#2c2848', '#3c3862'] : NEON[tone]
  const glow = dead ? 0 : power
  s.rect(x - 2, y - 2, x + w + 1, y + h + 1, '#0a0716')
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) s.px(xx, yy, blend(deep, tube, 0.05 + 0.1 * (yy - y) / h), dead ? 0 : 0.5 * power, 0.12)
  if (edge) {
    for (let xx = x - 1; xx <= x + w; xx++) for (const yy of [y - 1, y + h]) s.px(xx, yy, tube, glow)
    for (let yy = y - 1; yy <= y + h; yy++) for (const xx of [x - 1, x + w]) s.px(xx, yy, tube, glow)
  }
  const inside = (xx, yy) => xx >= x && yy >= y && xx < x + w && yy < y + h
  const dot = (xx, yy, color, k = glow) => { if (inside(Math.round(xx), Math.round(yy))) s.px(xx, yy, color, k) }
  if (kind === 'sigils') {
    const size = Math.min(w, h) >= 9 ? 7 : 5
    const step = size + 3
    const down = h >= w
    const count = Math.max(1, Math.floor(((down ? h : w) - 1) / step))
    const start = Math.floor(((down ? h : w) - count * step + 3) / 2)
    let last = -1
    for (let i = 0; i < count; i++) {
      let pick = roll.int(0, SIGILS[size].length - 1)
      if (pick === last) pick = (pick + 1) % SIGILS[size].length
      last = pick
      const across = Math.floor((Math.min(w, h) - size) / 2)
      sigil(s, x + (down ? across : start + i * step), y + (down ? start + i * step : across), size, pick, i % 3 === seed % 3 ? core : tube, glow * 1.1)
    }
  } else if (kind === 'orbit') orbit(s, x + (w - 1) / 2, y + (h - 1) / 2, Math.min(w, h) / 2 - 2.5, seed, tone, glow * 1.15)
  else if (kind === 'wave') {
    for (let band = 0; band < h / 5; band++) for (let xx = 0; xx < w; xx++) {
      const yy = 2 + band * 5 + Math.sin(xx * 0.55 + band * 1.1 + seed) * 1.6
      dot(x + xx, y + yy, band % 3 === 1 ? core : tube, glow * (band % 3 === 2 ? 0.45 : 1))
    }
  } else if (kind === 'bars') {
    for (let xx = 1; xx < w - 1; xx += 3) {
      const tall = Math.round((0.3 + 0.65 * cell(xx, 3, seed)) * (h - 2))
      for (let yy = 0; yy < tall; yy++) if (yy % 3 !== 2) for (const dx of [0, 1]) dot(x + xx + dx, y + h - 2 - yy, yy > tall - 4 ? core : tube, glow * (0.4 + 0.6 * yy / tall))
    }
  } else if (kind === 'scales') {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const row = Math.floor(yy / 4), dx = ((xx + (row % 2) * 4) % 8) - 3.5, dy = yy % 4
      if (Math.abs(Math.hypot(dx, dy - 0.5) - 3.4) < 0.6) dot(x + xx, y + yy, (row + seed) % 4 ? tube : core, glow * 0.9)
    }
  } else if (kind === 'bloom') {
    const [cx, cy, r] = [x + (w - 1) / 2, y + (h - 1) / 2, Math.min(w, h) / 2 - 1]
    for (let a = 0; a < 6.28; a += 0.03) {
      // 花びらは 7 枚（5 枚だと、実在の紋や商標に似る）。
      const petal = r * (0.62 + 0.36 * Math.abs(Math.cos(a * 3.5 + seed)))
      dot(cx + Math.cos(a) * petal, cy + Math.sin(a) * petal, tube)
      dot(cx + Math.cos(a) * petal * 0.45, cy + Math.sin(a) * petal * 0.45, core)
    }
  }
}
/** 壁から張り出した縦の看板（腕木つき）。 */
function hang(s, x, y, w, h, tone, side, options) {
  for (const yy of [y + 3, y + h - 4]) s.line(side < 0 ? x - 6 : x + w + 5, yy, side < 0 ? x - 2 : x + w + 1, yy, '#2c2844')
  board(s, x, y, w, h, tone, options)
}

// ------------------------------------------------------------------ 空・ビル

function sky(s, ramp, { bottom = FLOOR, cloud, seed = 1, stars = 0 } = {}) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = y / bottom
    const puff = noise(x * 0.011 + 3, y * 0.045, seed) * 0.6 + noise(x * 0.03, y * 0.11, seed + 1) * 0.4
    const c = along(ramp, t)
    const lit = lin(cloud), k = ease(0.46, 0.78, puff) * (0.12 + 0.55 * t)
    s.px(x, y, '#000000')
    const i = (y * W + x) * 3
    for (let n = 0; n < 3; n++) s.emi[i + n] = c[n] + lit[n] * k * 0.5
  }
  const roll = dice(seed)
  for (let i = 0; i < stars; i++) { const [x, y] = [roll.int(0, W - 1), roll.int(0, 60)]; s.add(x, y, '#b8b4f0', 0.35) }
}

/** ビル 1 棟（正面）。crown = 頭の形、style = 窓の並び。 */
function block(s, roll, { x0, x1, top, base, wall, edge, lit = LIT.mix, density = 0.3, style = 'grid', crown = 'flat', size = [2, 2], pitch = [4, 5], power = 0.8, neon = null, ray = 0.3 }) {
  const width = x1 - x0
  const roof = x => {
    const t = (x - x0) / Math.max(1, width)
    if (crown === 'slant') return top + Math.round(t * width * 0.45)
    if (crown === 'back') return top + Math.round((1 - t) * width * 0.45)
    if (crown === 'step') return top + (t < 0.2 || t > 0.8 ? 12 : t < 0.35 || t > 0.65 ? 6 : 0)
    if (crown === 'dome') return top + Math.round((1 - Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2))) * width * 0.4)
    if (crown === 'notch') return top + (t > 0.38 && t < 0.62 ? 9 : 0)
    return top
  }
  for (let x = x0; x <= x1; x++) for (let y = Math.max(0, roof(x)); y <= base; y++) {
    const t = (y - top) / Math.max(1, base - top)
    const side = x === x0 ? edge : x >= x1 - 1 ? blend(wall, '#000000', 0.5) : wall
    s.px(x, y, y === roof(x) ? edge : blend(side, edge, 0.18 * t + (x - x0 < width * 0.3 ? 0.12 : 0)))
  }
  const [pw, ph] = size, [cw, ch] = pitch
  const rows = Math.floor((base - top) / ch)
  const tint = roll.pick(lit)
  for (let row = 1; row < rows; row++) {
    const y = top + row * ch
    const busy = roll() < 0.16 ? 2.4 : roll() < 0.3 ? 0.25 : 1
    if (style === 'bands') {
      if (roll() > density * 1.6) continue
      const from = x0 + 2 + roll.int(0, Math.floor(width * 0.4)), to = Math.min(x1 - 2, from + roll.int(4, width))
      for (let x = from; x <= to; x++) if (y > roof(x) + 2 && y < base - 1) s.px(x, y, (x + row) % 9 === 0 ? wall : tint, power * 0.7, ray)
      continue
    }
    for (let x = x0 + 3, column = 0; x + pw <= x1 - 1; x += cw, column++) {
      if (y < roof(x) + 3 || y < roof(x + pw) + 3 || y + ph >= base) continue
      const on = style === 'columns' ? cell(column, 1, Math.round(x0 * 7 + top)) < density * 1.3 && roll() < 0.86 : roll() < density * busy
      if (!on) { if (pw > 2) s.rect(x, y, x + pw - 1, y + ph - 1, blend(wall, '#05040c', 0.55)); continue }
      const color = roll() < 0.72 ? tint : roll.pick(lit)
      const bright = power * (0.55 + roll() * 0.6)
      for (let yy = y; yy < y + ph; yy++) for (let xx = x; xx < x + pw; xx++) s.px(xx, yy, color, bright * (yy === y ? 1.1 : 0.8), ray)
    }
  }
  if (neon) {
    const tube = NEON[neon.tone][1]
    if (neon.sides) for (let y = roof(x0) + 1; y < base; y++) { if (neon.sides !== 'right') s.px(x0, y, tube, neon.power ?? 0.9); if (neon.sides !== 'left') s.px(x1, y, tube, neon.power ?? 0.9) }
    if (neon.top) for (let x = x0; x <= x1; x++) for (let y = roof(x); y <= Math.max(roof(x), Math.min(roof(x + 1), roof(x) + 9)); y++) s.px(x, y, tube, neon.power ?? 0.9)
    for (const at of neon.floors ?? []) for (let x = x0; x <= x1; x++) s.px(x, top + at, tube, neon.power ?? 0.9)
  }
  return roof
}
/** 屋上のアンテナと、赤い灯り。 */
function mast(s, x, top, tall, color, lamp = '#ff3048') {
  s.line(x, top - tall, x, top, color)
  s.line(x - 2, top - Math.round(tall * 0.45), x + 2, top - Math.round(tall * 0.45), color)
  s.px(x, top - tall, lamp, 1.2)
}

/** ビルの列。奥ほど、霞んだ色と細かい窓にする。 */
function skyline(s, { from, to, base, low, high, width, wall, edge, lit, seed, density = 0.3, power = 0.7, neonRate = 0.2, boardRate = 0.15, mastRate = 0.3, skip }) {
  const roll = dice(seed)
  for (let x = from; x < to;) {
    const w = roll.int(...width)
    if (skip && x + w > skip[0] && x < skip[1]) { x = skip[1]; continue }
    const tall = roll() ** 1.6
    const top = Math.round(mix(low, high, tall))
    const crown = roll.pick(['flat', 'flat', 'step', 'slant', 'back', 'dome', 'notch', 'step'])
    const tone = roll.pick(TONES)
    const neon = roll() < neonRate ? { tone, sides: roll.pick([null, 'left', 'right', true]), top: roll() < 0.65, power: power * 1.1, floors: roll() < 0.4 ? [roll.int(8, 16), roll.int(18, 30)] : [] } : null
    const roof = block(s, roll, { x0: x, x1: x + w, top, base, wall: blend(wall, edge, roll() * 0.25), edge, lit: LIT[roll.pick(lit)], density: density * (0.6 + roll() * 0.8), style: roll.pick(['grid', 'grid', 'columns', 'bands']), crown, power, neon })
    if (roll() < mastRate) mast(s, x + (w >> 1), roof(x + (w >> 1)), roll.int(5, 16), edge)
    if (w > 15 && roll() < boardRate) {
      const wide = roll() < 0.4
      const [bw, bh] = wide ? [Math.min(w - 5, roll.int(9, 15)), roll.int(6, 9)] : [6, roll.int(16, 28)]
      board(s, x + roll.int(3, Math.max(3, w - bw - 3)), roof(x + (w >> 1)) + roll.int(9, 16), bw, bh, tone, { kind: wide ? roll.pick(['wave', 'bars', 'scales']) : 'sigils', seed: roll.int(1, 999), power: power * 1.1 })
    }
    x += w + (roll() < 0.25 ? roll.int(1, 4) : 0)
  }
}

/** 近いビルの正面: 窓・張り出し・配管・室外機・濡れた筋。 */
function facade(s, { x0, x1, top, base = FLOOR, wall, seed, lit = LIT.mix, density = 0.3, size = [6, 8], pitch = [11, 14], power = 0.75, street = 40, tube, side = 1 }) {
  const roll = dice(seed)
  const [dark, body, pale] = wall
  const head = Math.max(-s.down, top)
  for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) for (let y = head; y <= base; y++) {
    const across = side > 0 ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0)
    // 雨の筋: 縦に長い、濡れた艶。
    const streak = noise(x * 0.5, y * 0.03, seed) * 0.5 + noise(x * 1.1, y * 0.012, seed + 2) * 0.5
    s.px(x, y, blend(blend(dark, body, 0.35 + across * 0.65), pale, ease(0.55, 0.85, streak) * 0.55))
  }
  if (top > 0) { s.rect(x0 - 2, top - 3, x1 + 2, top - 1, pale); s.rect(x0 - 2, top, x1 + 2, top, dark) }
  const [pw, ph] = size, [cw, ch] = pitch
  for (let y = Math.max(-ph - s.down, top + 6), row = 0; y + ph < base - street; y += ch, row++) {
    s.rect(x0, y + ph + 3, x1, y + ph + 3, dark)
    s.rect(x0, y + ph + 4, x1, y + ph + 4, blend(body, pale, 0.5))
    for (let x = x0 + 5; x + pw < x1 - 3; x += cw) {
      s.rect(x - 1, y - 1, x + pw, y + ph, dark)
      const on = roll() < density
      const color = roll.pick(lit), bright = power * (0.5 + roll() * 0.6), blind = roll()
      for (let yy = 0; yy < ph; yy++) for (let xx = 0; xx < pw; xx++) {
        const bar = xx === (pw >> 1) && pw > 4
        if (on) s.px(x + xx, y + yy, bar ? dark : color, bar ? 0 : bright * (blind < 0.4 && yy % 2 ? 0.45 : yy < 2 ? 1.15 : 0.8), 0.35)
        else s.px(x + xx, y + yy, bar ? body : blend('#0a0a1c', '#38407c', clamp((xx - yy + ph) / (pw + ph) - 0.35) * 0.9))
      }
      const extra = roll()
      if (extra < 0.16) { s.rect(x - 2, y + ph + 1, x + pw + 1, y + ph + 5, blend(body, pale, 0.7)); s.rect(x, y + ph + 2, x + pw - 1, y + ph + 4, dark); s.px(x + pw, y + ph + 3, '#8cff3c', 0.9) }
      else if (extra < 0.3) { for (let xx = x - 2; xx <= x + pw + 1; xx++) s.px(xx, y + ph - 3, pale); for (let xx = x - 2; xx <= x + pw + 1; xx += 2) s.line(xx, y + ph - 3, xx, y + ph + 1, blend(body, pale, 0.6)) }
    }
  }
  // 配管と、角のネオンの管。
  const pipe = x0 + Math.round((x1 - x0) * (0.3 + roll() * 0.4))
  for (let y = head; y < base - street; y++) { s.px(pipe, y, pale); s.px(pipe + 1, y, dark); if (y % 17 === 0) s.rect(pipe - 1, y, pipe + 2, y + 1, pale) }
  if (tube) { const at = side > 0 ? x1 : x0; for (let y = head; y < base - street; y++) if ((y + 38) % 38 > 1) s.px(at, y, NEON[tube][1], 1.05) }
}

/** 1 階の店。open = 灯りのついた店、vend = 光る箱（自動販売機）の列、shut = 下りたシャッター。 */
function shop(s, x0, x1, top, tone, kind, seed, base = FLOOR) {
  const roll = dice(seed)
  const [deep, tube, core] = NEON[tone]
  s.rect(x0, top, x1, base, '#0b0918')
  const head = top + 9
  if (kind === 'open') {
    for (let y = head + 2; y <= base; y++) for (let x = x0 + 3; x <= x1 - 3; x++) {
      const t = (y - head) / (base - head)
      s.px(x, y, blend(tube, deep, 0.25 + t * 0.6), 0.62 * (1 - t * 0.55), 0.3)
    }
    for (let y = head + 9; y < base - 5; y += 9) { s.rect(x0 + 7, y, x1 - 7, y, deep); for (let x = x0 + 8; x < x1 - 8; x += roll.int(3, 6)) { const tall = roll.int(2, 5); s.rect(x, y - tall, x + 1, y - 1, roll() < 0.35 ? core : roll.pick(['#2a1030', '#10122c']), roll() < 0.35 ? 0.7 : 0) } }
    for (let x = x0 + 3; x <= x1 - 3; x += Math.max(10, Math.round((x1 - x0 - 6) / 3))) s.rect(x, head, x, base, '#0b0918')
  } else if (kind === 'vend') {
    s.rect(x0 + 2, head, x1 - 2, base, '#141126')
    for (let x = x0 + 4, i = 0; x + 12 <= x1 - 3; x += 15, i++) {
      const [, glass, spark] = NEON[['cyan', 'magenta', 'gold', 'lime'][(i + seed) % 4]]
      s.rect(x, base - 27, x + 12, base - 1, blend(glass, '#100a20', 0.75), 0.25, 0.1)
      s.rect(x + 1, base - 25, x + 11, base - 11, blend(glass, '#ffffff', 0.12), 0.8, 0.7)
      for (let yy = base - 24; yy < base - 11; yy += 5) for (let xx = x + 2; xx < x + 11; xx += 2) s.rect(xx, yy, xx, yy + 2, roll() < 0.4 ? spark : blend(glass, '#0a0618', 0.6), roll() < 0.4 ? 1 : 0.2)
      s.rect(x + 2, base - 8, x + 8, base - 6, '#0a0716'); s.px(x + 10, base - 7, spark, 1)
    }
  } else {
    for (let y = head + 2; y <= base; y++) for (let x = x0 + 3; x <= x1 - 3; x++) s.px(x, y, y % 4 === 0 ? '#100d20' : (x - x0) % 29 === 0 ? '#181430' : '#2c2850')
    for (let k = 0; k < 2; k++) orbit(s, x0 + (x1 - x0) * (0.3 + k * 0.4), (head + base) / 2 + 3, 7, seed + k * 13, roll.pick(TONES), 0.34)
  }
  // ひさしと、その縁のネオン。
  for (let x = x0 - 2; x <= x1 + 2; x++) {
    const drop = 6 + (Math.floor((x - x0) / 5) % 2)
    for (let y = top; y <= top + drop; y++) s.px(x, y, Math.floor((x - x0) / 5) % 2 ? blend(tube, deep, 0.35) : deep, kind === 'shut' ? 0.12 : 0.34, 0.1)
    s.px(x, top, tube, kind === 'shut' ? 0.5 : 1.05)
    if (kind !== 'shut') s.px(x, top + drop + 1, core, (x & 1) ? 0.9 : 0.3)
  }
}

/** 電線。広告の画面（SCREENS）に掛かる物は、places.ts の wires にも同じ値を書く（書かないと、画面の所だけ映像に隠れて途切れる。式を変えたら wires.ts も直す）。 */
function wire(s, x0, y0, x1, y1, sag, { color = '#0a0716', bulbs } = {}) {
  let before = null
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, at = [mix(x0, x1, t), mix(y0, y1, t) + Math.sin(Math.PI * t) * sag]
    if (before) s.line(...before, ...at, color)
    if (bulbs && i % 4 === 2) { const tube = NEON[bulbs[(i >> 2) % bulbs.length]]; s.px(at[0], at[1] + 1, tube[1], 1.1); s.px(at[0], at[1] + 2, tube[2], 0.8) }
    before = at
  }
}

/** 空へ伸びる光の帯。 */
function beam(s, x, y, angle, length, spread, color, power) {
  const [dx, dy] = [Math.sin(angle), -Math.cos(angle)]
  for (let yy = Math.max(-s.down, Math.floor(y - length)); yy < y; yy++) for (let xx = 0; xx < W; xx++) {
    const [px, py] = [xx - x, yy - y]
    const ahead = px * dx + py * dy
    if (ahead < 0 || ahead > length) continue
    const off = Math.abs(px * dy - py * dx), half = 1 + ahead * spread
    if (off < half) s.add(xx, yy, color, power * (1 - off / half) * (1 - ahead / length))
  }
}

/** 空を渡る車の灯りの列。 */
function traffic(s, x0, y0, x1, y1, seed, tones = ['red', 'cyan'], until = () => true) {
  const roll = dice(seed)
  for (let i = 0; i < 26; i++) {
    const t = roll(), x = mix(x0, x1, t), y = mix(y0, y1, t) + Math.sin(t * 6) * 2 + roll.int(-1, 1)
    if (!until(Math.round(x), Math.round(y))) continue
    const color = NEON[roll.pick(tones)][1]
    s.add(x, y, color, 0.9, 0.4); s.add(x + 1, y, color, 0.6, 0.2); s.add(x + 2, y, color, 0.25)
  }
}

/** 立体映像の海月（字ではない、街の飾り）。 */
function jelly(s, cx, cy, r, tone, seed, power = 0.75) {
  const [, tube, core] = NEON[tone]
  for (let a = Math.PI; a <= Math.PI * 2; a += 0.35 / r) s.add(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.82, core, power, 0.8)
  for (let k = 1; k < 4; k++) for (let a = Math.PI; a <= Math.PI * 2; a += 0.5 / r) s.add(cx + Math.cos(a) * r * k / 4, cy + Math.sin(a) * r * 0.8, tube, power * 0.34)
  for (let y = -r; y <= 0; y += 1) for (let x = -r; x <= r; x++) if (Math.hypot(x, y / 0.82) < r && y % 3 === 0) s.add(cx + x, cy + y, tube, power * 0.16)
  for (let x = -r; x <= r; x++) s.add(cx + x, cy + Math.sin(x * 0.9 + seed) * 1.4, core, power * 0.7, 0.6)
  for (let k = -3; k <= 3; k++) for (let d = 0; d < r * (2.1 - Math.abs(k) * 0.22); d++) s.add(cx + k * r * 0.27 + Math.sin(d * 0.16 + k + seed) * (1 + d * 0.07), cy + 2 + d, tube, power * (1 - d / (r * 2.2)) * (d % 4 === 3 ? 0.2 : 0.85), 0.25)
}
/** 立体映像の輪（傾いた三重の輪）。 */
function halo(s, cx, cy, r, tone, power = 0.7, flat = 0.3) {
  const [, tube, core] = NEON[tone]
  for (const [k, share] of [[1, 1], [0.8, 0.5], [1.18, 0.35]]) for (let a = 0; a < 6.28; a += 0.4 / (r * k)) if (Math.floor(a * 9 + k * 5) % 7) s.add(cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k * flat, k === 1 ? core : tube, power * share, share * 0.6)
}

/** 丸い看板: 二重の管の中に、大きい光紋を 1 つ。 */
function disc(s, cx, cy, r, tone, seed, power = 1) {
  const [deep, tube, core] = NEON[tone]
  for (let y = -r - 3; y <= r + 3; y++) for (let x = -r - 3; x <= r + 3; x++) {
    const far = Math.hypot(x, y)
    if (far > r + 2.6) continue
    if (far > r + 1.4) s.px(cx + x, cy + y, '#0a0716')
    else if (far > r + 0.4) s.px(cx + x, cy + y, tube, power)
    else s.px(cx + x, cy + y, blend(deep, tube, 0.04 + 0.1 * (y + r) / (2 * r)), 0.5 * power, 0.12)
  }
  for (let a = 0; a < 6.28; a += 0.5 / r) if (Math.floor(a * 6) % 5) s.px(cx + Math.cos(a) * (r - 2.5), cy + Math.sin(a) * (r - 2.5), core, power * 0.7)
  orbit(s, cx, cy, r * 0.55, seed, tone, power * 1.15)
}

/**
 * 奥へ続く通りの、片側の壁（遠近のついた壁面）。side = -1 左・1 右。z = 1 が手前の端で、遠いほど大きい。
 * 壁は、向こうの端まで建物ごとに高さと色を変え、1 階には店の灯りを並べる。張り出した看板は、こちらを向く。
 */
function canyon(s, side, { vx = 320, horizon, rise, reach, far, seed, buildings, boards }) {
  const roll = dice(seed)
  const depth = 170
  const edge = Math.round(vx + side * reach), end = Math.round(vx + side * reach / far)
  for (let x = Math.min(edge, end); x <= Math.max(edge, end); x++) {
    const z = reach / Math.max(1, Math.abs(x - vx))
    if (z > far + 0.05) continue
    const along2 = (z - 1) * depth, thick = depth * z * z / reach
    const b = buildings.find(one => z < one.until) ?? buildings.at(-1)
    const ground = horizon + rise / z, roof = ground - b.height / z
    s.foot[x] = Math.round(ground)
    for (let y = Math.max(0, Math.round(roof)); y < s.foot[x]; y++) {
      const v = (ground - y) * z
      const dim = 1 / (0.75 + z * 0.25)
      if (v < 25) { // 店の並び: ひさしの光る縁と、灯り。
        const lot = Math.floor(along2 / 46), tone = TONES[Math.floor(cell(lot, 3, seed) * TONES.length)]
        const [deep, tube, core] = NEON[tone]
        const closed = cell(lot, 7, seed) < 0.3
        if (v > 21) s.px(x, y, tube, (closed ? 0.3 : 1) * (0.5 + 0.5 * dim), 0.8)
        else if (v > 17) s.px(x, y, deep, 0.3)
        else s.px(x, y, closed ? (y % 3 ? '#231f42' : '#0f0c1e') : blend(tube, deep, 0.2 + 0.7 * (1 - v / 17)), closed ? 0 : 0.6, 0.5)
        if (!closed && v < 13 && v > 8 && cell(Math.floor(along2 / 5), lot, seed) < 0.4) s.px(x, y, core, 0.7)
        continue
      }
      const [dark, body, pale] = b.wall
      const streak = noise(along2 * 0.11, y * 0.03, seed)
      s.px(x, y, blend(blend(dark, body, 0.4 + 0.5 * dim), pale, ease(0.5, 0.85, streak) * 0.4))
      const floor = Math.floor((v - 25) / 14), up = (v - 25) % 14
      if (up < 1.2 * z) { s.px(x, y, blend(body, pale, 0.4)); continue }
      if (thick > 9) { // 遠くて、窓 1 つずつには描けない所: 階の灯りの帯。
        if (up > 4 && up < 10 && cell(x, floor, seed) < b.density * 1.3) s.px(x, y, LIT.mix[Math.floor(cell(x, floor, seed + 5) * 5)], 0.6 * dim, 0.3)
        continue
      }
      const column = Math.floor(along2 / 15), into = along2 - column * 15
      if (up > 3 && up < 11 && into > 3.5 && into < 12) {
        const on = cell(column, floor, seed) < b.density
        s.px(x, y, on ? LIT.mix[Math.floor(cell(column, floor, seed + 5) * 5)] : '#0c0a1e', on ? (0.45 + 0.5 * cell(column, floor, seed + 9)) * dim : 0, 0.35)
      }
    }
    // 建物の屋根の縁。
    s.px(x, roof, b.neon ? NEON[b.neon][1] : b.wall[2], b.neon ? 0.95 : 0)
  }
  // 奥から順に、張り出した看板。
  for (const { z, v, w, h, tone, kind, seed: pick, dead } of [...boards].sort((p, q) => q.z - p.z)) {
    const wide = Math.max(4, Math.round(w / z)), tall = Math.max(6, Math.round(h / z))
    const wall = vx + side * reach / z
    const x = Math.round(side < 0 ? wall + 2 : wall - 2 - wide), y = Math.round(horizon + (rise - v) / z)
    for (const yy of [y + 2, y + tall - 3]) s.line(side < 0 ? wall - 1 : x + wide, yy, side < 0 ? x : wall + 1, yy, '#2c2844')
    board(s, x, y, wide, tall, tone, { kind: kind ?? 'sigils', seed: pick ?? roll.int(1, 999), dead, power: 0.75 + 0.35 / z })
  }
}

// ------------------------------------------------------------------ 帳の塔（街の象徴）

const VELVET = ['#12061f', '#2c0f48', '#5a1a7c', '#a02cae', '#f060d0']
const GILT = ['#2e1408', '#7a3c12', '#d8862a', '#ffc85a', '#fff2c4']

/**
 * 帳の塔。box = 広告の画面、base = 土台が地面に着く行、top = 尖塔の先。1 u = 画面の幅の 26 分の 1。
 * 下から: 階段と入口のある三段の土台 → 金の電球の額に入った画面と、左右へ開いた緞帳の翼 → 垂れ飾り → 細くなる胴 → 冠と尖塔。
 */
function tower(s, { box: [bx, by, bw, bh], base, top, shown }) {
  const u = bw / 26, cx = bx + bw / 2 - 0.5
  const [frame, wing] = [3 * u, 6 * u]
  const half = bw / 2 + frame + wing
  const podium = by + bh + frame
  const pelmet = by - frame - 5 * u
  const put = (dx, y, color, glow, ray) => { s.px(cx + dx, y, color, glow, ray); if (dx) s.px(cx - dx, y, color, glow, ray) }

  // 胴（上へ行くほど細い三段）と、冠。
  if (pelmet > 30) {
    const room = pelmet - top
    const crownFoot = Math.round(pelmet - room * 0.52), tall = Math.round(room * 0.3)
    const steps = [[0, 12.5], [0.4, 10], [0.74, 8]]
    for (let y = crownFoot; y <= pelmet + 2; y++) {
      const t = (pelmet - y) / Math.max(1, pelmet - crownFoot)
      const at = steps.findLastIndex(([from]) => t >= from), [from, share] = steps[Math.max(0, at)]
      const wide = Math.round(share * u), ledge = (t - from) * (pelmet - crownFoot) < 1.4
      for (let dx = 0; dx <= wide; dx++) {
        const rib = Math.floor(dx / Math.max(2, 2 * u)) % 2
        put(dx, y, ledge ? '#ffc85a' : along(VELVET, (rib ? 0.36 : 0.12) + 0.12 * (1 - t)), ledge ? 0.8 : 0, ledge ? 0.4 : 0)
      }
      if (ledge) continue
      put(wide, y, NEON.cyan[1], 1)
      const gap = Math.max(3, Math.round(2 * u))
      for (let dx = gap >> 1; dx < wide - 1; dx += gap) if (y % 4 < 2 && cell(dx, y >> 2, 9) < 0.66) put(dx, y, cell(dx, y >> 2, 3) < 0.55 ? '#ffb04a' : '#ff6ac0', 0.7, 0.3)
    }
    // 冠の輪: 電球が並ぶ。
    const ring = Math.round(10 * u), thick = Math.max(2, Math.round(2.4 * u))
    for (let y = crownFoot - thick; y <= crownFoot; y++) for (let dx = 0; dx <= ring; dx++) put(dx, y, along(GILT, 0.2 + 0.5 * (crownFoot - y) / thick), 0.3, 0.2)
    for (let dx = 0; dx <= ring; dx += Math.max(2, Math.round(2 * u))) put(dx, crownFoot - (thick >> 1), '#fff2c4', 1.2, 0.8)
    // 高く伸びる五つの尖り: 真ん中がいちばん高く、外の物ほど外へ開く。先に、光の玉。
    const foot = crownFoot - thick - 1
    for (const [at, share, open] of [[0, 1, 0], [5 * u, 0.74, 1.6 * u], [9 * u, 0.6, 4.4 * u]]) {
      const spike = Math.round(tall * share)
      for (let k = 0; k <= spike; k++) {
        const t = k / spike, wide = (1 - t) * 1.9 * u
        const x = at + open * t * t
        for (let w = -Math.floor(wide); w <= Math.floor(wide); w++) if (at || w >= 0) put(Math.round(x + w), foot - k, along(GILT, w < 0 ? 0.72 : w > wide * 0.4 ? 0.3 : 0.55), 0.42, 0.3)
      }
      const [tx, ty] = [Math.round(at + open), foot - spike]
      if (at) { for (const [ox, oy] of [[0, 0], [0, -1], [1, 0], [-1, 0], [0, 1]]) if (u > 1.5 || oy <= 0 && !ox) put(tx + ox, ty + oy, ox || oy ? NEON.magenta[1] : '#ffe0f4', 1.4) }
      else for (let y = top; y < ty; y++) put(0, y, (y - top) % 4 === 0 ? '#d6ffff' : '#9a6cd8', (y - top) % 4 === 0 ? 1.2 : 0.4)
    }
    // 冠の宝石（菱形）と、先端の灯り。
    const gem = Math.max(2, Math.round(2.4 * u)), gy = foot - gem
    for (let y = -gem; y <= gem; y++) for (let dx = 0; dx <= gem - Math.abs(y); dx++) put(dx, gy + y, dx + Math.abs(y) < gem * 0.5 ? '#ffd0f0' : NEON.magenta[1], 1.4)
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1]]) put(ox, top + oy, ox || oy ? NEON.cyan[1] : '#d6ffff', 1.6)
  }

  // 緞帳の翼: 上は細く、下へ開く。房紐で一度しぼる。
  const spanTop = Math.max(0, Math.round(pelmet)), tie = mix(pelmet, podium, 0.7)
  for (let y = spanTop; y <= podium + 1; y++) {
    const t = (y - pelmet) / (podium - pelmet)
    const pinch = Math.exp(-(((y - tie) / (6 * u)) ** 2)) * 1.6 * u
    const outer = half + 5 * u * t ** 2.6 - pinch
    const inner = bw / 2 + frame - 1
    for (let dx = Math.floor(inner); dx <= outer; dx++) {
      const across = (dx - inner) / (outer - inner)
      const fold = Math.sin(across * Math.PI * 2 * 3.5 - 0.6 + Math.sin(y * 0.05) * 0.3)
      const rim = outer - dx < Math.max(1, 0.8 * u)
      put(dx, y, rim ? NEON.magenta[1] : along(VELVET, 0.36 + fold * 0.3 + (1 - t) * 0.12), rim ? 1 : fold > 0.75 ? 0.42 : 0.08, rim ? 0.9 : 0.1)
    }
  }
  for (let dx = bw / 2 + frame; dx <= half + 1.4 * u; dx++) for (let y = 0; y < Math.max(1, 1.6 * u); y++) put(dx, tie + y + (dx - bw / 2 - frame) * 0.25, along(GILT, 0.75 - y / (3 * u)), 0.75, 0.5)
  for (let y = 0; y < 5 * u; y++) for (let w = 0; w < Math.max(1, 1.5 * u); w++) put(half - u + w, tie + 2 * u + y, along(GILT, 0.8 - (y / (5 * u)) * 0.4 - (w % 2) * 0.25), 0.55, 0.3)

  // 額と、消えた画面（広告は、画面の側が上に重ねる）。
  const bezel = Math.max(1, Math.round(u))
  for (let y = by - frame; y < by + bh + frame; y++) for (let x = bx - frame; x < bx + bw + frame; x++) {
    const depth = Math.min(x - (bx - frame), bx + bw + frame - 1 - x, y - (by - frame), by + bh + frame - 1 - y)
    if (x >= bx && y >= by && x < bx + bw && y < by + bh) s.px(x, y, (y - by) % 3 === 0 ? '#120a22' : '#1c1032', 0.25, 0)
    else if (frame - depth <= bezel) s.px(x, y, '#0a0512')
    else s.px(x, y, along(GILT, depth < 1 ? 0.66 : frame - depth <= bezel + 1 ? 0.6 : 0.26), depth < 1 ? 0.5 : 0.16, 0.12)
  }
  const step = Math.max(3, Math.round(2.6 * u)), fat = u > 3 ? 1 : 0
  const bulb = (x, y) => { for (let dy = 0; dy <= fat; dy++) for (let dx = 0; dx <= fat; dx++) s.px(x + dx, y + dy, dx + dy ? '#ffc85a' : '#fff2c4', 1.35) }
  const [l, r, t, b] = [bx - frame + (u > 1.5 ? 1 : 0), bx + bw + frame - 1 - (u > 1.5 ? 1 : 0) - fat, by - frame + (u > 1.5 ? 1 : 0), by + bh + frame - 1 - (u > 1.5 ? 1 : 0) - fat]
  for (let i = 0, n = Math.round((r - l) / step); i <= n; i++) for (const y of [t, b]) bulb(mix(l, r, i / n), y)
  for (let i = 1, n = Math.round((b - t) / step); i < n; i++) for (const x of [l, r]) bulb(x, mix(t, b, i / n))

  // 画面の上の、垂れ飾り。
  const swags = 5, span = half * 2 + 2
  for (let i = 0; i < span; i++) {
    const at = i / span * swags, k = at - Math.floor(at)
    const drop = (3.2 + 2.6 * Math.sin(k * Math.PI)) * u
    for (let y = 0; y < drop; y++) {
      const hem = drop - y <= Math.max(1, u * 0.9)
      s.px(cx - half - 1 + i, pelmet + y, hem ? along(GILT, 0.8) : along(VELVET, 0.4 + 0.42 * Math.sin((k + y / drop * 0.35) * Math.PI * 3)), hem ? 0.9 : 0.16, hem ? 0.6 : 0.1)
    }
  }
  s.rect(cx - half - 2, pelmet - Math.max(1, u * 0.8), cx + half + 2, pelmet, along(GILT, 0.7), 0.7, 0.5)

  // 三段の土台: 下ほど広く、地面の行まで続ける。
  const tiers = 3, deep = base - podium
  for (let n = 0; n < tiers; n++) {
    const [y0, y1] = [Math.round(podium + deep * n / tiers), n === tiers - 1 ? base : Math.round(podium + deep * (n + 1) / tiers) - 1]
    const wide = Math.round(half + (4 + n * 4.5) * u)
    for (let y = y0; y <= y1; y++) for (let dx = 0; dx <= wide; dx++) {
      const across = dx / wide
      put(dx, y, y === y0 ? '#ffc85a' : dx === wide ? '#5a2a80' : along(['#0d0718', '#22103c', '#3e1a60'], 0.85 - across * 0.5 - (y - y0) / (y1 - y0 + 1) * 0.3), y === y0 ? 0.95 : 0.04, y === y0 ? 0.7 : 0)
    }
    // 灯りのともる窓（上が丸い）。柱の間に、少しだけ。
    const [ww, gap] = [Math.max(1, Math.round(1.7 * u)), Math.max(3, Math.round(4.2 * u))]
    for (let dx = Math.round(9 * u), i = 0; dx + ww < wide - 1; dx += gap, i++) for (let y = y0 + Math.max(2, Math.round(1.2 * u)); y <= y1 - Math.max(1, Math.round(u * 0.8)); y++) for (let w = 0; w < ww; w++) {
      if (ww > 3 && y < y0 + 1.2 * u + 1.5 && (w === 0 || w === ww - 1)) continue
      put(dx + w, y, n === 1 ? '#4ac8ff' : (i + n) % 3 ? '#ff9a3c' : '#ff5ab4', 0.62 - (y - y0) / (y1 - y0 + 1) * 0.34, 0.3)
    }
  }
  // 正面の入口: 金の弧と、こぼれる光。
  const door = Math.round(6.5 * u), rise = Math.round(deep * 0.86)
  for (let y = base - rise; y <= base; y++) for (let dx = 0; dx <= door; dx++) {
    const k = Math.hypot(dx / door, Math.max(0, base - rise * 0.45 - y) / (rise * 0.55))
    if (k > 1) continue
    const ringed = k > 1 - Math.max(1.2, u) / door
    const curtain = Math.sin(dx / door * Math.PI * 5)
    put(dx, y, ringed ? '#ffc85a' : dx < door * 0.32 ? '#ffe0a0' : along(['#4a0a32', '#a81a68', '#f04aa0'], 0.5 + curtain * 0.45), ringed ? 1 : dx < door * 0.32 ? 0.85 : 0.4, 0.45)
  }
  // 階段と、地面との境の影。
  const stairs = Math.max(1, Math.round(1.6 * u))
  for (let n = 0; n < stairs; n++) for (let dx = 0; dx <= door + (n + 2) * Math.max(1, u * 0.8); dx++) put(dx, base - stairs + 1 + n, n % 2 ? '#8a4a1c' : '#ffd08a', n % 2 ? 0.25 : 0.7, 0.4)
  for (let dx = Math.round(door + stairs + 2 * u); dx <= half + 14 * u; dx++) put(dx, base, '#05030a')

  s.vision = { box: [bx, by + s.down, bw, bh], shown }
}

/** 画面の光: 路面に映る絵と、まわりへこぼれる光（画面そのものは、消えた絵のまま描いておく）。 */
function reflectVision(s, seen) {
  const { box: [bx, by, bw, bh], shown } = s.vision
  if (!shown) return
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const from = (y * shown.width + x) * 4, to = ((by + y) * W + bx + x) * 3
    if (by + y >= 0 && by + y < H && bx + x < W) for (let k = 0; k < 3; k++) seen[to + k] = (shown.data[from + k] / 255) ** 2 * 0.72
  }
}
function visionGlow(s, power = 0.5) {
  const [bx, by, bw, bh] = s.vision.box
  for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) if (x < W && y >= 0) s.ray[y * W + x] = power
}

// ------------------------------------------------------------------ 仕上げ

/** 照らす → 路面に映す → 手前の物を足す → もう一度照らして、色を落とす。 */
function finish(s, { ambient, ground, gloss, pool, vanish, seed, ripple, dry, front, spill, air, vignette, lift }) {
  const hidden = s.vision && s.vision.box
  let keep
  if (hidden) {
    // 広告が光っているつもりで、まわりを照らす（画面の色 = 赤紫）。
    const [bx, by, bw, bh] = hidden
    keep = []
    for (let y = Math.max(0, by); y < by + bh; y++) for (let x = bx; x < Math.min(W, bx + bw); x++) {
      const i = (y * W + x) * 3
      keep.push([i, s.emi[i], s.emi[i + 1], s.emi[i + 2]])
      const c = lin('#c81848')
      for (let k = 0; k < 3; k++) s.emi[i + k] = c[k]
    }
    visionGlow(s, 0.55)
  }
  const seen = light(s, { ambient, spill, air })
  if (hidden) reflectVision(s, seen)
  wetFloor(s, seen, { ground, gloss, pool, vanish, seed, ripple, dry })
  front?.(s)
  const lit = light(s, { ambient, spill, air })
  if (hidden) for (const [i, r, g, b] of keep) { lit[i] = r + s.base[i] * 0.05; lit[i + 1] = g + s.base[i + 1] * 0.05; lit[i + 2] = b + s.base[i + 2] * 0.05 }
  return develop(lit, { vignette, lift })
}

const NIGHT = ['#05061a', '#0a0a2c', '#170e48', '#321266', '#641c86', '#b02c92', '#ff5a9c']

const CITY = {
  // ---------------------------------------------------------------- 地図
  neon_capital(ad) {
    const s = new Scene()
    const shore = 196
    sky(s, NIGHT, { bottom: shore + 17, cloud: '#c83cb0', seed: 4, stars: 30 })
    // 空のほかは、17 行下げて描く（地図は絵の上端から映すので、これで冠が上の帯のすぐ下に出る）。
    s.down = 17
    s.foot.fill(shore + s.down)
    beam(s, 300, 190, -0.42, 210, 0.05, '#7ad8ff', 0.16); beam(s, 520, 190, 0.34, 220, 0.05, '#ff8ae0', 0.16); beam(s, 408, 100, 0.12, 110, 0.07, '#ffd0f4', 0.12)
    skyline(s, { from: -4, to: W, base: shore, low: 150, high: 74, width: [9, 22], wall: '#2a1a58', edge: '#523086', lit: ['pink', 'cool'], seed: 31, density: 0.3, power: 0.34, neonRate: 0.1, boardRate: 0, mastRate: 0.35 })
    s.haze('#8a2c94', (x, y) => ease(90, shore, y) * 0.5 + 0.06)
    traffic(s, 20, 64, 330, 92, 5); traffic(s, 470, 58, 640, 40, 6, ['gold', 'red'])
    skyline(s, { from: -6, to: W, base: shore, low: 164, high: 62, width: [14, 30], wall: '#170f3a', edge: '#3a2470', lit: ['warm', 'cool', 'pink'], seed: 47, density: 0.34, power: 0.55, neonRate: 0.42, boardRate: 0.3, mastRate: 0.3 })
    s.haze('#6a2486', (x, y) => ease(120, shore, y) * 0.34 + 0.03)
    jelly(s, 214, 62, 20, 'cyan', 2, 0.6)
    skyline(s, { from: -8, to: W, base: shore, low: 178, high: 112, width: [20, 40], wall: '#0e0a26', edge: '#2c1e54', lit: ['mix', 'warm', 'cool'], seed: 58, density: 0.36, power: 0.75, neonRate: 0.55, boardRate: 0.6, mastRate: 0.15, skip: [330, 488] })
    halo(s, 408, 34, 58, 'cyan', 0.5, 0.15); halo(s, 408, 52, 80, 'magenta', 0.4, 0.13)
    const [bx, by, bw, bh] = SCREENS.neon_capital
    tower(s, { box: [bx, by - s.down, bw, bh], base: shore, top: 12, shown: ad })
    // 中ほどの、大きな看板を掲げたビル。
    const walls = [['#0a0a20', '#171740', '#40408a'], ['#120718', '#280e34', '#642868'], ['#0a0818', '#1a1038', '#48287a']]
    facade(s, { x0: 60, x1: 104, top: 88, base: shore, wall: walls[2], seed: 91, density: 0.4, size: [4, 5], pitch: [8, 10], tube: 'magenta', side: 1, street: 14 })
    hang(s, 107, 100, 11, 62, 'cyan', 1, { seed: 21 }); board(s, 68, 98, 28, 20, 'magenta', { kind: 'orbit', seed: 5 })
    facade(s, { x0: 252, x1: 300, top: 104, base: shore, wall: walls[0], seed: 92, density: 0.42, size: [4, 5], pitch: [8, 10], tube: 'violet', side: 1, street: 14 })
    hang(s, 303, 112, 11, 58, 'red', 1, { seed: 24 }); board(s, 259, 112, 34, 14, 'cyan', { kind: 'wave', seed: 4 })
    facade(s, { x0: 508, x1: 552, top: 82, base: shore, wall: walls[1], seed: 93, density: 0.42, size: [4, 5], pitch: [8, 10], tube: 'cyan', side: -1, street: 14 })
    hang(s, 493, 94, 11, 70, 'lime', -1, { seed: 27 }); board(s, 517, 92, 28, 24, 'gold', { kind: 'bars', seed: 6 })
    // 両端: いちばん手前の、枠になる高いビルと、大きな看板。
    facade(s, { x0: -8, x1: 40, top: -30, base: shore, wall: walls[1], seed: 95, density: 0.32, street: 40, tube: 'cyan', side: 1 })
    disc(s, 18, 74, 15, 'magenta', 41); hang(s, 44, 84, 13, 72, 'gold', 1, { seed: 31 }); shop(s, -6, 38, 164, 'cyan', 'open', 96, shore)
    facade(s, { x0: 598, x1: 648, top: -30, base: shore, wall: walls[0], seed: 97, density: 0.32, street: 40, tube: 'magenta', side: -1 })
    disc(s, 621, 66, 16, 'cyan', 47); hang(s, 581, 76, 13, 80, 'magenta', -1, { seed: 35 }); shop(s, 600, 646, 164, 'magenta', 'open', 98, shore)
    // 岸の街並み: 低い店の列と、水ぎわの灯り。
    for (const [x0, x1, tone, kind, seed] of [[110, 156, 'gold', 'open', 81], [160, 204, 'magenta', 'vend', 82], [208, 250, 'azure', 'open', 83], [304, 336, 'violet', 'open', 84], [482, 506, 'coral', 'open', 85], [555, 595, 'lime', 'open', 86]]) shop(s, x0, x1, 168, tone, kind, seed, shore)
    for (let x = 0; x < W; x++) { if (Math.abs(x - 408) < 66) continue; s.px(x, shore - 1, x % 7 === 0 ? '#ffd08a' : '#2a1c48', x % 7 === 0 ? 1.1 : 0.1); s.px(x, shore, '#07050f') }
    return finish(s, {
      ambient: '#2c2660', ground: ['#05050f', '#0a0a1e', '#10112c', '#181a3e'], gloss: 0.74, pool: 0.3, dry: 0.5, vanish: [408, 167], seed: 9, vignette: 0.42, ripple: 1.1,
    })
  },

  // ---------------------------------------------------------------- 通常: 看板の並ぶ通り。突き当たりに帳の塔
  curtain_avenue(ad) {
    const s = new Scene()
    sky(s, NIGHT, { bottom: 172, cloud: '#d040b4', seed: 7, stars: 24 })
    beam(s, 320, 40, -0.5, 170, 0.05, '#ff9ae4', 0.13); beam(s, 320, 40, 0.42, 170, 0.05, '#8ae0ff', 0.13)
    skyline(s, { from: 176, to: 464, base: 170, low: 150, high: 96, width: [8, 17], wall: '#2c1a5a', edge: '#57328a', lit: ['pink', 'cool'], seed: 22, density: 0.3, power: 0.36, neonRate: 0.16, boardRate: 0, mastRate: 0.3 })
    s.haze('#8a2c94', (x, y) => ease(80, 172, y) * 0.42 + 0.04)
    tower(s, { box: SCREENS.curtain_avenue, base: 169, top: 14, shown: ad })
    for (let x = 282; x <= 358; x++) s.foot[x] = 170
    const walls = [['#0c0820', '#1b1240', '#4a3080'], ['#080c22', '#12204a', '#2e4e8a'], ['#14081e', '#2c1038', '#6a2c70']]
    const street = { horizon: 163.5, rise: 22.5, reach: 124, far: 3.35 }
    canyon(s, -1, {
      ...street, seed: 61,
      buildings: [{ until: 1.32, height: 150, wall: walls[1], density: 0.34, neon: 'cyan' }, { until: 1.85, height: 196, wall: walls[2], density: 0.4, neon: 'magenta' }, { until: 2.5, height: 168, wall: walls[0], density: 0.42 }, { until: 9, height: 224, wall: walls[1], density: 0.45, neon: 'violet' }],
      boards: [
        { z: 1.12, v: 122, w: 15, h: 66, tone: 'magenta', seed: 3 }, { z: 1.42, v: 158, w: 17, h: 76, tone: 'cyan', seed: 8 }, { z: 1.75, v: 96, w: 24, h: 18, tone: 'gold', kind: 'wave', seed: 4 },
        { z: 2.1, v: 150, w: 18, h: 84, tone: 'red', seed: 5 }, { z: 2.7, v: 170, w: 20, h: 96, tone: 'lime', seed: 6 },
      ],
    })
    canyon(s, 1, {
      ...street, seed: 73,
      buildings: [{ until: 1.25, height: 172, wall: walls[2], density: 0.36, neon: 'violet' }, { until: 1.7, height: 140, wall: walls[0], density: 0.4, neon: 'gold' }, { until: 2.3, height: 206, wall: walls[1], density: 0.42, neon: 'cyan' }, { until: 9, height: 184, wall: walls[2], density: 0.45 }],
      boards: [
        { z: 1.08, v: 140, w: 15, h: 78, tone: 'cyan', seed: 12 }, { z: 1.36, v: 112, w: 26, h: 20, tone: 'magenta', kind: 'scales', seed: 3 }, { z: 1.6, v: 134, w: 16, h: 70, tone: 'violet', seed: 14 },
        { z: 2.0, v: 176, w: 18, h: 88, tone: 'coral', seed: 15 }, { z: 2.6, v: 150, w: 20, h: 84, tone: 'azure', seed: 16 },
      ],
    })
    // 手前の左右の建物（床の線は、ほかの戦場と同じ）。
    facade(s, { x0: 96, x1: 195, top: 20, wall: walls[0], seed: 33, density: 0.3, tube: 'cyan', side: 1 })
    facade(s, { x0: -8, x1: 98, top: -20, wall: walls[2], seed: 35, density: 0.24, size: [9, 11], pitch: [16, 20], street: 52, tube: 'magenta', side: 1 })
    facade(s, { x0: 445, x1: 548, top: 12, wall: walls[1], seed: 34, density: 0.3, tube: 'magenta', side: -1 })
    facade(s, { x0: 544, x1: 648, top: -20, wall: walls[0], seed: 36, density: 0.24, size: [9, 11], pitch: [16, 20], street: 52, tube: 'cyan', side: -1 })
    shop(s, 4, 92, 136, 'magenta', 'vend', 41); shop(s, 104, 190, 146, 'gold', 'open', 42)
    shop(s, 451, 540, 146, 'cyan', 'open', 45); shop(s, 552, 636, 136, 'violet', 'shut', 46)
    disc(s, 52, 78, 21, 'cyan', 17, 0.95); disc(s, 588, 60, 23, 'magenta', 23, 0.95)
    hang(s, 101, 40, 13, 92, 'red', 1, { seed: 51 }); hang(s, 526, 34, 13, 96, 'violet', -1, { seed: 54 })
    board(s, 122, 118, 46, 13, 'azure', { kind: 'wave', seed: 5, power: 0.9 }); board(s, 462, 120, 44, 12, 'coral', { kind: 'scales', seed: 2, power: 0.9 })
    board(s, 150, 44, 11, 50, 'lime', { seed: 57, power: 0.85 }); board(s, 480, 40, 32, 22, 'gold', { kind: 'bars', seed: 9, power: 0.85 })
    wire(s, 100, 34, 546, 26, 24); wire(s, 195, 96, 446, 88, 13, { bulbs: ['magenta', 'cyan', 'gold'] }); wire(s, 0, 24, 196, 60, 12); wire(s, 445, 70, 640, 26, 12); wire(s, 196, 62, 444, 58, 10)
    return finish(s, {
      ambient: '#2a2560', ground: ['#07070f', '#0c0c1c', '#141329', '#1f1c3c'], gloss: 0.74, pool: 0.5, vanish: [320, 164], seed: 12, ripple: 0.8, vignette: 0.32,
      front: f => { for (let y = 171; y < H; y++) if (Math.floor((y - 164) ** 0.8) % 4 < 2) for (let w = -Math.round((y - 164) * 0.012); w <= Math.round((y - 164) * 0.012); w++) f.add(320 + w, y, '#8a86c8', 0.22) },
    })
  },

  // ---------------------------------------------------------------- 強敵: 大きな交差点。右端に、帳の塔の足元と広告の画面
  curtain_crossing(ad) {
    const s = new Scene()
    sky(s, ['#04081c', '#081434', '#101e58', '#24247c', '#4a2a9a', '#9a34a0', '#ff6a90'], { bottom: 176, cloud: '#7a4ae0', seed: 9, stars: 26 })
    beam(s, 250, 180, -0.3, 210, 0.05, '#8ae0ff', 0.14); beam(s, 120, 180, 0.22, 200, 0.05, '#ff9ae4', 0.12)
    skyline(s, { from: -4, to: 500, base: FLOOR - 1, low: 140, high: 66, width: [10, 22], wall: '#22205e', edge: '#443a94', lit: ['cool', 'pink'], seed: 24, density: 0.3, power: 0.38, neonRate: 0.14, boardRate: 0, mastRate: 0.35 })
    s.haze('#5a34a4', (x, y) => ease(90, 180, y) * 0.46 + 0.04)
    traffic(s, 60, 50, 420, 74, 8, ['cyan', 'gold']); traffic(s, 90, 34, 470, 22, 9, ['red', 'magenta'])
    jelly(s, 244, 58, 25, 'magenta', 4, 0.7); halo(s, 244, 66, 46, 'cyan', 0.42, 0.22)
    skyline(s, { from: 60, to: 480, base: FLOOR - 1, low: 160, high: 82, width: [16, 32], wall: '#10103a', edge: '#2e2a70', lit: ['warm', 'cool', 'pink'], seed: 28, density: 0.36, power: 0.6, neonRate: 0.5, boardRate: 0.45, mastRate: 0.25 })
    s.haze('#48309a', (x, y) => ease(110, 184, y) * 0.24)
    // 高架の線路と、走り抜ける車両。
    const deck = 112
    for (const x of [104, 206, 308, 410]) {
      for (let y = deck; y < FLOOR; y++) for (let k = 0; k < 13; k++) s.px(x + k, y, along(['#0a0a1e', '#1a1a44', '#38387c'], 1 - k / 12))
      for (let y = 146; y < 158; y++) for (let k = 0; k < 13; k++) s.px(x + k, y, Math.floor((k + y) / 4) % 2 ? '#ffae2c' : '#17122a', Math.floor((k + y) / 4) % 2 ? 0.35 : 0)
      s.rect(x - 5, deck - 1, x + 17, deck + 4, '#24245a')
    }
    s.rect(70, deck - 8, 486, deck - 1, '#15153a'); s.rect(70, deck - 9, 486, deck - 9, '#4a4aa0'); s.rect(70, deck, 486, deck, NEON.cyan[1], 0.9)
    for (let x = 72; x < 486; x += 8) s.px(x, deck - 5, '#38387c')
    for (let x = 148; x < 396; x++) for (let y = deck - 24; y < deck - 9; y++) {
      const nose = x < 160 ? Math.max(0, 12 - (x - 148)) * 0.7 : 0
      if (y < deck - 24 + nose) continue
      const pane = y > deck - 21 && y < deck - 14 && x % 62 > 5 && x % 9 > 1
      s.px(x, y, pane ? '#c8f4ff' : y === deck - 11 ? NEON.magenta[1] : along(['#5a5aa0', '#28285c'], (y - deck + 24) / 14), pane ? 0.85 : y === deck - 11 ? 1 : 0.05, pane ? 0.5 : 0.5)
    }
    // 高架の下の、低い店。
    for (const [x0, x1, tone, kind, seed] of [[118, 205, 'cyan', 'open', 71], [220, 307, 'magenta', 'vend', 72], [322, 409, 'gold', 'open', 73]]) shop(s, x0 + 2, x1 - 2, 150, tone, kind, seed)
    const walls = [['#080c22', '#142250', '#345890'], ['#14081e', '#2c1038', '#6a2c70']]
    facade(s, { x0: -8, x1: 72, top: -16, wall: walls[1], seed: 71, density: 0.26, size: [8, 10], pitch: [14, 18], street: 48, tube: 'magenta', side: 1 })
    shop(s, 2, 66, 140, 'lime', 'open', 74)
    facade(s, { x0: 424, x1: 500, top: 34, wall: walls[0], seed: 72, density: 0.32, tube: 'cyan', side: -1, street: 36 })
    shop(s, 428, 466, 150, 'violet', 'open', 75)
    disc(s, 34, 76, 20, 'gold', 31, 0.95); hang(s, 76, 30, 13, 72, 'cyan', -1, { seed: 82 }); board(s, 12, 112, 44, 14, 'violet', { kind: 'wave', seed: 6, power: 0.9 })
    hang(s, 414, 48, 12, 60, 'lime', 1, { seed: 83 }); board(s, 432, 44, 30, 20, 'magenta', { kind: 'bloom', seed: 1, power: 0.9 })
    tower(s, { box: SCREENS.curtain_crossing, base: FLOOR - 1, top: -90, shown: ad })
    wire(s, 72, 24, 474, 30, 20); wire(s, 72, 44, 424, 40, 12)
    return finish(s, {
      ambient: '#262864', ground: ['#06070f', '#0b0d1e', '#12152e', '#1c2042'], gloss: 0.66, pool: 0.52, vanish: [280, 140], seed: 14, ripple: 0.8, vignette: 0.26,
      front: f => { // 横断歩道（消えかけ。ネオンの色を拾う）。
        for (let y = FLOOR + 7; y < FLOOR + 34; y++) {
          const near = (y - FLOOR) / 28
          for (let k = -8; k <= 6; k++) for (let x = Math.round(290 + k * (30 + near * 14) - 8 - near * 4); x < 290 + k * (30 + near * 14) + 8 + near * 4; x++) if (noise(x * 0.3, y * 0.5, 3) > 0.34) f.add(x, y, '#7a7ac0', 0.16)
        }
      },
    })
  },

  // ---------------------------------------------------------------- ボス: 中枢塔の前の広場（広告も、帳の塔も無い）
  hub_plaza() {
    const s = new Scene()
    sky(s, ['#02060f', '#04101f', '#062138', '#0a3a54', '#1c5a78', '#4a5ab4', '#b45ad0'], { bottom: 176, cloud: '#2ac8b0', seed: 13, stars: 18 })
    skyline(s, { from: -4, to: W, base: FLOOR - 1, low: 146, high: 62, width: [11, 24], wall: '#10304e', edge: '#24587c', lit: ['cool', 'pink'], seed: 25, density: 0.28, power: 0.4, neonRate: 0.18, boardRate: 0, mastRate: 0.35 })
    s.haze('#2c5aa0', (x, y) => ease(80, 180, y) * 0.42 + 0.04)
    skyline(s, { from: -6, to: W, base: FLOOR - 1, low: 160, high: 92, width: [18, 34], wall: '#081a30', edge: '#1a4260', lit: ['cool', 'warm', 'pink'], seed: 29, density: 0.38, power: 0.7, neonRate: 0.75, boardRate: 0.55, mastRate: 0.2, skip: [232, 408] })
    s.haze('#1c3c78', (x, y) => ease(110, 184, y) * 0.2)
    // 広場を囲むビルの、大きな看板。
    const walls = ['#060d1c', '#0e2036', '#285070']
    facade(s, { x0: 92, x1: 138, top: 84, wall: walls, seed: 131, density: 0.4, size: [4, 5], pitch: [8, 10], tube: 'magenta', side: 1, street: 12 })
    hang(s, 100, 94, 11, 52, 'cyan', 1, { seed: 61 }); board(s, 116, 100, 17, 15, 'magenta', { kind: 'orbit', seed: 7 })
    facade(s, { x0: 502, x1: 548, top: 78, wall: walls, seed: 132, density: 0.4, size: [4, 5], pitch: [8, 10], tube: 'cyan', side: -1, street: 12 })
    hang(s, 528, 90, 11, 58, 'magenta', -1, { seed: 64 }); board(s, 506, 96, 17, 14, 'lime', { kind: 'wave', seed: 3 })
    facade(s, { x0: 196, x1: 226, top: 100, wall: walls, seed: 133, density: 0.4, size: [4, 5], pitch: [8, 10], tube: 'violet', side: 1, street: 12 }); hang(s, 204, 110, 10, 42, 'violet', 1, { seed: 66 })
    facade(s, { x0: 414, x1: 444, top: 96, wall: walls, seed: 134, density: 0.4, size: [4, 5], pitch: [8, 10], tube: 'gold', side: -1, street: 12 }); hang(s, 426, 106, 10, 46, 'gold', -1, { seed: 68 })
    const steel = ['#050a14', '#0b1626', '#13263c', '#1e3c56', '#30607c', '#58a0b4']
    // 中枢塔: 上へ行くほど細い。縦の灯りの筋と、目のような輪。
    for (let y = 0; y < FLOOR; y++) {
      const half = Math.round(40 + (y / FLOOR) ** 2.2 * 66)
      for (let x = 320 - half; x <= 320 + half; x++) s.px(x, y, y % 22 === 0 ? steel[0] : along(steel, 0.74 - Math.abs(x - 310) / half * 0.62 + noise(x * 0.4, y * 0.03, 4) * 0.12))
      for (const side of [-1, 1]) {
        s.px(320 + side * half, y, NEON.cyan[1], 1)
        for (const [rib, tone] of [[0.3, 'violet'], [0.62, 'magenta']]) { const x = Math.round(320 + side * half * rib); s.px(x + side, y, steel[0]); if (y % 22 > 3) s.px(x, y, NEON[tone][1], 0.8) }
      }
    }
    const [ex, ey, er] = [320, 74, 35]
    for (let y = -er - 3; y <= er + 3; y++) for (let x = -er - 3; x <= er + 3; x++) {
      const far = Math.hypot(x, y), turn = Math.atan2(y, x) + Math.PI
      if (far > er + 2) continue
      if (far > er - 1) s.px(ex + x, ey + y, NEON.magenta[1], 1)
      else if (far > er - 5) s.px(ex + x, ey + y, steel[far > er - 2 ? 0 : 4])
      else if (far > er - 9) s.px(ex + x, ey + y, NEON.cyan[1], 0.55 + 0.45 * (1 - Math.abs(y) / er))
      else if (far > er - 12) s.px(ex + x, ey + y, steel[0])
      else if (far > 10) { const blade = Math.floor(turn / (Math.PI / 9)) % 2; s.px(ex + x, ey + y, blade ? steel[2] : steel[1], 0); if (blade && far > 20) s.px(ex + x, ey + y, NEON.violet[1], 0.3) }
      else s.px(ex + x, ey + y, far > 7 ? NEON.cyan[1] : '#eaffff', far > 7 ? 0.9 : 1.3)
    }
    halo(s, ex, ey + 2, 74, 'cyan', 0.6, 0.2); halo(s, ex, ey + 40, 92, 'magenta', 0.42, 0.16)
    // 足元の門。
    for (let y = 116; y < FLOOR; y++) for (let x = 272; x <= 368; x++) {
      const cut = Math.max(0, 128 - y)
      if (x < 272 + cut || x > 368 - cut) continue
      const rim = x === 272 + cut || x === 368 - cut || y === 116
      const edge = x < 279 + cut || x > 361 - cut || y < 122
      s.px(x, y, rim ? NEON.magenta[1] : edge ? steel[2] : Math.abs(x - 320) < 2 ? '#d6ffff' : (y - 122) % 13 === 0 ? steel[0] : along(steel, 0.4 - Math.abs(x - 320) / 130), rim ? 1 : !edge && Math.abs(x - 320) < 2 ? 1.2 : 0)
    }
    // 左右の発電の柱と、塔へ渡る太い線。
    for (const [x0, y0, x1, y1, sag] of [[60, 40, 276, 44, 32], [580, 40, 364, 44, 32], [166, 76, 270, 66, 22], [474, 76, 370, 66, 22]]) for (const off of [0, 1, 4]) wire(s, x0, y0 + off, x1, y1 + off, sag, { color: off === 1 ? '#2c6a80' : '#040810' })
    for (const [cx, top, scale] of [[166, 82, 0.8], [474, 82, 0.8], [60, 44, 1.25], [580, 44, 1.25]]) {
      const w = Math.round(9 * scale)
      for (let y = top; y < FLOOR; y++) for (let x = cx - w; x <= cx + w; x++) s.px(x, y, along(steel, 0.7 - (x - cx + w) / (2 * w) * 0.6))
      for (let k = 0; k < 5; k++) {
        const y = top + Math.round((6 + k * 9) * scale), half = Math.round((17 + (k % 2) * 4) * scale)
        for (let yy = y; yy < y + Math.round(5 * scale); yy++) for (let x = cx - half; x <= cx + half; x++) s.px(x, yy, along(['#2a1408', '#7a3e14', '#e08a34', '#ffd48a'], 0.92 - (x - cx + half) / (2 * half) * 0.76))
        for (let x = cx - half + 1; x < cx + half; x++) s.px(x, y + Math.round(5 * scale), NEON[k % 2 ? 'magenta' : 'cyan'][1], 0.85)
      }
      s.rect(cx - 3, top - 8, cx + 3, top - 1, NEON.cyan[1], 1); s.rect(cx - 1, top - 7, cx + 1, top - 2, '#eaffff', 1.4)
      s.rect(cx - w - 8, FLOOR - 14, cx + w + 8, FLOOR - 1, steel[1]); s.rect(cx - w - 8, FLOOR - 15, cx + w + 8, FLOOR - 15, NEON.gold[1], 0.8)
      for (let x = cx - w - 6; x < cx + w + 6; x++) for (let y = FLOOR - 10; y < FLOOR - 5; y++) s.px(x, y, Math.floor((x + y) / 5) % 2 ? '#ffae2c' : '#100e1c', Math.floor((x + y) / 5) % 2 ? 0.3 : 0)
    }
    // 低い壁と、光の筋。
    for (let y = 164; y < FLOOR; y++) for (let x = 0; x < W; x++) {
      if ((x > 212 && x < 428) || Math.abs(x - 60) < 22 || Math.abs(x - 580) < 22 || Math.abs(x - 166) < 17 || Math.abs(x - 474) < 17) continue
      const strip = y === 165 || (y === 173 && x % 40 > 8 && x % 40 < 32)
      s.px(x, y, strip ? NEON[y === 165 ? 'magenta' : 'cyan'][1] : x % 40 === 0 ? steel[0] : along(steel, 0.42 - (y - 164) / 70), strip ? 0.95 : 0)
    }
    return finish(s, {
      ambient: '#143a54', ground: ['#040810', '#08111c', '#0d1c2a', '#152c3c'], gloss: 0.7, pool: 0.5, vanish: [320, 150], seed: 15, ripple: 0.7, vignette: 0.3,
      front: f => { // 広場の床に埋めた、輪の灯りと、放射の目地。
        for (let y = FLOOR + 2; y < H; y++) for (let x = 0; x < W; x++) {
          const far = Math.hypot((x - 320) / 3.4, y - FLOOR + 6)
          const ring = Math.abs(far % 34 - 17) < 0.55
          if (ring && cell(Math.floor((Math.atan2(y - FLOOR + 6, (x - 320) / 3.4)) * 26), Math.floor(far / 34), 5) < 0.86) f.add(x, y, NEON[Math.floor(far / 34) % 2 ? 'magenta' : 'cyan'][1], 0.62 - far / 420, 0.12)
        }
      },
    })
  },
}

export const CITY_NAMES = Object.keys(CITY)
/** 景色 1 枚。ad = 画面に映す広告（路面に映る色に使う。絵の中の画面は、消えたまま描く）。 */
export const paintCity = (name, ad) => CITY[name](ad)

// ------------------------------------------------------------------ 帳の塔の画面に映す、ルージュの広告

/** 広告の名前と、それを映す景色（大 = 強敵、中 = 地図、小 = 通常）。大きさは、その景色の SCREENS の枠と同じ。 */
export const VISIONS = { rouge_curtain_large: 'curtain_crossing', rouge_curtain_medium: 'neon_capital', rouge_curtain_small: 'curtain_avenue' }

/**
 * 似顔絵（near = 88×116、far = 24×32）を、開いた緞帳の中に立たせる。
 * 本人（髪・目・指を口に当てた姿・電球の扇・開幕の衣装）は描き変えない。変えるのは、後ろの幕と、まわりの飾りだけ。
 */
export function paintVision(name, { near, far }) {
  const [, , width, height] = SCREENS[VISIONS[name]]
  const big = width > 80, tiny = width <= 40
  const bust = tiny ? far : big ? near : half(near)
  const u = width / 26
  const [left, top] = [Math.round((width - bust.width) / 2), height - bust.height - Math.round(u * 0.75)]
  const data = new Uint8ClampedArray(width * height * 4)
  const set = (x, y, color) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const i = (y * width + x) * 4, c = lin(color)
    for (let k = 0; k < 3; k++) data[i + k] = Math.round(Math.sqrt(clamp(c[k])) * 255)
    data[i + 3] = 255
  }
  // 後ろの幕: 似顔絵の後ろから広がる光の筋と、細い輪。
  const [cx, cy] = [width / 2, top + bust.height * 0.42]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const away = Math.hypot(x - cx, (y - cy) * 0.86) / width
    const ray = Math.floor((Math.atan2(y - cy, x - cx) + Math.PI) / (Math.PI / 9)) % 2
    const ring = !tiny && Math.abs(away - 0.485) * width < 0.7
    set(x, y, ring ? NEON.cyan[1] : ray ? (away < 0.485 ? '#c81a86' : '#94106e') : away < 0.485 ? '#5e1284' : '#3e0c66')
  }
  const behind = backOf(bust)
  for (let y = 0; y < bust.height; y++) for (let x = 0; x < bust.width; x++) {
    const i = y * bust.width + x
    if (!behind[i]) set(left + x, top + y, [0, 1, 2].map(k => (bust.data[i * 4 + k] / 255) ** 2))
  }
  // 左右の緞帳: 下ほど広い。襞と、金の縁。
  for (let y = 0; y < height; y++) {
    const t = y / height, wide = u * (1.7 + 1.5 * t * t + 0.25 * Math.sin(t * 9))
    for (let x = 0; x < wide; x++) {
      const fold = Math.sin(x / wide * Math.PI * 3 + Math.sin(t * 5) * 0.4)
      const color = wide - x <= Math.max(1, u * 0.3) ? '#ffc85a' : fold > 0.5 ? '#ff4aa8' : fold > -0.2 ? '#c01c74' : '#6e0c4c'
      set(x, y, color); set(width - 1 - x, y, color)
    }
  }
  // 上の垂れ飾りと、金の房。
  for (let x = 0; x < width; x++) {
    const k = (x + 0.5) / width * 4 % 1, drop = u * (1.3 + 1.5 * Math.sin(k * Math.PI))
    for (let y = 0; y < drop; y++) {
      const hem = drop - y <= Math.max(1, u * 0.35)
      set(x, y, hem ? (Math.floor(x / Math.max(1, u / 4)) % 2 ? '#fff2c4' : '#ffae2c') : Math.sin((k + y / drop * 0.3) * Math.PI * 3) > 0.2 ? '#ff4aa8' : '#a01860')
    }
  }
  // 下の帯: 名前の代わりに、光紋を並べる（読める字は置かない）。
  if (!tiny) {
    const size = big ? 7 : 5, tall = size + (big ? 6 : 3), count = big ? 6 : 4, step = size + (big ? 4 : 2)
    for (let y = height - tall; y < height; y++) for (let x = 0; x < width; x++) set(x, y, y === height - tall ? '#ffc85a' : y === height - tall + 1 ? '#7a3c12' : '#1c0830')
    const from = Math.round((width - count * step + step - size) / 2)
    for (let i = 0; i < count; i++) {
      const rows = SIGILS[size][[0, 4, 2, 7, 1, 5][i] % SIGILS[size].length]
      rows.forEach((row, dy) => [...row].forEach((dot, dx) => { if (dot === '#') set(from + i * step + dx, height - tall + (big ? 4 : 2) + dy, i % 3 === 1 ? '#8af0ff' : '#ffe0a0') }))
    }
  }
  return { width, height, data }
}
/** 似顔絵の後ろの幕（赤い放射の色が、絵の端からつながっている所）。 */
function backOf({ width, height, data }) {
  const seen = new Uint8Array(width * height), next = []
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const i = y * width + x, [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]
    if (seen[i] || !(r > 60 && r < 150 && g < 26 && b < 62)) return
    seen[i] = 1; next.push([x, y])
  }
  for (let x = 0; x < width; x++) visit(x, 0)
  for (let y = 0; y < height * 0.78; y++) { visit(0, y); visit(width - 1, y) }
  while (next.length) { const [x, y] = next.pop(); visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1) }
  return seen
}
/** 半分の大きさ: 2×2 のうち、多い色（同じ数なら、まわりといちばん違う色 = 目・口・電球を残す）。色はまぜない。 */
function half({ width, height, data }) {
  const [w, h] = [width >> 1, height >> 1], out = new Uint8ClampedArray(w * h * 4)
  const at = (x, y) => { const i = (clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)) * 4; return [data[i], data[i + 1], data[i + 2]] }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const four = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => at(x * 2 + dx, y * 2 + dy))
    const mean = [0, 0, 0]
    for (let dy = -2; dy < 4; dy++) for (let dx = -2; dx < 4; dx++) at(x * 2 + dx, y * 2 + dy).forEach((value, k) => { mean[k] += value / 36 })
    const score = color => four.filter(one => one.join() === color.join()).length * 60 + Math.hypot(...color.map((value, k) => value - mean[k])) * 0.5
    out.set([...four.reduce((a, b) => score(b) > score(a) ? b : a), 255], (y * w + x) * 4)
  }
  return { width: w, height: h, data: out }
}
