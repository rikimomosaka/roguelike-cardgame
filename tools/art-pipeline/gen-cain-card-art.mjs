#!/usr/bin/env node
// 断絶鎌魔カインのカードイラスト（仮の絵、2026-12-06）を作る。
// PixelLab の残り回数が無かったので、背景はコードで描き、題材はキャラの原画（art-work/reaper/、git 管理外）から切り出して重ねる。
//   node tools/art-pipeline/gen-cain-card-art.mjs [id...] && node tools/art-pipeline/build-assets.mjs cards/art
// 専用・初期デッキのカードはキャラを描く。共有のカードとカースはキャラを描かず、題材（刃・鎖・墓標）だけにする。
// 原画: C1 = concept_01（頭身の高い全身）、C2 = concept_02（3.5 頭身。戦闘の絵の元）。切り出しは原画の座標（x, y, 幅）。高さは 106:80 で決まる。
import fs from 'node:fs'
import path from 'node:path'
import { readPng, writePng, createImage } from './png.mjs'

const W = 106, H = 80
const OUT = 'art/source/cards/art'
const SRC = {
  C1: () => readPng('art-work/reaper/work/keyed_01.png'),
  C2: () => readPng('art-work/reaper/work/keyed.png'),
}
const cache = {}
const source = (k) => (cache[k] ??= SRC[k]())

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
/** 決まった乱数（カードごとに同じ絵になる）。 */
function rng(seed) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

/** 背景。sky = 上から下の色、glow = 題材の後ろの光、moon = 月、ground = 地面の影、specks = 火の粉・星。 */
function backdrop(spec, seed) {
  const img = createImage(W, H)
  const r = rng(seed)
  const top = hex(spec.sky[0]), mid = hex(spec.sky[1]), bottom = hex(spec.sky[2])
  const glow = spec.glow ? { c: hex(spec.glow.color), x: spec.glow.x ?? 53, y: spec.glow.y ?? 40, r: spec.glow.r ?? 44 } : null
  const moon = spec.moon ? { c: hex(spec.moon.color), x: spec.moon.x, y: spec.moon.y, r: spec.moon.r } : null
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) img.data.set([clamp(c[0]), clamp(c[1]), clamp(c[2]), 255], (y * W + x) * 4) }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = y / (H - 1)
    let c = t < 0.55 ? mix(top, mid, t / 0.55) : mix(mid, bottom, (t - 0.55) / 0.45)
    if (glow) {
      const d = Math.hypot(x - glow.x, (y - glow.y) * 1.15) / glow.r
      if (d < 1) c = mix(c, glow.c, (1 - d) ** 1.6 * 0.75)
    }
    if (moon) {
      const d = Math.hypot(x - moon.x, y - moon.y)
      if (d < moon.r) c = mix(moon.c, mix(moon.c, [255, 255, 255], 0.35), Math.max(0, 1 - d / moon.r) * 0.6)
      else if (d < moon.r * 2.2) c = mix(c, moon.c, (1 - (d - moon.r) / (moon.r * 1.2)) * 0.28)
    }
    // 段のついた色にする（ドット絵らしく）。
    const band = 10
    c = c.map(v => Math.round(v / band) * band)
    set(x, y, c)
  }
  // 霧の帯。
  for (const f of spec.fog ?? []) {
    const fc = hex(f.color)
    for (let x = 0; x < W; x++) {
      const yy = f.y + Math.round(Math.sin((x + seed % 17) / f.wave) * f.amp)
      for (let k = 0; k < f.h; k++) {
        const y = yy + k
        if (y < 0 || y >= H) continue
        const o = (y * W + x) * 4
        const a = f.alpha * (1 - Math.abs(k - f.h / 2) / (f.h / 2 + 0.5))
        set(x, y, mix([img.data[o], img.data[o + 1], img.data[o + 2]], fc, a))
      }
    }
  }
  // 地面の影（でこぼこの稜線）。
  if (spec.ground) {
    const gc = hex(spec.ground.color)
    let h = spec.ground.y
    for (let x = 0; x < W; x++) {
      h += Math.round((r() - 0.5) * 2 * (spec.ground.rough ?? 1))
      h = Math.max(spec.ground.y - 4, Math.min(spec.ground.y + 4, h))
      for (let y = h; y < H; y++) set(x, y, mix(gc, [0, 0, 0], (y - h) / (H - h + 1) * 0.5))
    }
  }
  // 火の粉・星。
  if (spec.specks) {
    const sc = hex(spec.specks.color)
    for (let i = 0; i < spec.specks.count; i++) {
      const x = Math.floor(r() * W), y = Math.floor(r() * (spec.specks.maxY ?? H))
      set(x, y, mix(sc, [255, 255, 255], r() * 0.3))
      if (r() < 0.25) set(x, y - 1, mix(sc, [0, 0, 0], 0.35))
    }
  }
  return { img, set, r }
}

/** 原画の切り出しを 106×80 に縮めて重ねる。erase = 消す矩形（原画の座標）。tint = 色を寄せる。 */
function pasteCrop(img, key, crop, opt = {}) {
  const src = source(key)
  const s = crop.w / W
  const erase = opt.erase ?? []
  const erased = (x, y) => erase.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)
  const mask = new Uint8Array(W * H)
  const color = new Float32Array(W * H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = opt.flip ? W - 1 - x : x
    const sx0 = crop.x + fx * s, sy0 = crop.y + y * s
    let rr = 0, g = 0, b = 0, al = 0, n = 0
    for (let sy = Math.floor(sy0); sy < Math.ceil(sy0 + s); sy++) for (let sx = Math.floor(sx0); sx < Math.ceil(sx0 + s); sx++) {
      n++
      if (sx < 0 || sy < 0 || sx >= src.width || sy >= src.height || erased(sx, sy)) continue
      const i = (sy * src.width + sx) * 4
      const a = src.data[i + 3] / 255
      rr += src.data[i] * a; g += src.data[i + 1] * a; b += src.data[i + 2] * a; al += a
    }
    if (!n || al / n < 0.5) continue
    const o = y * W + x
    mask[o] = 1
    color.set([rr / al, g / al, b / al], o * 3)
  }
  const dx = opt.dx ?? 0, dy = opt.dy ?? 0
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) img.data.set([clamp(c[0]), clamp(c[1]), clamp(c[2]), 255], (y * W + x) * 4) }
  // 暗い題材が暗い背景に沈まないよう、外側に 1 ドットの濃い縁を先に描く。
  const edge = hex(opt.edge ?? '#0a060a')
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (mask[y * W + x]) continue
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ax, ay]) => {
      const X = x + ax, Y = y + ay
      return X >= 0 && Y >= 0 && X < W && Y < H && mask[Y * W + X]
    })
    if (near) put(x + dx, y + dy, edge)
  }
  const tint = opt.tint ? hex(opt.tint.color) : null
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y * W + x
    if (!mask[o]) continue
    let c = [color[o * 3], color[o * 3 + 1], color[o * 3 + 2]]
    // 少し明るく・くっきりさせる（縮めると黒い服がつぶれるので）。
    c = c.map(v => (v - 20) * (opt.contrast ?? 1.25) + 20 + (opt.lift ?? 14))
    if (tint) c = mix(c, tint, opt.tint.amount)
    put(x + dx, y + dy, c)
  }
}

// ---- 背景の型 ----
const BG = {
  bloodMoon: { sky: ['#1a0810', '#4a1220', '#1c0a12'], moon: { color: '#d8402c', x: 78, y: 22, r: 13 }, fog: [{ y: 58, h: 9, amp: 2, wave: 9, color: '#6a2030', alpha: 0.5 }], ground: { y: 70, color: '#10070c' }, specks: { color: '#ff7a50', count: 14 } },
  paleMoon: { sky: ['#0c0e1c', '#262c48', '#141422'], moon: { color: '#cfd8ee', x: 26, y: 20, r: 11 }, fog: [{ y: 60, h: 10, amp: 2, wave: 11, color: '#5a6088', alpha: 0.45 }], ground: { y: 71, color: '#0a0a14' }, specks: { color: '#cfd8ff', count: 16, maxY: 40 } },
  crimsonMist: { sky: ['#2a0c14', '#7a1c28', '#2a0c14'], glow: { color: '#e0503c', x: 53, y: 38, r: 46 }, fog: [{ y: 20, h: 8, amp: 3, wave: 13, color: '#a03040', alpha: 0.35 }, { y: 62, h: 12, amp: 2, wave: 8, color: '#40101c', alpha: 0.6 }], specks: { color: '#ffb080', count: 18 } },
  ashGray: { sky: ['#1c1a22', '#4a4654', '#201e26'], glow: { color: '#9a94a8', x: 53, y: 36, r: 44 }, fog: [{ y: 56, h: 12, amp: 3, wave: 10, color: '#6c6878', alpha: 0.5 }], ground: { y: 72, color: '#0e0c12' }, specks: { color: '#d8d4e0', count: 10 } },
  violetDusk: { sky: ['#140a20', '#3c1c50', '#180c22'], glow: { color: '#8a4ab0', x: 53, y: 40, r: 42 }, fog: [{ y: 60, h: 10, amp: 2, wave: 9, color: '#5a3078', alpha: 0.5 }], ground: { y: 71, color: '#0c0612' }, specks: { color: '#e0b0ff', count: 14 } },
  emberDark: { sky: ['#0e0808', '#2e1410', '#3c1a10'], glow: { color: '#c05a28', x: 53, y: 66, r: 50 }, ground: { y: 72, color: '#0a0606' }, specks: { color: '#ffa040', count: 26 } },
  netherGreen: { sky: ['#06100e', '#123a34', '#081412'], glow: { color: '#3ab090', x: 53, y: 44, r: 40 }, fog: [{ y: 58, h: 12, amp: 3, wave: 9, color: '#1e6a5a', alpha: 0.5 }], ground: { y: 72, color: '#040a08' }, specks: { color: '#a0ffe0', count: 16 } },
  executionDawn: { sky: ['#1a1018', '#5a2a2a', '#c0603a'], glow: { color: '#ffb060', x: 53, y: 74, r: 46 }, ground: { y: 72, color: '#120a0c' }, specks: { color: '#ffd090', count: 8, maxY: 40 } },
  whiteVoid: { sky: ['#3a3440', '#8a8290', '#3a3440'], glow: { color: '#f0e8e0', x: 53, y: 40, r: 40 }, specks: { color: '#ffffff', count: 8 } },
}

// ---- コードで描く題材 ----
/** 墓標（石の板と十字）。 */
function tombstone(bg, cx, baseY, w, h, stone = '#6a6878') {
  const c = hex(stone)
  for (let y = 0; y < h; y++) for (let x = -Math.floor(w / 2); x <= Math.floor(w / 2); x++) {
    const round = y < w / 2 ? Math.hypot(x, y - w / 2) > w / 2 + 0.3 : false
    if (round) continue
    const edge = Math.abs(x) === Math.floor(w / 2) || y === 0 || (y < w / 2 && Math.hypot(x, y - w / 2) > w / 2 - 0.9)
    const shade = x < 0 ? 0.12 : -0.18
    bg.set(cx + x, baseY - h + y, edge ? [14, 10, 16] : mix(c, x < 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(shade) + (y / h) * 0.15))
  }
  // 十字の彫り。
  const cy = baseY - h + Math.floor(h * 0.4)
  for (let k = -Math.floor(h * 0.2); k <= Math.floor(h * 0.25); k++) bg.set(cx, cy + k, [26, 18, 28])
  for (let k = -Math.floor(w * 0.22); k <= Math.floor(w * 0.22); k++) bg.set(cx + k, cy - Math.floor(h * 0.06), [26, 18, 28])
}
/** 木の十字（遠くの墓）。 */
function cross(bg, cx, baseY, h, color = '#0c080e') {
  const c = hex(color)
  for (let y = 0; y < h; y++) bg.set(cx, baseY - y, c)
  const arm = Math.max(1, Math.round(h * 0.3))
  for (let x = -arm; x <= arm; x++) bg.set(cx + x, baseY - Math.round(h * 0.68), c)
}
/** 斜めに走る切れ目の光（断絶）。 */
function slash(bg, x0, y0, x1, y1, color = '#ff5a5a') {
  const c = hex(color)
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t)
    const thick = Math.sin(t * Math.PI) > 0.45 ? 1 : 0
    bg.set(x, y, mix(c, [255, 255, 255], 0.55))
    bg.set(x, y - 1, c)
    if (thick) { bg.set(x, y + 1, c); bg.set(x, y - 2, mix(c, [0, 0, 0], 0.4)) }
  }
}

// ---- カードごとの構図 ----
const CARDS = {
  // 初期デッキ（キャラを描く）
  striker_basic_beheading: { bg: 'bloodMoon', crop: ['C1', { x: 170, y: 0, w: 850 }] },
  striker_basic_reaping_sweep: { bg: 'emberDark', crop: ['C2', { x: 96, y: 270, w: 890 }] },
  striker_basic_blade_of_guilt: { bg: 'crimsonMist', crop: ['C2', { x: 260, y: 520, w: 560 }] },
  striker_basic_grudge_veil: { bg: 'violetDusk', crop: ['C1', { x: 250, y: 300, w: 620 }] },
  striker_basic_deathly_stance: { bg: 'paleMoon', crop: ['C2', { x: 120, y: 760, w: 880 }] },
  // 専用（キャラを描く）
  striker_cain_headhunt: { bg: 'bloodMoon', crop: ['C1', { x: 410, y: 280, w: 360 }] },
  striker_cain_curse_ward: { bg: 'ashGray', crop: ['C2', { x: 150, y: 560, w: 520 }] },
  striker_cain_joint_guilt: { bg: 'executionDawn', crop: ['C2', { x: 330, y: 540, w: 560 }, { flip: true }] },
  striker_cain_grudge_chains: { bg: 'violetDusk', crop: ['C1', { x: 520, y: 640, w: 400 }] },
  striker_cain_condemnation: { bg: 'crimsonMist', crop: ['C2', { x: 470, y: 550, w: 320 }] },
  striker_cain_netherworld: { bg: 'netherGreen', crop: ['C1', { x: -500, y: 0, w: 2035 }, { tint: { color: '#103c34', amount: 0.25 } }] },
  // 基本カードのカイン用の絵違い（キャラを描く）
  universal_basic_attack__striker_cain: { bg: 'emberDark', crop: ['C1', { x: 120, y: 60, w: 800 }] },
  universal_basic_defense__striker_cain: { bg: 'ashGray', crop: ['C2', { x: 200, y: 430, w: 720 }] },
  // 共有（キャラを描かない。刃・鎖・墓標）
  striker_cain_ext_blood_edge: { bg: 'crimsonMist', crop: ['C1', { x: 560, y: 60, w: 450 }, { erase: [[500, 300, 700, 520]] }] },
  striker_cain_ext_karma_guard: { bg: 'ashGray', crop: ['C1', { x: 170, y: 10, w: 430 }] },
  striker_cain_ext_offering_slash: { bg: 'executionDawn', crop: ['C2', { x: 240, y: 270, w: 340 }, { erase: [[440, 440, 700, 700]] }], extra: (bg) => slash(bg, 8, 66, 98, 20, '#ff7040') },
  striker_cain_ext_gravestone: { bg: 'paleMoon', extra: (bg) => { cross(bg, 18, 70, 12); cross(bg, 90, 69, 10); tombstone(bg, 56, 73, 25, 40) } },
  striker_cain_ext_funeral_march: { bg: 'bloodMoon', extra: (bg) => { for (const [x, h] of [[8, 9], [20, 13], [33, 10], [47, 15], [60, 11], [72, 14], [86, 10], [98, 12]]) cross(bg, x, 71 + (x % 3), h) } },
  striker_cain_ext_sinners_prayer: { bg: 'whiteVoid', crop: ['C1', { x: 630, y: 730, w: 230 }] },
  // カース「断絶」: ちぎれた鎖と、それを断つ赤い切れ目。
  curse_severance: { bg: 'crimsonMist', crop: ['C1', { x: 680, y: 762, w: 230 }, { erase: [[0, 0, 766, 1536]], tint: { color: '#40101c', amount: 0.2 } }], extra: (bg) => slash(bg, 6, 22, 100, 60) },
}

const only = process.argv.slice(2)
fs.mkdirSync(OUT, { recursive: true })
let seed = 7
for (const [id, card] of Object.entries(CARDS)) {
  seed += 31
  if (only.length && !only.includes(id)) continue
  const bg = backdrop(BG[card.bg], seed)
  if (card.crop) pasteCrop(bg.img, card.crop[0], card.crop[1], card.crop[2])
  card.extra?.(bg)
  writePng(path.join(OUT, `${id}.png`), bg.img)
  fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify({
    note: 'tools/art-pipeline/gen-cain-card-art.mjs が生成（仮の絵。背景はコードで描き、題材はキャラの原画から切り出した）',
    kind: 'composed', background: card.bg, ...(card.crop ? { source: card.crop[0], crop: card.crop[1] } : {}),
  }, null, 2) + '\n')
  console.log('made', id)
}
