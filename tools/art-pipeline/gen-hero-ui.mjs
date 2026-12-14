#!/usr/bin/env node
// 主人公ごとの戦闘操作UI（エナジー・コンボ・戦技・奥義・READY・頭上の予告の下地）をコードで描いて
// art/source/ui/heroes/<id>/ に書く（2026-12-02）。キャラの配色とモチーフを各テーマにまとめてある。
// default_frame は新キャラの試作や設定が無い時に使う汎用の枠。
//   node tools/art-pipeline/gen-hero-ui.mjs [id] && node tools/art-pipeline/build-assets.mjs ui/heroes
//
// 枠の作り（つかさ以外の共通）: 外から 輪郭 → 金属の縁（立体）→ 溝 → 差し色の細い線 → 地（内側の影・模様）。
// その上に 四隅の金具・左右の留め具・上の紋章（奥義は下の飾りも）を、輪郭付きで重ねる。
import fs from 'node:fs'
import path from 'node:path'
import { writePng } from './png.mjs'
import {
  Canvas, chamferMask, circleMask, gradient, notchMask, paintShape, polygonMask,
  ribbonMask, roundMask, shieldMask, starPoints,
} from './lib/draw.mjs'

const OUT = 'art/source/ui/heroes'
const SIZE = {
  combo: [56, 28], tactical: [44, 28], ultimate: [44, 28], ready: [76, 32], energy: [36, 36], intent_plate: [48, 16],
}
const PARTS = Object.keys(SIZE)
/** 枠の本体の範囲（周りは金具・紋章を出す余白）。 */
const BOX = {
  combo: [2, 4, 53, 25], tactical: [2, 4, 41, 25], ultimate: [2, 4, 41, 25], ready: [3, 5, 72, 26], intent_plate: [0, 0, 47, 15],
}

// ---- 共通の小物 ----

/** 菱形の宝石（5×5）。 */
function gem(cv, cx, cy, { o, light, mid, dark }) {
  cv.sprite(cx - 2, cy - 2, ['..o..', '.oLo.', 'oLMDo', '.oDo.', '..o..'], { o, L: light, M: mid, D: dark })
}

/** 丸い宝石（5×5）。 */
function orb(cv, cx, cy, { o, light, mid, dark }) {
  cv.sprite(cx - 2, cy - 2, ['.ooo.', 'oLMMo', 'oMMDo', 'oMDDo', '.ooo.'], { o, L: light, M: mid, D: dark })
}

const layer = (cv) => new Canvas(cv.w, cv.h)

/** 左上向きの絵を四隅へ置く（左右・上下に反転）。at は枠の角からのずれ。 */
function corners(cv, box, rows, map, o, at = -1) {
  const [x0, y0, x1, y1] = box
  const L = layer(cv)
  for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      const c = map[ch]
      if (c) L.set(fx ? x1 - at - x : x0 + at + x, fy ? y1 - at - y : y0 + at + y, c)
    }))
  }
  cv.overlay(L, o)
}

/** 左向きの絵を左右の真ん中へ置く（右は反転）。絵の右端の 2 列が枠に重なる。 */
function sides(cv, box, rows, map, o, map2 = map) {
  const [x0, y0, x1, y1] = box
  const L = layer(cv)
  const w = rows[0].length, top = Math.round((y0 + y1 + 1) / 2 - rows.length / 2)
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (map[ch]) L.set(x0 - w + 2 + x, top + y, map[ch])
    if (map2[ch]) L.set(x1 + w - 2 - x, top + y, map2[ch])
  }))
  cv.overlay(L, o)
}

/** 絵を輪郭付きで置く。 */
function stamp(cv, x, y, rows, map, o, opts) {
  const L = layer(cv)
  L.sprite(x, y, rows, map, opts)
  cv.overlay(L, o)
}

/** 地の塗り: グラデーション＋縁のすぐ内側の影＋模様。 */
function fillOf(stops, { rings, shadow, pattern }) {
  const grad = gradient(stops)
  return (x, y, t, d) => {
    if (shadow && d === rings + 1) return shadow
    return pattern?.(x, y, t, d) ?? grad(x, y, t)
  }
}

/** 形の中（縁より内側）だけに色を置く。 */
const fillOnly = (cv, info, depthMin) => (x, y, c) => { if (info.depth(x, y) >= depthMin) cv.set(x, y, c) }

/** 横一列の光の筋（右ほど明るい）。 */
function streak(put, y, x0, x1, colors) {
  const n = x1 - x0 + 1
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / Math.max(1, n - 1)
    const idx = Math.min(colors.length - 1, Math.floor(t * colors.length))
    if (idx === 0 && (x + y) % 2 && t < 0.5 / colors.length) continue
    put(x, y, colors[idx])
  }
}

/** 縁（depth の輪）の上辺・下辺に、every ドットごとに印を打つ（彫り・鋲）。 */
function engrave(cv, info, depth, every, color, { offset = 0, rows = 'tb' } = {}) {
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    if (info.depth(x, y) !== depth) continue
    const top = info.depth(x, y - 1) < depth, bottom = info.depth(x, y + 1) < depth
    if (!((rows.includes('t') && top) || (rows.includes('b') && bottom))) continue
    if ((x + offset) % every === 0) cv.set(x, y, color)
  }
}

/** 円の縁（半径 r0〜r1）のうち、角度 deg（度、右が 0・下回り）付近に色を置く。 */
function ringMark(cv, cx, cy, r0, r1, degs, width, color) {
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, r = Math.hypot(dx, dy)
    if (r < r0 || r > r1) continue
    const a = (Math.atan2(dy, dx) * 180) / Math.PI
    if (degs.some(d => Math.abs(((a - d + 540) % 360) - 180) <= width)) cv.set(x, y, color)
  }
}

function saveTo(dir, part, cv) {
  fs.mkdirSync(dir, { recursive: true })
  writePng(path.join(dir, `${part}.png`), cv.img, { palette: true })
  fs.writeFileSync(path.join(dir, `${part}.json`), JSON.stringify({ mode: 'native' }) + '\n')
}

function save(id, part, cv) {
  const dir = path.join(OUT, id)
  fs.mkdirSync(dir, { recursive: true })
  writePng(path.join(dir, `${part}.png`), cv.img, { palette: true })
  fs.writeFileSync(path.join(dir, `${part}.json`), JSON.stringify({ mode: 'native' }) + '\n')
}

// ---- テーマ ----
// 各テーマ: plate(part, W, H) → { mask, rings, fill }、decorate(cv, part, info, box)、under(cv, part)（任意）。

/** 汎用（新キャラの試作・設定抜け用）: 焦げ茶の地に真鍮の縁と金の細線。角の金具と鋲だけの、落ち着いた仕立て。 */
const GENERIC = {
  glow: '#e8c87a',
  pal: {
    o: '#0a0604', rim: { light: '#f2d88c', mid: '#c9985a', dark: '#6a4420' }, groove: '#120a06', line: { light: '#ffe6a0', mid: '#b8863a', dark: '#7a5424' },
    gold: { light: '#fff0a8', mid: '#ffd54f', dark: '#b07a20' }, cap: { light: '#e8c87a', mid: '#a87a40', dark: '#5a3a1a' }, rivet: '#ffe6a0',
  },
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, part === 'ultimate' ? p.gold : p.rim, p.groove, p.line]
    const fill = fillOf([[0, '#4e3220'], [0.12, '#3c2616'], [0.6, '#2c1a10'], [0.88, '#20130b']], { rings: rings.length, shadow: '#1a0f08' })
    if (part === 'energy') return { mask: circleMask(18, 18, 15.5), rings: [p.o, p.rim, p.rim, p.groove, p.line], fill }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 2), rings: [p.o, p.rim, p.groove], fill }
    return { mask: chamferMask(...BOX[part], 3), rings, fill }
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    if (part === 'intent_plate') return
    if (part === 'energy') {
      for (const [x, y] of [[7, 7], [28, 7], [7, 28], [28, 28]]) orb(cv, x, y, { o: p.o, light: p.rivet, mid: p.cap.mid, dark: p.cap.dark })
      ringMark(cv, 18, 18, 14.5, 15.5, [0, 90, 180, 270], 4, p.cap.dark)
      return
    }
    engrave(cv, info, 2, 6, p.rim.dark, { offset: 3 })
    corners(cv, box, ['CCCC', 'CrcD', 'CcD.', 'CD..'], { C: p.cap.light, c: p.cap.mid, D: p.cap.dark, r: p.rivet }, p.o)
    sides(cv, box, ['.CC', 'CrC', '.CD'], { C: p.cap.light, D: p.cap.dark, r: p.rivet }, p.o)
    const cx = cv.w / 2
    if (part === 'combo') stamp(cv, cx - 3, 1, ['.CCCC.', 'CcrrcC', '.DDDD.'], { C: p.cap.light, c: p.cap.mid, D: p.cap.dark, r: p.gold.mid }, p.o)
    if (part === 'ultimate') {
      stamp(cv, cx - 5, 1, ['..CCCCCC..', 'CCc....cCC', '.D......D.'], { C: p.gold.light, c: p.gold.mid, D: p.gold.dark }, p.o)
      gem(cv, cx, 3, { o: p.o, ...p.gold })
      stamp(cv, cx - 2, box[3], ['CCCC', '.DD.'], { C: p.gold.mid, D: p.gold.dark }, p.o)
    }
  },
}

/** 残光剣士セラ: 紺の地・銀の縁・赤の残光。刀で切り落とした角から刃先が伸び、左右に鍔、地には斬撃の軌跡。 */
const SERA = {
  glow: '#ff6a4a',
  pal: {
    o: '#0b0a14', rim: { light: '#f4f6fb', mid: '#aab2c6', dark: '#59617a' }, groove: '#070810',
    red: { light: '#ff9a78', mid: '#d9533f', dark: '#7a2420' }, glowC: '#ffd9c2', gold: { light: '#ffe9a0', mid: '#e0b050', dark: '#8a6020' },
    grip: '#2a1a26', gripL: '#5a3a4e',
  },
  fillFor(rings) {
    return fillOf([[0, '#3d4876'], [0.1, '#29314f'], [0.55, '#1e243b'], [0.85, '#151a2b']], {
      rings, shadow: '#10131f',
      // 斬撃の軌跡（斜めの細い線）。
      pattern: (x, y, t) => (t > 0.12 && t < 0.82 && ((x - y * 2) % 11 + 11) % 11 === 0 ? '#262e4c' : null),
    })
  },
  plate(part, W, H) {
    const p = this.pal
    const neon = p.red
    const rings = [p.o, part === 'ultimate' ? p.gold : p.rim, p.groove, neon]
    const fill = this.fillFor(rings.length)
    if (part === 'energy') {
      const arc = (x, y) => { const a = Math.atan2(y + 0.5 - 18, x + 0.5 - 18); return a > -0.2 && a < 1.9 }
      const rim = (x, y, side) => (arc(x, y) ? p.red : p.rim)[side]
      return { mask: circleMask(18, 18, 13.5), rings: [p.o, rim, rim, p.groove, p.red], fill: this.fillFor(5) }
    }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 3), rings: [p.o, p.rim, p.groove], fill }
    // READY は刀: 左が鍔（つば）で平ら、右が切っ先。
    if (part === 'ready') return { mask: polygonMask([[17, 6], [60, 6], [75.5, 16], [60, 26], [17, 26]]), rings, fill }
    return { mask: chamferMask(...BOX[part], 4), rings, fill }
  },
  under(cv, part) {
    if (part !== 'ready') return
    const p = this.pal
    // 柄（つか）: 菱形の巻き模様と、柄頭の赤い宝石。
    const L = layer(cv)
    for (let y = 12; y <= 20; y++) for (let x = 4; x <= 14; x++) L.set(x, y, ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0) ? p.gripL : p.grip)
    cv.overlay(L, p.o)
    orb(cv, 3, 16, { o: p.o, ...p.red })
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    const put = fillOnly(cv, info, 5)
    const cx = cv.w / 2
    if (part === 'intent_plate') { cv.set(4, 4, p.red.mid); cv.set(cv.w - 5, cv.h - 5, p.red.mid); return }
    if (part === 'energy') {
      // 東西南北の刃先（先端 2 ドット → 根元 4 ドット）と、斜めの銀の鋲。
      const tip = [[17, 0], [18, 0], [17, 1], [18, 1], [16, 2], [17, 2], [18, 2], [19, 2], [16, 3], [17, 3], [18, 3], [19, 3], [16, 4], [19, 4]]
      const rot = [(x, y) => [x, y], (x, y) => [35 - y, x], (x, y) => [x, 35 - y], (x, y) => [y, x]]
      const L = layer(cv)
      for (const r of rot) for (const [x, y] of tip) { const [rx, ry] = r(x, y); L.set(rx, ry, x <= 17 ? p.rim.light : p.rim.mid) }
      cv.overlay(L, p.o)
      for (const [x, y] of [[8, 8], [27, 8], [8, 27], [27, 27]]) gem(cv, x, y, { o: p.o, ...p.rim })
      return
    }
    // 下側の残光の筋（右ほど明るい）。
    const y = info.maxY - 5
    const reach = part === 'ready' ? [22, cv.w - 14] : [box[0] + 6, box[2] - 6]
    streak(put, y, reach[0], reach[1], [p.red.dark, p.red.mid, p.red.light, p.glowC])
    if (part !== 'ready') {
      // 切り落とした角から伸びる刃先と、左右の鍔。
      const L = layer(cv)
      const [x0, y0, x1, y1] = box
      for (const [ax, ay, bx, by] of [[x0 + 1, y0 + 1, x0 - 1, y0 - 1], [x1 - 1, y0 + 1, x1 + 1, y0 - 1], [x0 + 1, y1 - 1, x0 - 1, y1 + 1], [x1 - 1, y1 - 1, x1 + 1, y1 + 1]]) {
        L.line(ax, ay, bx, by, p.rim.light)
      }
      cv.overlay(L, p.o)
      sides(cv, box, ['..MM', 'LLLL', '..DD'], { L: p.rim.light, M: p.rim.mid, D: p.rim.dark }, p.o)
    }
    if (part === 'combo') {
      // 鍔（つば）の飾りと赤い宝石。
      stamp(cv, cx - 10, 2, ['.LLLLLLLLLLLLLLLLLL.', 'LMMMMMMMMMMMMMMMMMMD', '.DDDDDDDDDDDDDDDDDD.'], { L: p.rim.light, M: p.rim.mid, D: p.rim.dark }, p.o)
      gem(cv, cx, 3, { o: p.o, ...p.red })
    }
    if (part === 'tactical') {
      // 瞬歩: 右上を走る二筋の閃光。
      const L = layer(cv)
      L.line(box[2] - 13, 0, box[2] + 1, 13, p.red.light)
      L.line(box[2] - 12, 0, box[2] + 1, 12, p.glowC)
      L.line(box[2] - 17, 1, box[2] - 8, 10, p.red.mid)
      cv.overlay(L, p.o)
    }
    if (part === 'ultimate') {
      // 残光乱舞: 交差した二本の刀（赤い鍔）と、下に赤い宝石の飾り。
      const L = layer(cv)
      L.line(cx - 8, 0, cx + 4, 11, p.rim.light)
      L.line(cx + 7, 0, cx - 5, 11, p.rim.light)
      L.line(cx - 7, 0, cx + 4, 10, p.rim.mid)
      L.line(cx + 6, 0, cx - 5, 10, p.rim.mid)
      cv.overlay(L, p.o)
      for (const [x, y] of [[cx - 6, 9], [cx + 5, 9]]) { cv.set(x, y, p.red.mid); cv.set(x - 1, y + 1, p.red.dark); cv.set(x + 1, y - 1, p.red.light) }
      stamp(cv, cx - 3, box[3], ['GGGGGG', '.GGGG.'], { G: p.gold.mid }, p.o)
      gem(cv, cx, box[3] + 1, { o: p.o, ...p.red })
    }
    if (part === 'ready') {
      // 鍔（縦の銀の板と赤い宝石）。
      const L = layer(cv)
      for (let yy = 7; yy <= 25; yy++) { L.set(15, yy, p.rim.light); L.set(16, yy, p.rim.mid); L.set(17, yy, p.rim.dark) }
      cv.overlay(L, p.o)
      gem(cv, 16, 16, { o: p.o, ...p.red })
    }
  },
}

/** 転相拳士シオン: 左が静（青）、右が動（赤）。角張った枠の両端にバンテージ、左右に青と赤の珠、地には疾風の線。 */
const SHION = {
  glow: '#6aa8ff',
  pal: {
    o: '#0c0b10', blue: { light: '#a8d4ff', mid: '#3f82d8', dark: '#1f3f80' }, red: { light: '#ffa08e', mid: '#d8473b', dark: '#7a1f1c' },
    blueN: { light: '#d8ecff', mid: '#7ab4ff', dark: '#3f82d8' }, redN: { light: '#ffd8d0', mid: '#ff8a7a', dark: '#d8473b' },
    groove: '#08080c', wrap: '#eef0f4', wrapD: '#aeb3c2', wrapF: '#c8ccd8', gold: { light: '#fff0b0', mid: '#ffd36b', dark: '#a8781e' },
  },
  split(cx, a, b) { return (x, y, side) => (x + 0.5 < cx ? a : b)[side] },
  fillFor(rings, cx, minY, maxY) {
    return fillOf([[0, '#40425a'], [0.1, '#2c2e3e'], [0.6, '#212331'], [0.88, '#18181f']], {
      rings, shadow: '#121218',
      // 疾風の線（左は青み、右は赤み）。
      pattern: (x, y) => ((y === minY + 9 || y === maxY - 8) && ((x * 3 + y) % 9) < 5 ? (x < cx ? '#2a3654' : '#432c38') : null),
    })
  },
  plate(part, W, H) {
    const p = this.pal
    if (part === 'energy') {
      const s = (x, y) => x + 0.5 < 18 + Math.sin(((y + 0.5 - 18) / 16) * Math.PI) * 4.5
      const rim = (x, y, side) => (s(x, y) ? p.blue : p.red)[side]
      const neon = (x, y, side) => (s(x, y) ? p.blueN : p.redN)[side]
      return { mask: circleMask(18, 18, 16.5), rings: [p.o, rim, rim, rim, p.groove, neon], fill: this.fillFor(6, 18, 2, 34) }
    }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 3), rings: [p.o, this.split(W / 2, p.blue, p.red), p.groove], fill: this.fillFor(3, W / 2, 0, 15) }
    const box = BOX[part]
    const rings = [p.o, this.split(W / 2, p.blue, p.red), part === 'ultimate' ? p.gold : p.groove, this.split(W / 2, p.blueN, p.redN)]
    return { mask: chamferMask(...box, 3), rings, fill: this.fillFor(rings.length, W / 2, box[1], box[3]) }
  },
  taijitu(cv, cx, cy, r) {
    const p = this.pal
    const t = layer(cv)
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy
      if (dx * dx + dy * dy > r * r) continue
      const blue = dx < Math.sin((dy / r) * Math.PI) * (r * 0.5)
      t.set(x, y, blue ? (dy < -r / 2 ? p.blue.light : p.blue.mid) : (dy > r / 2 ? p.red.dark : p.red.mid))
    }
    t.set(Math.floor(cx), Math.floor(cy - r / 2), p.red.light)
    t.set(Math.floor(cx) - 1, Math.floor(cy + r / 2), p.blue.light)
    cv.overlay(t, p.o)
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    const cx = cv.w / 2
    if (part === 'energy') {
      // 陰陽の目と、輪に巻いた白いテープ。
      cv.rect(17, 6, 18, 7, p.red.light)
      cv.rect(17, 28, 18, 29, p.blue.light)
      ringMark(cv, 18, 18, 13.5, 16.5, [45, 225], 5, p.wrap)
      ringMark(cv, 18, 18, 13.5, 16.5, [45, 225], 1.5, p.wrapD)
      return
    }
    if (part === 'intent_plate') return
    // 両端のバンテージ（枠に巻いた白い布）。布の重なりは斜めの影の線で見せる。
    const band = [box[0] + 3, box[0] + 7]
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      if (info.depth(x, y) < 2) continue
      const lx = x <= cv.w / 2 ? x : cv.w - 1 - x
      if (lx < band[0] || lx > band[1]) continue
      const edge = lx === band[0] || lx === band[1]
      cv.set(x, y, edge ? p.wrapD : (lx + y) % 3 === 0 ? p.wrapF : p.wrap)
    }
    for (let y = 0; y < cv.h; y++) for (const lx of [band[0] - 1, band[1] + 1]) {
      for (const x of [lx, cv.w - 1 - lx]) if (info.depth(x, y) >= 2) cv.set(x, y, p.o)
    }
    // 左右の珠（静の青・動の赤）。
    const orbRows = ['.MMM.', 'MLMMM', 'MMMMD', 'MMMDD', '.MDD.']
    sides(cv, box, orbRows.map(r => r + '.'), { L: p.blue.light, M: p.blue.mid, D: p.blue.dark }, p.o, { L: p.red.light, M: p.red.mid, D: p.red.dark })
    if (part === 'combo') this.taijitu(cv, cx, 4, 4)
    if (part === 'ultimate') {
      // 両極拳: 大きな陰陽の印と、左右の上の角から立ちのぼる青と赤の気。
      this.taijitu(cv, cx, 5, 5)
      stamp(cv, box[0], 0, ['.b..', 'bBb.', '.bBb', '..bb'], { b: p.blue.mid, B: p.blue.light }, p.o)
      stamp(cv, box[2] - 3, 0, ['..r.', '.rRr', 'rRr.', 'rr..'], { r: p.red.mid, R: p.red.light }, p.o)
    }
    if (part === 'tactical') {
      // 転身: 上に向かい合う二つの矢印（反転）。
      stamp(cv, cx - 8, 0, ['..b.....', '.bb.....', 'bBbbbbbb', '.bb.....', '..b.....'], { b: p.blue.mid, B: p.blue.light }, p.o)
      stamp(cv, cx, 2, ['.....r..', '.....rr.', 'rrrrrrRr', '.....rr.', '.....r..'], { r: p.red.mid, R: p.red.light }, p.o)
    }
  },
}

/** 鉄衛騎士ミレイユ: 厚い鋼の縁に金の縁取り、王家の青。四隅の鋼の金具、左右の小盾、地はキルトの菱目。 */
const MIREILLE = {
  glow: '#5fc8ff',
  pal: {
    o: '#0d0f14', steel: { light: '#f4f6fa', mid: '#b9c1cf', dark: '#646d80' }, steel2: { light: '#c8d0dc', mid: '#8a94a8', dark: '#4a5266' },
    gold: { light: '#ffe08a', mid: '#d6a840', dark: '#8a6420' }, rivet: '#ffffff', rivetD: '#3e4556',
    wing: '#f6f8fc', wingD: '#b8c2d4', blue: { light: '#9edcff', mid: '#3f8ee0', dark: '#1c4a96' },
  },
  fillFor(rings) {
    return fillOf([[0, '#5379bc'], [0.1, '#31548f'], [0.55, '#26437b'], [0.86, '#1b305a']], {
      rings, shadow: '#16274a',
      pattern: (x, y, t) => (t > 0.1 && ((x + y) % 6 === 0 || (x - y + 60) % 6 === 0) ? (t < 0.55 ? '#2d4d88' : '#20396a') : null),
    })
  },
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.steel, p.steel2, p.gold]
    const fill = this.fillFor(rings.length)
    if (part === 'energy') return { mask: shieldMask(5, 2, 30, 35, 0.42), rings, fill }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 2), rings: [p.o, p.steel, p.gold], fill: this.fillFor(3) }
    return { mask: chamferMask(...BOX[part], 2), rings, fill }
  },
  wings(cv, cx, y, wide = false) {
    const p = this.pal
    const wing = wide
      ? ['wwwwwW...', '.wwwwwwW.', '..WwwwwwW', '...WWwwwW', '.....WWW.']
      : ['wwwW...', '.wwwwW.', '..WwwwW', '....WW.']
    const w = wing[0].length
    stamp(cv, cx - w - 1, y, wing, { w: p.wing, W: p.wingD }, p.o)
    stamp(cv, cx + 1, y, wing, { w: p.wing, W: p.wingD }, p.o, { flip: true })
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    const cx = cv.w / 2
    if (part === 'intent_plate') return
    if (part === 'energy') {
      // 翼のある盾: 上の左右に白い翼、上の真ん中に金の宝石、地に白い翼の紋章をうっすら。
      for (const [x, y] of [[13, 13], [12, 14], [11, 15], [14, 14], [13, 15], [22, 13], [23, 14], [24, 15], [21, 14], [22, 15]]) cv.set(x, y, '#3a62a6')
      stamp(cv, 0, 3, ['www..', '.wwwW', '..WwW'], { w: p.wing, W: p.wingD }, p.o)
      stamp(cv, 31, 3, ['www..', '.wwwW', '..WwW'], { w: p.wing, W: p.wingD }, p.o, { flip: true })
      gem(cv, 18, 4, { o: p.o, ...p.gold })
      for (const [x, y] of [[8, 6], [27, 6]]) { cv.set(x, y, p.rivet); cv.set(x + 1, y + 1, p.rivetD) }
      return
    }
    // 縁の鋲（上下の辺に等間隔）。
    engrave(cv, info, 2, 7, p.rivet, { offset: 3 })
    // 四隅の鋼の金具（鋲付き）と、左右の小盾。
    corners(cv, box, ['LLLLL', 'LMMMD', 'LMrD.', 'LMD..', 'LD...'], { L: p.steel.light, M: p.steel.mid, D: p.steel.dark, r: p.gold.light }, p.o)
    if (part !== 'ready') sides(cv, box, ['LLLD', 'LBBD', 'LBBD', 'LBBD', '.LD.'], { L: p.steel.light, D: p.steel.dark, B: p.blue.mid }, p.o)
    if (part === 'combo') {
      stamp(cv, cx - 5, 1, ['..GGGGGG..', 'GGg....gGG', '.D......D.'], { G: p.gold.light, g: p.gold.mid, D: p.gold.dark }, p.o)
      gem(cv, cx, 3, { o: p.o, ...p.blue })
    }
    if (part === 'tactical') {
      // 守護配置: 金の縁の小さな盾の紋章。
      stamp(cv, cx - 4, 0, ['GGGGGGGG', 'GssssssG', 'GsbbwbsG', 'GsbwwbsG', '.GsbbsG.', '..GssG..', '...GG...'], { G: p.gold.mid, s: p.steel.light, b: p.blue.mid, w: p.wing }, p.o)
    }
    if (part === 'ultimate') {
      // 鉄壁反攻: 大きく広げた白い翼と金の宝石、下に金の飾り。
      this.wings(cv, cx, 0, true)
      gem(cv, cx, 3, { o: p.o, ...p.gold })
      stamp(cv, cx - 3, box[3], ['GGGGGG', '.GggG.', '..GG..'], { G: p.gold.mid, g: p.gold.light }, p.o)
    }
    if (part === 'ready') {
      // 両端の白い翼（左右へ広がる）。
      stamp(cv, 0, 9, ['ww...', 'Wwww.', '.Wwww', '.WWww', '..WW.'], { w: p.wing, W: p.wingD }, p.o)
      stamp(cv, cv.w - 5, 9, ['ww...', 'Wwww.', '.Wwww', '.WWww', '..WW.'], { w: p.wing, W: p.wingD }, p.o, { flip: true })
    }
  },
}

/** 方眼の線は地の色より一段だけ暗くする（地の色 → 線の色）。 */
const YUNO_GRID = { '#3f7348': '#356440', '#2d5735': '#284d2f', '#23462b': '#1f3e26', '#193421': '#152d1c' }

/** 作戦参謀ユノ: 深緑の作戦図に革と真鍮。四隅の真鍮金具、左右の照準、地に方眼と赤い進路の点線。 */
const YUNO = {
  glow: '#a6e060',
  pal: {
    o: '#0b120c', brass: { light: '#f6e09a', mid: '#caa44c', dark: '#7a5a22' }, leather: { light: '#9a6c48', mid: '#6a4429', dark: '#3e2716' },
    line: '#122216', red: '#d0483a', route: '#a8503a', feather: '#f0ece0', featherD: '#b8ae96', shaft: '#8a6040',
    steel: { light: '#eef2f6', mid: '#a8b2bc', dark: '#5a6470' }, poison: { light: '#d8ff9a', mid: '#8ee05a', dark: '#3e8a2a' },
  },
  fillFor(rings, minY, maxY) {
    const grad = gradient([[0, '#3f7348'], [0.1, '#2d5735'], [0.6, '#23462b'], [0.88, '#193421']])
    return (x, y, t, d) => {
      if (d === rings + 1) return '#14281a'
      const base = grad(x, y, t)
      if (((x - 2) % 7 === 0 || (y - minY - 2) % 7 === 0)) return YUNO_GRID[base] ?? base
      return base
    }
  },
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.leather, p.brass, p.line]
    if (part === 'energy') return { mask: circleMask(18, 18, 13.5), rings: [p.o, p.brass, p.leather, p.brass, p.line], fill: this.fillFor(5, 4, 32) }
    if (part === 'intent_plate') return { mask: notchMask(0, 0, W - 1, H - 1, 2), rings: [p.o, p.brass, p.line], fill: this.fillFor(3, 0, 15) }
    if (part === 'ready') return { mask: notchMask(9, 7, 63, 24, 2), rings, fill: this.fillFor(rings.length, 7, 24) }
    const box = BOX[part]
    return { mask: notchMask(...box, 3), rings, fill: this.fillFor(rings.length, box[1], box[3]) }
  },
  under(cv, part) {
    if (part !== 'ready') return
    const p = this.pal
    // 矢: 左は矢羽（上下に開く）、右は鋼の矢じり。
    const L = layer(cv)
    // 矢羽: 左端ほど上下に大きく開き、軸（右）に向かって細くなる。羽の筋は斜め。
    for (let k = 0; k <= 11; k++) {
      const half = Math.round(10 - k * 0.5)
      for (let y = 16 - half; y <= 15 + half; y++) {
        const dy = y < 16 ? 15 - y : y - 16
        if (dy < 1 && k < 10) { L.set(k + 1, y, p.shaft); continue }
        L.set(k + 1, y, (k + dy) % 3 === 0 ? p.featherD : p.feather)
      }
    }
    cv.overlay(L, p.o)
    paintShape(cv, polygonMask([[61, 9], [66, 9], [75.5, 16], [66, 23], [61, 23]]), { rings: [p.o, p.steel], fill: gradient([[0, p.steel.light], [0.5, p.steel.mid], [0.8, p.steel.dark]]) })
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    const cx = cv.w / 2
    if (part === 'intent_plate') return
    if (part === 'energy') {
      // 羅針盤: 北は赤い針、他は真鍮。外の縁に 16 方位の目盛り。
      stamp(cv, 16, 0, ['.rr.', '.rr.', 'rRRr', 'rRRr'], { r: p.red, R: '#ff8a70' }, p.o)
      stamp(cv, 16, 32, ['bBBb', 'bBBb', '.bb.', '.bb.'], { b: p.brass.mid, B: p.brass.light }, p.o)
      stamp(cv, 0, 16, ['..bb', 'bBBb', 'bBBb', '..bb'], { b: p.brass.mid, B: p.brass.light }, p.o)
      stamp(cv, 32, 16, ['bb..', 'bBBb', 'bBBb', 'bb..'], { b: p.brass.mid, B: p.brass.light }, p.o)
      ringMark(cv, 18, 18, 11.5, 13.5, Array.from({ length: 8 }, (_, i) => 22.5 + i * 45), 3, p.brass.dark)
      for (const [x, y] of [[9, 9], [26, 9], [9, 26], [26, 26]]) cv.set(x, y, p.brass.light)
      return
    }
    // 進路の点線（地図の上を行く赤い道）と、行き先の ×。
    const [x0, , x1] = part === 'ready' ? [12, 0, 60] : box
    const yBase = info.maxY - 6
    for (let x = x0 + 5; x <= x1 - 8; x++) {
      const y = Math.round(yBase - Math.sin((x - x0) / 5) * 1.5)
      if (x % 3 !== 0 && info.depth(x, y) >= 6) cv.set(x, y, p.route)
    }
    const ex = x1 - 6, ey = yBase - 2
    for (const [dx, dy] of [[-1, -1], [1, 1], [0, 0], [1, -1], [-1, 1]]) if (info.depth(ex + dx, ey + dy) >= 6) cv.set(ex + dx, ey + dy, p.red)
    if (part === 'ready') return
    // 四隅の真鍮金具と、左右の照準。
    corners(cv, box, ['BBBB', 'BrbD', 'BbD.', 'BD..'], { B: p.brass.light, b: p.brass.mid, D: p.brass.dark, r: p.red }, p.o)
    sides(cv, box, ['.BBB.', 'B.b.B', 'BbRbB', 'B.b.B', '.BBB.'].map(r => r), { B: p.brass.mid, b: p.brass.dark, R: p.red }, p.o)
    if (part === 'combo') {
      stamp(cv, cx - 5, 0, ['.....b.....', '....bBb....', 'bbbbBrBbbbb', '....bBb....', '.....b.....'], { b: p.brass.mid, B: p.brass.light, r: p.red }, p.o)
    }
    if (part === 'tactical') {
      // 継戦指揮: 照準（輪と十字）。
      stamp(cv, cx - 4, 0, ['...bb...', '.BBbbBB.', 'B..bb..B', 'bbbRRbbb', '.BBbbBB.'], { b: p.brass.mid, B: p.brass.light, R: p.red }, p.o)
    }
    if (part === 'ultimate') {
      // 連環毒計: 三つ連なる鎖と毒の雫、下に毒の雫の飾り。
      stamp(cv, cx - 9, 0, ['.bbb..bbb..bbb.', 'b...bb...bb...b', 'b...bBb..bBb..b', '.bbb..bbb..bbb.'], { b: p.brass.light, B: p.brass.mid }, p.o)
      gem(cv, cx, 5, { o: p.o, ...p.poison })
      stamp(cv, cx - 1, box[3], ['pp', 'PP'], { p: p.poison.mid, P: p.poison.dark }, p.o)
    }
  },
}

/** 調律師リラ: 紫の地に金の縁（細かな彫り）とラベンダーの線。四隅に金の渦巻き、左右に宝石の垂れ飾り、地に五線と音符。 */
const LYRA = {
  glow: '#c99cff',
  pal: {
    o: '#120c18', gold: { light: '#fff0b0', mid: '#d9b25a', dark: '#8a6526' }, lav: { light: '#e8dcff', mid: '#b59af0', dark: '#7a5ac0' },
    groove: '#1a1026', staff: '#3f2d68', noteF: '#4c3880', note: '#f4ecff', gem: { light: '#ffd0f4', mid: '#d46cff', dark: '#7a2aa8' },
  },
  fillFor(rings, minY, maxY) {
    const grad = gradient([[0, '#60449a'], [0.1, '#473374'], [0.58, '#37275c'], [0.88, '#291c45']])
    const staff = new Set([0, 1, 2, 3, 4].map(k => maxY - 6 - k * 3).filter(y => y > minY + 6))
    return (x, y, t, d) => {
      if (d === rings + 1) return '#22163a'
      if (staff.has(y)) return '#3f2d68'
      return grad(x, y, t)
    }
  },
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.gold, p.groove, p.lav]
    if (part === 'energy') return { mask: circleMask(18, 19, 14), rings: [p.o, p.gold, p.gold, p.groove, p.lav], fill: this.fillFor(5, 40, 40) }
    if (part === 'intent_plate') return { mask: roundMask(0, 0, W - 1, H - 1, 3), rings: [p.o, p.gold, p.groove], fill: this.fillFor(3, 40, 40) }
    const box = BOX[part]
    return { mask: roundMask(...box, 4), rings, fill: this.fillFor(rings.length, box[1], box[3]) }
  },
  note(cv, x, y) {
    stamp(cv, x, y, ['..nn.', '..n.n', '..n..', 'nnn..', 'nnn..'], { n: this.pal.note }, this.pal.o)
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    const cx = cv.w / 2
    if (part === 'intent_plate') return
    const curl = ['.GGG.', 'G...g', 'G.Gg.', 'G.g..', '.g...']
    if (part === 'energy') {
      // 竪琴の頭飾り、左右の渦巻き、輪の彫り。
      stamp(cv, cx - 5, 0, ['G........G', '.G.s..s.G.', '..GGGGGG..'], { G: p.gold.light, s: p.lav.light }, p.o)
      gem(cv, cx, 4, { o: p.o, ...p.gem })
      stamp(cv, 0, 15, curl, { G: p.gold.light, g: p.gold.mid }, p.o)
      stamp(cv, 31, 15, curl, { G: p.gold.light, g: p.gold.mid }, p.o, { flip: true })
      ringMark(cv, 18, 19, 12.5, 13.5, Array.from({ length: 12 }, (_, i) => i * 30), 3, p.gold.dark)
      return
    }
    // 縁の細かな彫り。
    engrave(cv, info, 2, 3, p.gold.dark)
    // 地にうっすら音符の玉。
    for (const [x, y] of [[box[0] + 9, info.maxY - 8], [box[2] - 12, info.maxY - 11]]) if (info.depth(x, y) >= 6) { cv.set(x, y, p.noteF); cv.set(x + 1, y, p.noteF) }
    // 四隅の金の渦巻きと、左右の宝石の垂れ飾り。
    corners(cv, box, curl, { G: p.gold.light, g: p.gold.mid }, p.o, -2)
    sides(cv, box, ['.G.', 'GgG', '.M.', 'MLM', 'MMD', '.D.'], { G: p.gold.light, g: p.gold.mid, L: p.gem.light, M: p.gem.mid, D: p.gem.dark }, p.o)
    if (part === 'combo') {
      stamp(cv, cx - 6, 1, ['GG........GG', '.GG......GG.', '..GGGGGGGG..'], { G: p.gold.light }, p.o)
      gem(cv, cx, 3, { o: p.o, ...p.gem })
    }
    if (part === 'tactical') { this.note(cv, box[0] + 2, 0); this.note(cv, box[2] - 6, 1) }
    if (part === 'ultimate') {
      // 生命交響曲: 竪琴の紋章と、下に宝石の垂れ飾り。
      stamp(cv, cx - 6, 0, ['G..........G', 'G..........G', '.G.s.s.s.sG.', '.G.s.s.s.sG.', '..GGGGGGGG..'], { G: p.gold.light, s: p.lav.light }, p.o)
      gem(cv, cx, 5, { o: p.o, ...p.gem })
      stamp(cv, cx - 1, box[3], ['GG', 'MM', 'DD'], { G: p.gold.mid, M: p.gem.mid, D: p.gem.dark }, p.o)
    }
    if (part === 'ready') { this.note(cv, box[0] + 4, box[1] + 3); this.note(cv, box[2] - 9, box[1] + 3) }
  },
}

/** 歌言つかさ: 桃色の地に白とシアンの縁。リボン・星・ハート・きらきら。 */
const TSUKASA = {
  glow: '#ff7ab0',
  pal: {
    o: '#2a0f22', rim: { light: '#ffffff', mid: '#ffc6de', dark: '#e07aa6' }, cyan: { light: '#c8f6fa', mid: '#7fdde8', dark: '#3aa8bc' },
    ribbon: { light: '#ff8aa6', mid: '#e8365a', dark: '#9e1c3a' }, star: '#ffe066', starD: '#e0a020', spark: '#fff0f8', heart: '#ff5a7a',
  },
  fill: gradient([[0, '#d8609a'], [0.1, '#b8487f'], [0.58, '#9c396b'], [0.88, '#7e2c56']]),
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.rim, p.cyan]
    if (part === 'energy') return { mask: polygonMask(starPoints(18, 19.5, 18.5, 11.2)), rings }
    if (part === 'intent_plate') return { mask: roundMask(0, 0, W - 1, H - 1, 4), rings: [p.o, p.rim] }
    if (part === 'ready') return { mask: roundMask(8, 2, W - 9, H - 3, 6), rings }
    return { mask: roundMask(0, 3, W - 1, H - 1, 6), rings }
  },
  sparkle(cv, x, y) {
    cv.sprite(x - 1, y - 1, ['.s.', 'sSs', '.s.'], { s: this.pal.rim.mid, S: this.pal.spark })
  },
  star(cv, x, y) {
    const s = new Canvas(cv.w, cv.h)
    s.sprite(x, y, ['...y...', '..yYy..', 'yyyYyyy', '.yyyyy.', '..yyy..', '.yy.yy.', 'y.....y'], { y: this.pal.star, Y: '#fff6c0' })
    cv.overlay(s, this.pal.o)
  },
  decorate(cv, part, info) {
    const p = this.pal
    const cx = cv.w / 2
    if (part === 'intent_plate') return
    if (part === 'energy') return
    // きらきら（端の方だけ、文字にかからない所）。
    const marks = part === 'ready' ? [[14, 8], [cv.w - 15, 23]] : [[6, info.maxY - 5], [cv.w - 7, info.minY + 5]]
    for (const [x, y] of marks) this.sparkle(cv, x, y)
    if (part === 'combo') {
      const b = new Canvas(cv.w, cv.h)
      b.sprite(cx - 5, 0, ['rr......rr', 'rRr....rRr', 'rrrrkkrrrr', 'rRr....rRr', 'rr......rr'], { r: p.ribbon.mid, R: p.ribbon.light, k: p.ribbon.dark })
      cv.overlay(b, p.o)
    }
    if (part === 'tactical') {
      const h = new Canvas(cv.w, cv.h)
      h.sprite(1, 0, ['.hh.hh.', 'hHhhhhh', 'hhhhhhh', '.hhhhh.', '..hhh..', '...h...'], { h: p.heart, H: '#ffd0da' })
      cv.overlay(h, p.o)
    }
    if (part === 'ultimate') this.star(cv, cx - 3, 0)
  },
  /** READY は後ろにリボンの尾を描いてから本体を重ねる。 */
  under(cv, part) {
    if (part !== 'ready') return
    const p = this.pal
    paintShape(cv, ribbonMask(0, 7, cv.w - 1, cv.h - 8, 6), {
      rings: [p.o, p.ribbon],
      fill: gradient([[0, p.ribbon.light], [0.2, p.ribbon.mid], [0.75, p.ribbon.dark]]),
    })
  },
}

/**
 * 敵の行動を見ている間の操作UI（コンボ・戦技・奥義。2026-12-03）。既存の敵の汎用UI（ui/enemy/ の行動予告の下地・エナジー）と同じ、
 * 黒い石に深紅の縁と棘。上には角（つの）の紋章。READY は敵の表示では出さないので作らない。
 */
const ENEMY = {
  glow: '#ff5a6a',
  parts: ['combo', 'tactical', 'ultimate'],
  outDir: 'art/source/ui/enemy',
  pal: {
    o: '#07050a', stone: { light: '#6a6478', mid: '#3e3a4a', dark: '#1e1b26' }, groove: '#050307',
    red: { light: '#ff7a86', mid: '#d0283e', dark: '#6a0a1c' }, horn: { light: '#e8dcc8', mid: '#a8987e', dark: '#5a4c3a' },
  },
  fillFor(rings) {
    return fillOf([[0, '#2a1622'], [0.1, '#1c0e16'], [0.6, '#140a10'], [0.88, '#0c060a']], {
      rings, shadow: '#08040a',
      // 地に、ひび割れのような細い深紅の筋。
      pattern: (x, y, t) => (t > 0.2 && t < 0.85 && ((x * 7 + y * 13) % 41 === 0 || (x * 5 - y * 3 + 400) % 53 === 0) ? '#3a0c18' : null),
    })
  },
  plate(part) {
    const p = this.pal
    const rings = [p.o, p.stone, p.groove, p.red]
    return { mask: chamferMask(...BOX[part], 3), rings, fill: this.fillFor(rings.length) }
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    const cx = cv.w / 2
    // 四隅の深紅の棘（外へ向かって尖る）。
    corners(cv, box, ['R...', '.Rr.', '.rD.', '....'], { R: p.red.light, r: p.red.mid, D: p.red.dark }, p.o, -1)
    // 左右の小さな棘。
    sides(cv, box, ['..rr', 'RrrD', '..rr'], { R: p.red.light, r: p.red.mid, D: p.red.dark }, p.o)
    // 上の紋章: 角（つの）。奥義は大きく、間に赤い宝石。
    const horns = part === 'ultimate'
      ? ['H........H', 'Hh......hH', '.Hh....hH.', '..HhhhhH..']
      : ['H......H', '.Hh..hH.', '..HhhH..']
    const w = horns[0].length
    stamp(cv, Math.round(cx - w / 2), 0, horns, { H: p.horn.light, h: p.horn.mid }, p.o)
    if (part === 'ultimate') gem(cv, cx, 3, { o: p.o, ...p.red })
    if (part === 'tactical') cv.set(Math.floor(cx), 2, p.red.light)
  },
}

// 断絶鎌魔カイン: 錆びた鉄の枠に深紅の線。上に大鎌の刃（三日月）、四隅にちぎれた布のような棘。
const CAIN = {
  glow: '#e0344a',
  pal: {
    o: '#07050a', iron: { light: '#9a94a4', mid: '#5c5766', dark: '#2a2732' }, groove: '#050307',
    red: { light: '#ff6a70', mid: '#c8203a', dark: '#5e0a1a' }, bone: { light: '#f0e8dc', mid: '#b4a898', dark: '#6a5e52' },
    gold: { light: '#fff0b0', mid: '#ffd36b', dark: '#a8781e' },
  },
  fillFor(rings) {
    return fillOf([[0, '#2c2230'], [0.1, '#1e1722'], [0.6, '#15101a'], [0.88, '#0d0a10']], {
      rings, shadow: '#08060a',
      // 地に、裂け目のような斜めの深紅の筋。
      pattern: (x, y, t) => (t > 0.2 && t < 0.85 && (x * 3 + y * 11) % 47 === 0 ? '#3a0e1c' : null),
    })
  },
  plate(part, W, H) {
    const p = this.pal
    if (part === 'energy') return { mask: circleMask(18, 18, 16.5), rings: [p.o, p.iron, p.iron, p.groove, p.red], fill: this.fillFor(5) }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 3), rings: [p.o, p.iron, p.groove], fill: this.fillFor(3) }
    const rings = [p.o, p.iron, part === 'ultimate' ? p.gold : p.groove, p.red]
    return { mask: chamferMask(...BOX[part], 3), rings, fill: this.fillFor(rings.length) }
  },
  decorate(cv, part, info, box) {
    const p = this.pal
    if (part === 'energy' || part === 'intent_plate' || !box) return
    const cx = cv.w / 2
    corners(cv, box, ['R...', '.Rr.', '.rD.', '....'], { R: p.red.light, r: p.red.mid, D: p.red.dark }, p.o, -1)
    // 上の紋章: 大鎌の刃（左へ反った三日月）。奥義は大きく、根元に赤い宝石。
    const blade = part === 'ultimate'
      ? ['..BBBBBBBB..', '.BbrrrrrrbB.', 'Bb........bB', 'B..........B']
      : ['.BBBBBB.', 'Bbrrrr bB'.replace(' ', ''), 'B......B']
    const w = blade[0].length
    stamp(cv, Math.round(cx - w / 2), 0, blade, { B: p.bone.light, b: p.bone.mid, r: p.red.mid }, p.o)
    if (part === 'ultimate') gem(cv, cx, 3, { o: p.o, ...p.red })
  },
}

// 2026-12-14 戦闘用の宝石と紋章。文字とコストはゲーム側で重ねる。
// セラの炎、シオンの二相、カインの角、ミレイユの盾、ユノの葉、ライラの音符、つかさのハート。
const crests = {
  default_frame: ['46240c','97521c','edaf45','ffed9a', ['....w....','...whg...','..whchg..','.whcccsg.','..whcsg..','...whg...','....g....']],
  default: ['581625','ad2220','ff6127','ffdf68', ['.....h...','....wh...','..c.hhc..','..chwhcc.','.chwwwhc.','.shwhhcs.','..scccs..']],
  striker_shion: ['182256','34459c','419dfa','a2f7ff', ['....w....','..hwwgc..','.hw..rgc.','.hwcrrrg.','.hccr..g.','..crrgg..','....g....']],
  striker_cain: ['380f29','841739','e62d44','ff9980', ['w.......w','wh..g..hw','.hgcwcgh.','.schwhcs.','..cwgwc..','...hch...','....c....']],
  guardian_mireille: ['082b58','095eae','2bc5ff','b4ffff', ['....w....','.wwwgwww.','.ghcwcsg.','.gwwwwwg.','..gcwsg..','...gwg...','....g....']],
  tactician_yuno: ['102f21','216335','76c735','deff87', ['......hhw','...hhwhc.','..hhwhcs.','.hcwhcs..','.cwhcs...','.whss....','w........']],
  enhancer_lyra: ['361357','6426a6','c56eff','ffc7ff', ['...wwwwg.','...g..wg.','...g...g.','...g..wh.','..wh.whc.','.whc..c..','..c......']],
  tutorial_tsukasa: ['57162f','bb3066','ff6298','ffc7db', ['..wh.wh..','.whchhhc.','.hccwccc.','.chcccsc.','..chcsc..','...ccc...','....s....']],
}

function battleEmblem(cv, id, part) {
  const [dark, shade, color, light, crest] = crests[id]
  const ink = '#120c1c', white = '#fffde5', gold = '#ecb34e', glint = '#fff1a8', bronze = '#8a481f'
  const colors = { w: white, g: gold, h: '#'+light, c: '#'+color, s: '#'+shade, r: '#ff6056' }
  const enamel = ['#'+dark, '#'+shade, '#'+color, '#'+light]
  const energy = part === 'energy', royal = part === 'ultimate'
  const cx = cv.w / 2, cy = cv.h / 2
  const metal = (lit, facet) => lit ? (facet ? glint : gold) : (facet ? gold : bronze)
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const dx = x + .5 - cx, dy = y + .5 - cy
    const u = Math.abs(dx), v = Math.abs(dy)
    const facet = dx * dy > 0
    const bright = dy + dx / 2 < 0
    let pixel
    if (energy) {
      const r = Math.max(u, v, (u + v) * .7)
      const cut = Math.abs(u - v)
      if (r > 17) continue
      if (r > 16 || (cut < .6 && r > 12)) pixel = ink
      else if (r > 15) pixel = metal(bright, facet)
      else if (r > 12) pixel = enamel[(r > 13.5 ? 2 : 1) + Number(facet)]
      else if (r > 11) pixel = bright ? bronze : glint
      else if (r > 10) pixel = ink
      else pixel = enamel[Number(dy < -5)]
    } else {
      // 切り子状の地。奥義は高い両翼と下端の宝石、戦技は両脇の矢羽で識別。
      const edge = Math.max(u - 18, v - 10, u + v - 23)
      if (edge > 1) continue
      if (edge > 0 || edge === -2) pixel = ink
      else if (edge > -2) pixel = metal(bright, facet)
      else if (edge > -4) pixel = enamel[royal ? 2 : Number(bright) + 1]
      else if (u + v >= 15) pixel = enamel[bright ? 1 : 0]
      else pixel = enamel[dy < 0 ? 1 : 0]
    }
    cv.set(x, y, pixel)
  }
  const layer = new Canvas(cv.w, cv.h)
  const wing = royal
    ? ['w........', 'wwg......', '.wggg....', '..wgggg..', '.whwggggg', '..whhwwgg', '...wchhww', '..wwhhccs', '...whccs.', '....gcs..']
    : ['...w..', '..whg.', '.whg..','whgc..','ghcc..','.ghg..','..ggg.','...g..']
  for (const flip of [false, true]) {
    const x = flip ? cv.w - wing[0].length : 0
    layer.sprite(x, royal ? 0 : cy - 4, wing, colors, { flip })
  }
  layer.sprite(cx - 4, 0, crest, colors)
  const gem = ['..w..','.whg.','whccg','.gsg.','..g..']
  layer.sprite(cx - 2, cv.h - 5, gem, colors)
  cv.overlay(layer, ink)
}

const THEMES = {
  enemy: ENEMY,
  default_frame: GENERIC,
  default: SERA,
  striker_shion: SHION,
  striker_cain: CAIN,
  guardian_mireille: MIREILLE,
  tactician_yuno: YUNO,
  enhancer_lyra: LYRA,
  tutorial_tsukasa: TSUKASA,
}

const only = process.argv[2]
for (const [id, theme] of Object.entries(THEMES)) {
  if (only && id !== only) continue
  for (const part of theme.parts ?? PARTS) {
    const [W, H] = SIZE[part]
    const cv = new Canvas(W, H)
    if (crests[id] && ['energy', 'tactical', 'ultimate'].includes(part)) {
      battleEmblem(cv, id, part)
      save(id, part, cv)
      continue
    }
    theme.under?.(cv, part)
    const { mask, rings, fill } = theme.plate(part, W, H)
    const info = paintShape(cv, mask, { rings, fill: fill ?? theme.fill })
    theme.decorate?.(cv, part, info, BOX[part])
    if (theme.outDir) saveTo(theme.outDir, part, cv)
    else save(id, part, cv)
    const n = cv.colors()
    if (n > 32) console.warn(`${id}/${part}: ${n} colors`)
  }
  console.log(`${id}: ${(theme.parts ?? PARTS).length} parts`)
}
