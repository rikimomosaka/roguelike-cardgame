#!/usr/bin/env node
// カードの背面と、それを描いた山札・墓地（捨札）・デッキのアイコンをコードで描く（2026-12-02）。
//   背面: art/source/cards/back/default.png（112×157、カードと同じ大きさ）
//   山札: art/source/icons/battle/pile_draw.png（32×32、背面がきれいに積まれた束）
//   墓地: art/source/icons/battle/pile_discard.png（32×32、使い終えて色あせた背面が散らばった山）
//   デッキ: art/source/icons/system/deck.png（16×16、背面 2 枚を少しずらして重ねた形）
//   node tools/art-pipeline/gen-card-back.mjs && node tools/art-pipeline/build-assets.mjs cards/back && node tools/art-pipeline/build-assets.mjs icons/battle && node tools/art-pipeline/build-assets.mjs icons/system
import fs from 'node:fs'
import path from 'node:path'
import { writePng } from './png.mjs'
import { Canvas, gradient, paintShape, polygonMask, roundMask } from './lib/draw.mjs'

/** 背面の配色: 夜の藍色に金の縁と紋章。色あせ版は墓地用。 */
const VIVID = {
  o: '#0a0604',
  gold: { light: '#ffe8a0', mid: '#d6a850', dark: '#7a5420' },
  line: '#120a1e',
  field: ['#3a3170', '#2c2558', '#221c46', '#191436'],
  lattice: '#2f2862',
  dot: '#b08a3e',
  crimson: { light: '#ff8a7a', mid: '#c03a44', dark: '#6a1828' },
  star: '#fff6d0',
}
const FADED = {
  o: '#0a0806',
  gold: { light: '#cfc2a0', mid: '#9a8a64', dark: '#54482e' },
  line: '#14121a',
  field: ['#4a4858', '#3c3a4a', '#302e3c', '#25232e'],
  lattice: '#36343f',
  dot: '#7a6e54',
  crimson: { light: '#b89a98', mid: '#7a5a60', dark: '#40303a' },
  star: '#d8d2c4',
}

const diamond = (cx, cy, rx, ry) => polygonMask([[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]])

/** カードと同じ大きさの背面。 */
function bigBack(pal) {
  const W = 112, H = 157
  const cv = new Canvas(W, H)
  const fieldFill = gradient(pal.field.map((c, i) => [i / pal.field.length, c]), 40)
  // 外枠（金の縁 2 ドット）→ 内側の暗い線 → 藍の地。
  const info = paintShape(cv, roundMask(0, 0, W - 1, H - 1, 6), {
    rings: [pal.o, pal.gold, pal.gold, pal.line, pal.line],
    fill: fieldFill,
  })
  const inField = (x, y) => info.depth(x, y) > 5
  // 地の菱形の格子模様と、交点の金の点。
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inField(x, y)) continue
    const u = x - 56 + (y - 78), v = x - 56 - (y - 78)
    const onLine = ((u % 12) + 12) % 12 === 0 || ((v % 12) + 12) % 12 === 0
    const node = ((u % 12) + 12) % 12 === 0 && ((v % 12) + 12) % 12 === 0
    if (node) cv.set(x, y, pal.dot)
    else if (onLine) cv.set(x, y, pal.lattice)
  }
  // 内側の細い金の額縁（四隅は菱形の飾り）。
  const inset = 9
  for (let x = inset; x <= W - 1 - inset; x++) { cv.set(x, inset, pal.gold.mid); cv.set(x, H - 1 - inset, pal.gold.dark) }
  for (let y = inset; y <= H - 1 - inset; y++) { cv.set(inset, y, pal.gold.mid); cv.set(W - 1 - inset, y, pal.gold.dark) }
  for (const [cx, cy] of [[inset, inset], [W - 1 - inset, inset], [inset, H - 1 - inset], [W - 1 - inset, H - 1 - inset]]) {
    paintShape(cv, diamond(cx + 0.5, cy + 0.5, 4, 4), { rings: [pal.o], fill: () => pal.gold.light })
  }
  // 中央の紋章: 金の大きな菱形 → 深紅の菱形 → 四方に伸びる星。
  const cx = 56, cy = 78
  paintShape(cv, diamond(cx, cy, 30, 42), { rings: [pal.o, pal.gold, pal.gold, pal.o], fill: gradient([[0, pal.field[0]], [0.5, pal.field[2]]], 40) })
  paintShape(cv, diamond(cx, cy, 20, 28), { rings: [pal.o, pal.gold], fill: gradient([[0, pal.crimson.mid], [0.55, pal.crimson.dark]], 30) })
  paintShape(cv, polygonMask([[cx, cy - 22], [cx + 4, cy - 4], [cx + 16, cy], [cx + 4, cy + 4], [cx, cy + 22], [cx - 4, cy + 4], [cx - 16, cy], [cx - 4, cy - 4]]), {
    rings: [pal.o, pal.gold],
    fill: (x, y) => (Math.abs(x + 0.5 - cx) < 1.5 || Math.abs(y + 0.5 - cy) < 1.5 ? pal.star : pal.gold.light),
  })
  // 菱形の上下の頂点から縁へ伸びる金の線。
  for (let y = inset + 1; y < cy - 42; y++) { cv.set(cx - 1, y, pal.gold.mid); cv.set(cx, y, pal.gold.dark) }
  for (let y = cy + 43; y < H - 1 - inset; y++) { cv.set(cx - 1, y, pal.gold.mid); cv.set(cx, y, pal.gold.dark) }
  return cv
}

/** アイコン用の小さな背面（大きい背面と同じ配色・同じ紋章を小さく描き直したもの）。 */
function miniBack(pal, W, H) {
  const cv = new Canvas(W, H)
  paintShape(cv, roundMask(0, 0, W - 1, H - 1, W >= 12 ? 2 : 1), {
    rings: W >= 12 ? [pal.o, pal.gold, pal.line] : [pal.o, pal.gold],
    fill: gradient(pal.field.map((c, i) => [i / pal.field.length, c]), H),
  })
  const cx = Math.floor(W / 2), cy = Math.floor(H / 2)
  if (W >= 12) {
    // 中央の菱形の紋章（深紅に金の縁、中心に星の光）。
    const r = Math.max(3, Math.floor(W / 3))
    paintShape(cv, diamond(cx, cy, r, r + 2), { rings: [pal.gold.mid], fill: () => pal.crimson.mid })
    cv.set(cx, cy, pal.star); cv.set(cx - 1, cy, pal.gold.light); cv.set(cx, cy - 1, pal.gold.light)
    cv.set(cx, cy + 1 - 1, pal.star)
  } else {
    cv.set(cx, cy, pal.gold.light); cv.set(cx - 1, cy, pal.gold.mid); cv.set(cx, cy - 1, pal.gold.mid); cv.set(cx, cy + 1, pal.gold.mid)
  }
  return cv
}

/** 画像を回して重ねる（最近傍。ドット絵の線がにじまない）。 */
function pasteRotated(dst, src, cx, cy, deg) {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
  const sx0 = src.w / 2, sy0 = src.h / 2
  const R = Math.ceil(Math.hypot(src.w, src.h) / 2) + 1
  for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy
    const sx = Math.floor(cos * dx + sin * dy + sx0), sy = Math.floor(-sin * dx + cos * dy + sy0)
    if (!src.filled(sx, sy) || !dst.in(x, y)) continue
    const i = (sy * src.w + sx) * 4
    dst.img.data.set(src.img.data.subarray(i, i + 4), (y * dst.w + x) * 4)
  }
}

function paste(dst, src, x0, y0) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    if (!src.filled(x, y) || !dst.in(x0 + x, y0 + y)) continue
    const i = (y * src.w + x) * 4
    dst.img.data.set(src.img.data.subarray(i, i + 4), ((y0 + y) * dst.w + x0 + x) * 4)
  }
}

function save(dir, id, cv) {
  fs.mkdirSync(dir, { recursive: true })
  writePng(path.join(dir, `${id}.png`), cv.img, { palette: true })
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ mode: 'native' }) + '\n')
  console.log(`${dir}/${id}.png (${cv.colors()} colors)`)
}

// 背面。
save('art/source/cards/back', 'default', bigBack(VIVID))

// 山札: 背面が 4 枚きれいに積まれた束（奥の札は縁だけ見える）。
{
  const cv = new Canvas(32, 32)
  const card = miniBack(VIVID, 18, 25)
  for (let i = 3; i >= 0; i--) paste(cv, card, 6 + i * 2, 1 + i * 2)
  save('art/source/icons/battle', 'pile_draw', cv)
}

// 墓地: 鉄のごみ箱に、使い終えて色あせた背面が扇のように突っ込まれている（元の絵の構図）。
{
  const cv = new Canvas(32, 32)
  const card = miniBack(FADED, 12, 17)
  pasteRotated(cv, card, 10, 11, -24)
  pasteRotated(cv, card, 22, 11, 22)
  pasteRotated(cv, card, 16, 9, -2)
  const steel = { light: '#d8dde6', mid: '#9aa2b2', dark: '#4e5566' }
  // 箱の本体（上が広い台形）、縦の筋、上の縁。
  const body = paintShape(cv, polygonMask([[4.5, 17], [27.5, 17], [25, 31.5], [7, 31.5]]), {
    rings: [VIVID.o, steel],
    fill: (x, y, t) => ([10, 16, 22].includes(x) ? '#3c4252' : [11, 17, 23].includes(x) ? '#8890a2' : t < 0.15 ? '#7a8294' : t < 0.6 ? '#636b7c' : '#4a5160'),
  })
  void body
  paintShape(cv, roundMask(3, 15, 28, 18, 1), { rings: [VIVID.o], fill: (x, y) => (y === 16 ? steel.light : steel.mid) })
  save('art/source/icons/battle', 'pile_discard', cv)
}

// デッキ（上部バー）: 背面 2 枚を少しずらして重ねた形。
{
  const cv = new Canvas(16, 16)
  const card = miniBack(VIVID, 10, 14)
  paste(cv, card, 1, 0)
  paste(cv, card, 5, 2)
  save('art/source/icons/system', 'deck', cv)
}
