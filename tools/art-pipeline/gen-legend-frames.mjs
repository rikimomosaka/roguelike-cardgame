#!/usr/bin/env node
// レジェンダリーカードの枠（cards/frames/legend）をコードで描く。
//   node tools/art-pipeline/gen-legend-frames.mjs
//   node tools/art-pipeline/build-assets.mjs cards/frames/legend
//
// レジェンダリーはカード全面が絵なので、枠はいちばん外の縁だけ（内側は透明）。
// 縁はクラスの色の帯と、その内側の金の線。四隅に金の飾りを置く（金 = レジェンダリーの色）。
// 出力は 112×157 の原寸（asset-rules.mjs では native 扱い）。
import fs from 'node:fs'
import path from 'node:path'
import { writePng } from './png.mjs'
import { Canvas } from './lib/draw.mjs'

const W = 112, H = 157
const OUT = 'art/source/cards/frames/legend'

/** クラスの色（src/Client/src/styles/tokens.css の --class-*）。 */
const CLASS_COLORS = {
  striker: '#d9533f',
  guardian: '#38a7b7',
  tactician: '#8ebc45',
  enhancer: '#9267d3',
  universal: '#e2d3a0',
}
const OUTLINE = '#1a0f08'
const GOLD_LIGHT = '#fff3b8', GOLD = '#ffd866', GOLD_DARK = '#a8802a'

const mix = (a, b, t) => '#' + [1, 3, 5].map(i => {
  const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16)
  return Math.round(x + (y - x) * t).toString(16).padStart(2, '0')
}).join('')

/** 角を 2 ドット落とした四角の、外から何ドット目か（外は -1）。 */
function ringOf(x, y) {
  const d = Math.min(x, y, W - 1 - x, H - 1 - y)
  const cx = Math.min(x, W - 1 - x), cy = Math.min(y, H - 1 - y)
  if (cx + cy < 2) return -1 // 角の欠け
  if (cx + cy === 2 && d === 0) return 0
  return d
}

function draw(color) {
  const cv = new Canvas(W, H)
  const light = mix(color, '#ffffff', 0.4), dark = mix(color, '#000000', 0.45)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ring = ringOf(x, y)
    if (ring < 0 || ring > 5) continue
    // 左上から光が当たる（上・左の辺は明るく、下・右の辺は暗く）。
    const lit = (y === ring && x >= ring && x <= W - 1 - ring) || (x === ring && y >= ring && y <= H - 1 - ring)
    const c = ring === 0 ? OUTLINE
      : ring === 1 ? (lit ? light : color)
      : ring === 2 ? color
      : ring === 3 ? (lit ? color : dark)
      : ring === 4 ? (lit ? GOLD_LIGHT : GOLD_DARK)
      : OUTLINE
    cv.set(x, y, c)
  }
  // 四隅の金の飾り: 角を包む L 字と、その内側の小さな菱形。
  const corner = (fx, fy) => {
    const X = n => (fx ? W - 1 - n : n), Y = n => (fy ? H - 1 - n : n)
    for (let n = 1; n <= 11; n++) for (let t = 1; t <= 3; t++) {
      if (n + t < 4) continue // 角の欠けに合わせる
      const tone = t === 1 ? GOLD_LIGHT : t === 2 ? GOLD : GOLD_DARK
      cv.set(X(n), Y(t), tone)
      cv.set(X(t), Y(n), tone)
    }
    for (const [n, t] of [[12, 1], [12, 2], [12, 3], [1, 12], [2, 12], [3, 12]]) cv.set(X(n), Y(t), OUTLINE)
    // 菱形（縁の内側へ 1 つ飛び出す宝石）。
    for (const [dx, dy, tone] of [[6, 6, GOLD_LIGHT], [5, 6, GOLD], [7, 6, GOLD], [6, 5, GOLD], [6, 7, GOLD_DARK]]) cv.set(X(dx), Y(dy), tone)
    for (const [dx, dy] of [[4, 6], [8, 6], [6, 4], [6, 8], [5, 5], [7, 5], [5, 7], [7, 7]]) if (!cv.filled(X(dx), Y(dy)) || dx > 5 || dy > 5) cv.set(X(dx), Y(dy), OUTLINE)
  }
  corner(false, false); corner(true, false); corner(false, true); corner(true, true)
  return cv
}

fs.mkdirSync(OUT, { recursive: true })
for (const [id, color] of Object.entries(CLASS_COLORS)) {
  const cv = draw(color)
  writePng(path.join(OUT, `${id}.png`), cv.img)
  console.log(id, cv.colors(), 'colors')
}
