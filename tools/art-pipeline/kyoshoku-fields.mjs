#!/usr/bin/env node
// 「虚飾の廃都」の戦場の背景 3 種を、コードで描く（2026-12-31〜）。
//   node tools/art-pipeline/kyoshoku-fields.mjs && node tools/art-pipeline/v2-places.mjs
//     neon_alley         … 通常の敵。看板の残る裏通り。奥の塔に、小さな広告の画面（空き枠）
//     billboard_crossing … 強敵。大きな交差点。右端のビルに、大きな広告の画面（空き枠）
//     control_plaza      … ボス。管制塔の前の広場。広告の画面は無い
//
// 広告塔の女王ルージュの広告は、ここには描かない（画面の側が、戦いの種類に合わせて空き枠へ重ねる。枠の場所は SCREENS と src/Client/src/v2/world/rougeSpots.ts で同じ値にする）。
// 規格はほかの戦場と同じ: 640×360・不透明・96 色まで・壁と床の境目は 186 行目。字は描かない（読める字に見える物も置かない）。
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { writePng } from './png.mjs'
import { Canvas, hex, linePoints } from './lib/draw.mjs'
import { quantize } from './lib/pixel.mjs'

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../art/source/v2/fields')
const W = 640, H = 360
/** 床の始まる行。 */
const FLOOR = 186
/** 広告を重ねる空き枠（内のり。左・上・幅・高さ）。 */
export const SCREENS = { neon_alley: [309, 62, 24, 32], billboard_crossing: [524, 20, 88, 116] }

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(value => (value + 0.5) / 16)
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)]
/** 種を決めた乱数（何度作っても同じ絵になる）。 */
function dice(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))
/** 色の段を、網目でまぜて選ぶ。 */
const shade = (ramp, t, x, y) => ramp[Math.min(ramp.length - 1, Math.floor(clamp(t) * (ramp.length - 1) + bayer(x, y)))]

const NEON = {
  pink: ['#5a1648', '#b02a78', '#ff4fa8', '#ffc4e6'], cyan: ['#0e3f58', '#1a86a0', '#3fe0e8', '#d2fffa'],
  gold: ['#54320f', '#b06a1c', '#ffb83c', '#fff0b4'], violet: ['#2c1c66', '#5a3cb8', '#9a78ff', '#e2d6ff'], red: ['#4c1020', '#a01e34', '#ff4a50', '#ffc8b8'],
}

function sky(cv, ramp, { moon, stars = 40, seed = 1 } = {}) {
  for (let y = 0; y <= FLOOR; y++) for (let x = 0; x < W; x++) {
    const drift = Math.sin(x * 0.013 + y * 0.05) * 0.05 + Math.sin(x * 0.031 - y * 0.09) * 0.03
    cv.set(x, y, shade(ramp, y / FLOOR + drift, x, y))
  }
  const roll = dice(seed)
  for (let i = 0; i < stars; i++) cv.set(Math.floor(roll() * W), Math.floor(roll() * 70), roll() < 0.3 ? '#c8c4f0' : '#6a62a8')
  if (moon) {
    const [mx, my, r] = moon
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const far = Math.hypot(x, y)
      if (far > r) continue
      cv.set(mx + x, my + y, shade(['#8a5a9c', '#c88ab4', '#f0c4cc', '#ffe8dc'], 1 - (x + y + r) / (r * 3.2), x, y))
    }
  }
}

/** 遠くのビルの影の列。 */
function skyline(cv, { from, to, low, high, face, lit, seed, density = 0.1 }) {
  const roll = dice(seed)
  for (let x = from; x < to;) {
    const width = 10 + Math.floor(roll() * 20)
    const top = Math.round(low + roll() * (high - low))
    for (let yy = top; yy <= FLOOR; yy++) for (let xx = x; xx < Math.min(to, x + width); xx++) cv.set(xx, yy, xx === x ? face[1] : face[0])
    if (roll() < 0.45) cv.line(x + (width >> 1), top - 8 - Math.floor(roll() * 8), x + (width >> 1), top, face[0])
    for (let yy = top + 4; yy < FLOOR - 6; yy += 5) for (let xx = x + 3; xx < Math.min(to, x + width) - 2; xx += 4) {
      if (roll() < density) { cv.set(xx, yy, lit[Math.floor(roll() * lit.length)]); cv.set(xx + 1, yy, lit[0]) }
    }
    x += width + (roll() < 0.3 ? 2 : 0)
  }
}

/** 手前のビル 1 棟。side = 光の当たる側（-1 左、1 右）。 */
function tower(cv, { x0, x1, top, base = FLOOR, wall, side = 1, seed, lit = ['#ffcf74', '#8ad8e0'], glow = 0.18, cell = [11, 14], pane = [6, 8], floors = 0 }) {
  const roll = dice(seed)
  for (let y = Math.max(0, top); y <= base; y++) for (let x = x0; x <= x1; x++) {
    const across = side > 0 ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0)
    cv.set(x, y, shade(wall, 0.12 + across * 0.5 + (y - top) / (base - top + 1) * 0.16, x, y))
  }
  // 屋上の縁と、角。
  if (top >= 0) { cv.rect(x0 - 2, top - 3, x1 + 2, top - 1, wall.at(-1)); cv.rect(x0 - 2, top, x1 + 2, top, wall[0]) }
  const corner = side > 0 ? x1 : x0
  for (let y = Math.max(0, top); y <= base; y++) if (y % 9 !== 0) cv.set(corner, y, wall.at(-1))
  const [cw, ch] = cell, [pw, ph] = pane
  for (let y = Math.max(2, top + 7); y + ph < base - floors; y += ch) {
    // 階の境目。
    for (let x = x0; x <= x1; x++) if ((x + y) % 7) cv.set(x, y + ph + 3, wall[0])
    for (let x = x0 + 5; x + pw < x1 - 2; x += cw) {
      const on = roll() < glow
      const color = lit[Math.floor(roll() * lit.length)]
      cv.rect(x - 1, y - 1, x + pw, y + ph, wall[0])
      for (let yy = y; yy < y + ph; yy++) for (let xx = x; xx < x + pw; xx++) {
        cv.set(xx, yy, on ? (yy - y < 2 ? '#fff2c8' : color) : (xx - x + yy - y) === 3 ? '#4a4c86' : '#17152f')
      }
      // 割れた窓・垂れた桟。
      if (!on && roll() < 0.3) cv.line(x, y + ph - 1, x + pw - 1, y + 1, '#33346a')
      if (roll() < 0.12) { cv.rect(x - 2, y + ph + 1, x + pw + 1, y + ph + 5, wall.at(-1)); cv.rect(x - 1, y + ph + 2, x + pw, y + ph + 4, '#1c1a34') }
    }
  }
}

/** 縦長のネオンの看板（字の代わりに、意味の無い印を並べる）。 */
function sign(cv, x, y, width, height, tone, seed, { dead = false } = {}) {
  const [deep, mid, bright, white] = NEON[tone]
  const roll = dice(seed)
  cv.rect(x - 2, y - 2, x + width + 1, y + height + 1, '#0c0a1c')
  cv.rect(x - 1, y - 1, x + width, y + height, dead ? '#2a2744' : mid)
  cv.rect(x, y, x + width - 1, y + height - 1, dead ? '#141228' : deep)
  const step = width + 1
  for (let yy = y + 3; yy + width - 4 < y + height; yy += step) {
    const color = dead ? '#3a3760' : roll() < 0.2 ? mid : bright
    const kind = Math.floor(roll() * 4)
    const [a, b, c, d] = [x + 2, yy, x + width - 3, yy + width - 5]
    if (kind === 0) { cv.rect(a, b, c, b, color); cv.rect(a, d, c, d, color); cv.rect((a + c) >> 1, b, (a + c) >> 1, d, color) }
    else if (kind === 1) { cv.line(a, d, (a + c) >> 1, b, color); cv.line((a + c) >> 1, b, c, d, color) }
    else if (kind === 2) { cv.rect(a, b, a, d, color); cv.rect(c, b, c, d, color); cv.rect(a, (b + d) >> 1, c, (b + d) >> 1, color) }
    else { cv.rect(a, b, c, b, color); cv.rect(c, b, c, d, color); cv.rect(a, d, c, d, color); cv.rect(a, b, a, d, color) }
    if (!dead && color === bright) cv.set(a, b, white)
  }
  // 壁へのにじみ。
  if (!dead) for (let yy = y - 8; yy < y + height + 8; yy++) for (let xx = x - 10; xx < x + width + 10; xx++) {
    if (xx >= x - 2 && xx <= x + width + 1 && yy >= y - 2 && yy <= y + height + 1) continue
    const far = Math.max(x - 2 - xx, xx - x - width - 1, 0) + Math.max(y - 2 - yy, yy - y - height - 1, 0)
    if (bayer(xx, yy) > 0.55 + far * 0.05) cv.set(xx, yy, deep)
  }
}

/** 横に渡した電線（たるむ）。 */
function wire(cv, x0, y0, x1, y1, sag, color = '#0c0a1a') {
  let before = null
  for (let i = 0; i <= 40; i++) {
    const t = i / 40
    const at = [Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag)]
    if (before) cv.line(...before, ...at, color)
    before = at
  }
}

/** 広告の画面の空き枠（消えた画面。広告は、ここへ重ねる）。 */
function screen(cv, [x, y, width, height], { frame = 4, bulbs = false } = {}) {
  cv.rect(x - frame - 1, y - frame - 1, x + width + frame, y + height + frame, '#0a0818')
  cv.rect(x - frame, y - frame, x + width + frame - 1, y + height + frame - 1, '#3c3a62')
  cv.rect(x - frame, y - frame, x + width + frame - 1, y - frame, '#7a78a8')
  cv.rect(x - frame, y - frame, x - frame, y + height + frame - 1, '#5c5a88')
  cv.rect(x - 1, y - 1, x + width, y + height, '#0a0818')
  for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) cv.set(xx, yy, yy % 3 === 0 ? '#100e24' : (xx + yy) % 23 === 0 ? '#2a2650' : '#19163a')
  if (!bulbs) return
  for (let xx = x - 1; xx < x + width; xx += 7) for (const yy of [y - 3, y + height + 1]) { cv.rect(xx, yy, xx + 1, yy + 1, '#ffb83c'); cv.set(xx, yy, '#fff0b4') }
  for (let yy = y + 5; yy < y + height; yy += 7) for (const xx of [x - 3, x + width + 1]) { cv.rect(xx, yy, xx + 1, yy + 1, '#ffb83c'); cv.set(xx, yy, '#fff0b4') }
}

/** 濡れた路面: 上の景色を、にじませて逆さに映す。base = 路面の色の段。 */
function floor(cv, base, { seed, gloss = 0.5, lines }) {
  const pixel = (x, y) => {
    const i = (y * W + clamp(x, 0, W - 1)) * 4
    return [cv.img.data[i], cv.img.data[i + 1], cv.img.data[i + 2]]
  }
  const roll = dice(seed)
  const grain = Array.from({ length: W * (H - FLOOR) }, () => roll())
  const puddle = (x, y) => Math.sin(x * 0.021 + y * 0.11) + Math.sin(x * 0.047 - y * 0.07 + 2) * 0.7 + Math.sin(x * 0.009 + y * 0.19 + 4) * 0.6
  const made = []
  for (let y = FLOOR; y < H; y++) for (let x = 0; x < W; x++) {
    const deep = (y - FLOOR) / (H - FLOOR)
    // 奥ほど明るく、手前は暗い。粒は、奥ほど細かい。
    const speck = grain[(Math.floor((y - FLOOR) / 2) * W + Math.floor(x / 3)) % grain.length]
    const ground = hex(shade(base, 0.86 - deep * 0.8 + (speck - 0.5) * 0.2, x, y))
    const wet = clamp((puddle(x, y) + 0.5) * 0.55) * gloss * (1 - deep * 0.72)
    const wave = Math.round(Math.sin(y * 0.55 + x * 0.02) * (1 + deep * 1.6))
    const from = pixel(x + wave, clamp(Math.round(FLOOR - 2 - (y - FLOOR) * 1.02), 0, FLOOR - 1))
    const step = Math.floor(wet * 5 + bayer(x, y)) / 5
    made.push([x, y, ground.slice(0, 3).map((value, k) => Math.round(value * (1 - step) + from[k] * step))])
  }
  for (const [x, y, [r, g, b]] of made) cv.img.data.set([r, g, b, 255], (y * W + x) * 4)
  // 壁との境目: 縁石と、その影。
  for (let x = 0; x < W; x++) {
    cv.set(x, FLOOR - 1, x % 26 === 0 ? base[1] : base.at(-1))
    cv.set(x, FLOOR, x % 26 === 0 ? base[0] : base[2])
    cv.set(x, FLOOR + 1, base[0])
  }
  lines?.()
}

/** 奥行きのある路面の線（消える点へ向かう）。 */
function rays(cv, at, xs, color, skip = 0) {
  for (const x of xs) for (const [px, py] of linePoints(at[0], at[1], x, H - 1)) {
    if (py > FLOOR + 1 && (skip === 0 || Math.floor((py - FLOOR) ** 0.72) % skip !== 0)) cv.set(px, py, color)
  }
}

function save(name, cv) {
  quantize(cv.img, 96)
  writePng(path.join(OUT, `${name}.png`), cv.img, { palette: true })
  console.log(`${name}: ${cv.colors()} 色`)
}

const NIGHT = ['#0a0a20', '#110f2e', '#1a1440', '#281a54', '#3a2068', '#54287a', '#743286', '#98408c']
const WALL_A = ['#0e0c22', '#17142f', '#201c40', '#2b2652', '#393264']
const WALL_B = ['#120c20', '#1e132f', '#2c1a40', '#3c2350', '#503062']
const WALL_C = ['#0b1024', '#111a34', '#182644', '#213454', '#2f4868']
const ROAD = ['#0b0a18', '#121124', '#1a1930', '#24223e', '#302d4e', '#403b60']

// ---------------------------------------------------------------- 通常: 裏通り
{
  const cv = new Canvas(W, H)
  sky(cv, NIGHT, { seed: 11, stars: 46 })
  skyline(cv, { from: 170, to: 470, low: 112, high: 78, face: ['#2c1c58', '#3d2670'], lit: ['#c878b0', '#7cc4d8'], seed: 21, density: 0.12 })
  skyline(cv, { from: 200, to: 440, low: 142, high: 116, face: ['#1c1440', '#2a1c56'], lit: ['#ffb870', '#e46aa8', '#58c8d8'], seed: 22, density: 0.2 })
  // 奥の広告塔（小さい画面の空き枠）。
  cv.rect(303, 52, 338, 150, '#17122f'); cv.rect(303, 52, 304, 150, '#3a2c62'); cv.rect(337, 52, 338, 150, '#0d0a20')
  for (let y = 102; y < 148; y += 6) for (let x = 308; x < 334; x += 5) cv.rect(x, y, x + 2, y + 2, (x * 7 + y) % 11 < 3 ? '#ffb870' : '#2a2150')
  cv.line(320, 34, 320, 52, '#2a2150'); cv.set(320, 33, '#ff4a50'); cv.set(320, 34, '#ff4a50')
  screen(cv, SCREENS.neon_alley, { frame: 2 })
  // 左右の店の並び。奥から手前へ。
  tower(cv, { x0: 196, x1: 252, top: 72, wall: WALL_C, side: 1, seed: 31, glow: 0.3, cell: [9, 12], pane: [5, 6], floors: 26 })
  tower(cv, { x0: 388, x1: 446, top: 64, wall: WALL_B, side: -1, seed: 32, glow: 0.28, cell: [9, 12], pane: [5, 6], floors: 26 })
  tower(cv, { x0: 98, x1: 200, top: 30, wall: WALL_B, side: 1, seed: 33, glow: 0.2, floors: 40 })
  tower(cv, { x0: 440, x1: 552, top: 22, wall: WALL_A, side: -1, seed: 34, glow: 0.2, floors: 40 })
  tower(cv, { x0: -8, x1: 102, top: -10, wall: WALL_A, side: 1, seed: 35, glow: 0.14, cell: [16, 20], pane: [9, 11], floors: 52 })
  tower(cv, { x0: 548, x1: 648, top: -10, wall: WALL_C, side: -1, seed: 36, glow: 0.14, cell: [16, 20], pane: [9, 11], floors: 52 })
  // 1 階の店: 下りたシャッターと、破れたひさし。
  const shop = (x0, x1, top, tone, seed, open) => {
    const [deep, mid, bright] = NEON[tone]
    cv.rect(x0, top, x1, FLOOR - 1, '#0c0a1a')
    for (let y = top + 9; y < FLOOR - 1; y++) for (let x = x0 + 3; x <= x1 - 3; x++) cv.set(x, y, open ? shade([deep, mid, bright], 0.75 - (y - top) / (FLOOR - top) * 0.7, x, y) : y % 4 === 0 ? '#131128' : (x - x0) % 31 === 0 ? '#1c1a38' : '#2c2a4c')
    const roll = dice(seed)
    for (let x = x0 - 2; x <= x1 + 2; x++) {
      const drop = 7 + (roll() < 0.12 ? 3 : 0) + (Math.floor(x / 6) % 2)
      for (let y = top; y < top + drop; y++) cv.set(x, y, Math.floor(x / 6) % 2 ? mid : deep)
      cv.set(x, top, bright)
    }
    if (open) { // 店の中の棚の影。
      for (let y = top + 18; y < FLOOR - 4; y += 11) { cv.rect(x0 + 8, y, x1 - 8, y + 1, deep); for (let x = x0 + 10; x < x1 - 10; x += 6) cv.rect(x, y - 5, x + 2, y - 1, roll() < 0.6 ? '#1a1230' : deep) }
    }
  }
  shop(6, 92, 138, 'pink', 41, false)
  shop(108, 192, 148, 'gold', 42, true)
  shop(204, 246, 162, 'cyan', 43, false)
  shop(394, 438, 162, 'violet', 44, true)
  shop(450, 540, 148, 'red', 45, false)
  shop(556, 636, 138, 'cyan', 46, true)
  sign(cv, 104, 44, 13, 82, 'pink', 51)
  sign(cv, 206, 84, 9, 54, 'gold', 52)
  sign(cv, 426, 78, 9, 58, 'cyan', 53)
  sign(cv, 532, 36, 13, 86, 'violet', 54)
  sign(cv, 80, 20, 15, 70, 'cyan', 55, { dead: true })
  sign(cv, 556, 14, 15, 84, 'red', 56)
  for (const [x0, y0, x1, y1, sag] of [[100, 34, 548, 28, 22], [100, 42, 442, 60, 16], [198, 70, 552, 40, 14], [0, 18, 200, 66, 12], [446, 74, 640, 22, 12]]) wire(cv, x0, y0, x1, y1, sag)
  floor(cv, ROAD, {
    seed: 61, gloss: 0.62,
    lines: () => { rays(cv, [320, 150], [-420, 1060], '#1a1930'); rays(cv, [320, 150], [318, 322], '#5a5478', 3) },
  })
  save('neon_alley', cv)
}

// ---------------------------------------------------------------- 強敵: 大きな交差点。右端のビルに広告の画面
{
  const cv = new Canvas(W, H)
  sky(cv, ['#080c1e', '#0c142c', '#121e3e', '#1c2a52', '#2c3464', '#463e74', '#6a4880', '#985486'], { seed: 12, stars: 30, moon: [214, 46, 17] })
  skyline(cv, { from: 0, to: 520, low: 120, high: 70, face: ['#1e2450', '#2c3266'], lit: ['#8cb8e0', '#e08ab4'], seed: 23, density: 0.1 })
  skyline(cv, { from: 60, to: 500, low: 146, high: 108, face: ['#141a3a', '#20264c'], lit: ['#ffb870', '#58c8d8'], seed: 24, density: 0.18 })
  tower(cv, { x0: -10, x1: 74, top: 8, wall: WALL_C, side: 1, seed: 71, glow: 0.16, cell: [14, 18], pane: [8, 10], floors: 30 })
  tower(cv, { x0: 396, x1: 482, top: 52, wall: WALL_B, side: -1, seed: 72, glow: 0.24, floors: 20 })
  // 高架の道路。柱と、下の灯り。
  cv.rect(0, 96, 404, 100, '#4a4a78'); cv.rect(0, 101, 404, 114, '#1c1c3a'); cv.rect(0, 115, 404, 117, '#0c0b1c')
  for (let x = 6; x < 404; x += 14) { cv.rect(x, 90, x + 1, 95, '#3a3a64'); cv.set(x, 104, '#34345c') }
  cv.rect(0, 90, 404, 90, '#54548a')
  for (const x of [96, 220, 344]) {
    for (let y = 118; y < FLOOR; y++) for (let xx = x; xx < x + 20; xx++) cv.set(xx, y, shade(['#0e0d20', '#191832', '#262548', '#363560'], 1 - (xx - x) / 20, xx, y))
    cv.rect(x - 5, 114, x + 24, 119, '#2a2950'); cv.rect(x - 5, 114, x + 24, 114, '#4a4a78')
    for (let y = 150; y < 162; y++) for (let xx = x; xx < x + 20; xx++) cv.set(xx, y, Math.floor((xx + y) / 5) % 2 ? '#b06a1c' : '#17142a')
  }
  for (const x of [158, 282]) { cv.rect(x, 118, x + 14, 119, '#d2fffa'); for (let y = 120; y < FLOOR; y++) for (let xx = x - (y - 118) / 3; xx < x + 14 + (y - 118) / 3; xx++) if (bayer(Math.floor(xx), y) > 0.58 + (y - 118) / 190) cv.set(Math.floor(xx), y, '#2c5c7c') }
  // 倒れかけた信号機。
  const signal = (x, lean, on) => {
    cv.line(x, FLOOR - 1, x + lean, 106, '#0a0918'); cv.line(x + 1, FLOOR - 1, x + lean + 1, 106, '#3a3a64'); cv.line(x + lean, 106, x + lean + 34, 104, '#3a3a64')
    cv.rect(x + lean + 26, 100, x + lean + 50, 110, '#0a0918'); cv.rect(x + lean + 27, 101, x + lean + 49, 109, '#1c1b34')
    ;['#2a5a4c', '#5a4a24', '#ff4a50'].forEach((color, index) => { const cx = x + lean + 30 + index * 7; cv.rect(cx, 103, cx + 3, 106, index === 2 && !on ? '#4c1020' : color); if (index === 2 && on) cv.set(cx, 103, '#ffc8b8') })
  }
  signal(412, -8, true)
  signal(60, 6, false)
  // 右端のビル: 上は大きな広告の画面、下は入口。
  tower(cv, { x0: 484, x1: 650, top: -12, wall: WALL_A, side: -1, seed: 73, glow: 0.1, cell: [15, 18], pane: [8, 10], floors: 44 })
  cv.rect(500, 0, 636, 150, '#141230')
  for (let y = 0; y <= 150; y += 10) cv.rect(500, y, 636, y, '#1f1c42')
  for (const x of [506, 630]) { cv.rect(x, 0, x + 2, FLOOR - 1, '#34315c'); cv.rect(x, 0, x, FLOOR - 1, '#54518a') }
  screen(cv, SCREENS.billboard_crossing, { frame: 5, bulbs: true })
  cv.rect(514, 152, 624, FLOOR - 1, '#0a0918')
  for (let x = 518; x < 622; x += 26) { for (let y = 158; y < FLOOR - 1; y++) for (let xx = x; xx < x + 22; xx++) cv.set(xx, y, shade(['#1a1436', '#33205a', '#5a2a78', '#b02a78'], 0.9 - (y - 158) / 30, xx, y)); cv.line(x, FLOOR - 2, x + 21, 160, '#7c3484') }
  cv.rect(510, 150, 628, 153, '#b02a78'); cv.rect(510, 150, 628, 150, '#ff4fa8')
  sign(cv, 488, 30, 11, 92, 'cyan', 81, { dead: true })
  sign(cv, 24, 26, 13, 58, 'violet', 82)
  sign(cv, 462, 72, 10, 62, 'gold', 83)
  for (const [x0, y0, x1, y1, sag] of [[74, 20, 484, 40, 26], [74, 30, 400, 58, 16]]) wire(cv, x0, y0, x1, y1, sag)
  floor(cv, ['#0a0b18', '#101224', '#181a32', '#212442', '#2c3054', '#3c4068'], {
    seed: 62, gloss: 0.6,
    lines: () => {
      // 横断歩道（消えかけ）。
      for (let y = FLOOR + 6; y < FLOOR + 34; y++) {
        const near = (y - FLOOR) / 28
        for (let k = -8; k <= 8; k++) for (let x = Math.round(300 + k * (30 + near * 14) - 8 - near * 4); x < 300 + k * (30 + near * 14) + 8 + near * 4; x++) {
          if (bayer(x, y) > 0.34 && Math.sin(x * 0.4 + y * 1.7) > -0.5) cv.set(x, y, near > 0.5 ? '#6c6c94' : '#54547c')
        }
      }
      rays(cv, [300, 140], [-700, 1300], '#3c4068', 4)
    },
  })
  save('billboard_crossing', cv)
}

// ---------------------------------------------------------------- ボス: 管制塔の前の広場（広告の画面は無い）
{
  const cv = new Canvas(W, H)
  sky(cv, ['#06080f', '#081220', '#0b1e30', '#103042', '#184654', '#266064', '#40806e', '#6ca47c'], { seed: 13, stars: 18 })
  skyline(cv, { from: 0, to: W, low: 132, high: 96, face: ['#0e2434', '#163446'], lit: ['#78d8c0', '#c8e0a0'], seed: 25, density: 0.07 })
  const steel = ['#070b14', '#0d1522', '#152232', '#203448', '#304c62', '#4a6c80']
  // 中央の管制塔: 上へ行くほど細い。目のような輪の灯り。
  for (let y = 0; y < FLOOR; y++) {
    const half = Math.round(44 + (y / FLOOR) ** 2.2 * 66)
    for (let x = 320 - half; x <= 320 + half; x++) {
      const across = Math.abs(x - 312) / half
      cv.set(x, y, y % 22 === 0 ? steel[0] : shade(steel, 0.86 - across * 0.78, x, y))
    }
    cv.set(320 - half, y, steel[5]); cv.set(320 + half, y, steel[0])
    for (const rib of [-0.62, -0.3, 0.3, 0.62]) { const x = Math.round(320 + half * rib); cv.set(x, y, steel[0]); cv.set(x + 1, y, steel[4]) }
  }
  const eye = (cx, cy, r) => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const far = Math.hypot(x, y)
      if (far > r) continue
      const ring = far > r - 3 ? steel[5] : far > r - 5 ? steel[0] : far > r - 9 ? shade(['#0e3f58', '#1a86a0', '#3fe0e8'], 0.9 - Math.abs(y) / r * 0.5, x, y) : far > r - 13 ? steel[1] : far > 9 ? ((Math.floor((Math.atan2(y, x) + Math.PI) / (Math.PI / 12)) % 2) ? steel[2] : steel[1]) : far > 6 ? '#1a86a0' : shade(['#3fe0e8', '#d2fffa', '#ffffff'], 1 - far / 6, x, y)
      cv.set(cx + x, cy + y, ring)
    }
  }
  eye(320, 58, 34)
  // 塔の足元の門。
  for (let y = 116; y < FLOOR; y++) for (let x = 274; x <= 366; x++) {
    const cut = Math.max(0, 128 - y)
    if (x < 274 + cut || x > 366 - cut) continue
    const edge = x < 280 + cut || x > 360 - cut || y < 121
    cv.set(x, y, edge ? steel[y < 118 ? 5 : 3] : x === 320 || x === 319 ? '#3fe0e8' : (y - 121) % 13 === 0 ? steel[0] : shade(steel, 0.42 - Math.abs(x - 320) / 130, x, y))
  }
  // 左右の発電の柱（上に輪が重なる）と、そこから塔へ渡る太い線。
  const pylon = (cx, top, scale) => {
    const w = Math.round(9 * scale)
    for (let y = top; y < FLOOR; y++) for (let x = cx - w; x <= cx + w; x++) cv.set(x, y, shade(steel, 0.72 - (x - cx + w) / (2 * w) * 0.62, x, y))
    for (let k = 0; k < 5; k++) {
      const y = top + Math.round((6 + k * 9) * scale), half = Math.round((17 + (k % 2) * 4) * scale)
      for (let yy = y; yy < y + Math.round(5 * scale); yy++) for (let x = cx - half; x <= cx + half; x++) cv.set(x, yy, shade(['#3a2412', '#7a4a1e', '#c8863a', '#ffd48a'], 0.95 - (x - cx + half) / (2 * half) * 0.8 - (yy - y) * 0.08, x, yy))
    }
    cv.rect(cx - 3, top - 7, cx + 3, top - 1, '#1a86a0'); cv.rect(cx - 2, top - 6, cx + 1, top - 2, '#d2fffa')
    cv.rect(cx - w - 8, FLOOR - 14, cx + w + 8, FLOOR - 1, steel[2]); cv.rect(cx - w - 8, FLOOR - 14, cx + w + 8, FLOOR - 14, steel[5])
    for (let x = cx - w - 6; x < cx + w + 6; x++) for (let y = FLOOR - 10; y < FLOOR - 5; y++) cv.set(x, y, Math.floor((x + y) / 5) % 2 ? '#b08a2c' : '#14141e')
  }
  for (const [x0, y0, x1, y1, sag] of [[60, 36, 278, 40, 30], [580, 36, 362, 40, 30], [166, 74, 276, 60, 22], [474, 74, 364, 60, 22]]) for (const off of [0, 1, 4]) wire(cv, x0, y0 + off, x1, y1 + off, sag, off === 1 ? '#2a4658' : '#060a12')
  pylon(166, 82, 0.8); pylon(474, 82, 0.8); pylon(60, 44, 1.25); pylon(580, 44, 1.25)
  // 低い壁と、足元の灯り。
  for (let y = 164; y < FLOOR; y++) for (let x = 0; x < W; x++) {
    if ((x > 214 && x < 426) || Math.abs(x - 60) < 22 || Math.abs(x - 580) < 22 || Math.abs(x - 166) < 17 || Math.abs(x - 474) < 17) continue
    cv.set(x, y, y === 164 ? steel[5] : y === 165 ? steel[4] : x % 40 === 0 ? steel[0] : shade(steel, 0.4 - (y - 164) / 90, x, y))
    if (x % 40 > 16 && x % 40 < 25 && y > 171 && y < 175) cv.set(x, y, y === 172 ? '#d2fffa' : '#3fe0e8')
  }
  floor(cv, ['#070b12', '#0c121c', '#121c28', '#1a2836', '#243846', '#324c58'], {
    seed: 63, gloss: 0.5,
    lines: () => {
      // 広場の敷石: 塔を中心にした輪と、放射の目地。
      for (let y = FLOOR + 2; y < H; y++) for (let x = 0; x < W; x++) {
        const far = Math.hypot((x - 320) / 3.4, y - FLOOR + 6)
        if (Math.abs(far % 34 - 17) < 0.55) cv.set(x, y, far < 54 ? '#1a6a78' : '#0a1018')
      }
      rays(cv, [320, 168], [-900, -340, 20, 620, 980, 1540], '#0a1018')
    },
  })
  save('control_plaza', cv)
}
