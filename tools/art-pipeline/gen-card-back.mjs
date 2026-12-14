#!/usr/bin/env node
// カードの背面と、それを描いた山札・捨札・デッキのアイコンをコードで描く（2026-12-02）。
//   背面: art/source/cards/back/default.png（112×157、カードと同じ大きさ）
//   山札: art/source/icons/battle/pile_draw.png（32×32、背面がきれいに積まれた束）
//   捨札: art/source/icons/battle/pile_discard.png（32×32、青い背面が散らばった山）
//   デッキ: art/source/icons/system/deck.png（16×16、背面 2 枚を少しずらして重ねた形）
//   node tools/art-pipeline/gen-card-back.mjs && node tools/art-pipeline/build-assets.mjs cards/back && node tools/art-pipeline/build-assets.mjs icons/battle && node tools/art-pipeline/build-assets.mjs icons/system
import fs from 'node:fs'
import path from 'node:path'
import { writePng } from './png.mjs'
import { Canvas, paintShape, polygonMask, roundMask } from './lib/draw.mjs'

// タイトルの紺碧の地、銀の二重線、軌道と四芒星。小さいカードも同じ図案で描く。
const VIVID = { o: '#051331', edge: '#b9f6ff', blue: '#1165c9', silver: '#70caff', white: '#ffffff' }
function back(p, W, H) {
  const cv = new Canvas(W, H)
  const large = W > 32
  const rim = large ? [p.o, p.silver, p.edge, p.white, p.blue, '#082b70', p.edge, p.blue] : [p.o, p.silver]
  paintShape(cv, roundMask(0, 0, W - 1, H - 1, large ? 7 : 1), {
    rings: rim,
    fill(x, y) {
      const u = Math.abs(x + .5 - W / 2), v = Math.abs(y + .5 - H / 2)
      const r = Math.hypot(u, v)
      const scale = W / 112
      const stroke = large ? .65 : .48
      const arm = Math.max(u, v) + Math.min(u, v) * 4
      if (!large) {
        if (u < 1 && v <= H * .31 || v < 1 && u <= W * .35 || u + v <= W * .17) return p.white
        return Math.abs(r - W * .29) < .45 ? p.blue : '#06318a'
      }
      if (arm < 47) {
        const sameSide = (x < W / 2) === (y < H / 2)
        return sameSide === (u > v) ? p.white : p.silver
      }
      if (Math.abs(r - 33 * scale) < stroke) return p.edge
      if (Math.abs(r - 38) < stroke || Math.abs(r - 21) < stroke) return p.silver
      if (Math.abs(u - v) < 1 && r < 39) return p.edge
      if (Math.abs(u - v) < 2 && r < 24) return p.blue
      if (u === 45.5 || v === 68) return p.silver
      const a = 46 - u, b = 68 - v
      if (a >= 0 && b >= 0 && (a + b === 17.5 || a + b === 9.5 || Math.abs(a - b) < .7 && a < 14)) return p.edge
      if (Math.abs(u * 1.6 + Math.abs(v - 62) - 6) < 1) return p.silver
      return r < 25 ? '#1459af' : r < 38 ? '#093e93' : r < 54 ? '#072d76' : '#081e57'
    },
  })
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
save('art/source/cards/back', 'default', back(VIVID, 112, 157))

// 山札: 背面が 4 枚きれいに積まれた束（奥の札は縁だけ見える）。
{
  const cv = new Canvas(32, 32)
  const card = back(VIVID, 18, 25)
  for (let i = 3; i >= 0; i--) paste(cv, card, 6 + i * 2, 1 + i * 2)
  save('art/source/icons/battle', 'pile_draw', cv)
}

// 捨札: 鉄のごみ箱に、青い背面が扇のように突っ込まれている（元の絵の構図）。
{
  const cv = new Canvas(32, 32)
  const card = back(VIVID, 12, 17)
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
  const card = back(VIVID, 10, 14)
  paste(cv, card, 1, 0)
  paste(cv, card, 5, 2)
  save('art/source/icons/system', 'deck', cv)
}
