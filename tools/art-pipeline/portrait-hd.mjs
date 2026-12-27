#!/usr/bin/env node
// キャラの顔絵（portraits/<id>.png、120×160 のドット絵）の「きれいな版」を作る（2026-12-02）。
// ドット絵の顔絵がどの範囲を切り出したものかを原画から探し（縮めた原画と顔絵の色の差が一番小さい切り出し）、
// 同じ範囲を 480×640 になめらかに縮小する。キャラ選択・実績（図鑑）の画面で使う。
//   node tools/art-pipeline/portrait-hd.mjs [id]
// 原画（背景を抜いたもの）は art-work/（git 管理外）。出力は art/source/portraits_hd/（PNG。こちらが正本）。
// 表示用（src/Client/public/assets/portraits_hd/*.webp）は、この後に tools/art-pipeline/to-webp.mjs で作る（2026-12-12〜）。
import fs from 'node:fs'
import path from 'node:path'
import { readPng, writePng, createImage } from './png.mjs'

const W = 480, H = 640
const SOURCES = {
  default: 'art-work/sera/concept/concept_02_keyed.png',
  striker_shion: 'art-work/standing/shion_keyed.png',
  guardian_mireille: 'art/source/_prototypes/2026-12-26-mireille-standing/01-concept02/keyed.png',
  tactician_yuno: 'art-work/heroes3/yuno_keyed.png',
  enhancer_lyra: 'art-work/heroes3/lyra_keyed.png',
  striker_cain: 'art-work/reaper/work/keyed.png',
  tutorial_tsukasa: 'art-work/tsukasa/concept_2_keyed.png',
}

/** 1/k に縮める（面積平均）。透明は alpha 0。 */
function shrink(img, k) {
  const w = Math.floor(img.width / k), h = Math.floor(img.height / k)
  const out = { width: w, height: h, data: new Float32Array(w * h * 4) }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, al = 0
    for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) {
      const i = ((y * k + yy) * img.width + x * k + xx) * 4
      const a = img.data[i + 3] / 255
      r += img.data[i] * a; g += img.data[i + 1] * a; b += img.data[i + 2] * a; al += a
    }
    const o = (y * w + x) * 4
    out.data[o + 3] = al / (k * k)
    if (al > 0) { out.data[o] = r / al; out.data[o + 1] = g / al; out.data[o + 2] = b / al }
  }
  return out
}

/** 顔絵の不透明な画素（間引き）について、切り出し (x0, y0, 幅 cw) との色の差。 */
function cost(P, O, k, x0, y0, cw, step) {
  const s = cw / P.width
  let sum = 0, n = 0
  for (let py = 0; py < P.height; py += step) for (let px = 0; px < P.width; px += step) {
    const pi = (py * P.width + px) * 4
    if (P.data[pi + 3] < 128) continue
    const ox = Math.floor((x0 + (px + 0.5) * s) / k), oy = Math.floor((y0 + (py + 0.5) * s) / k)
    n++
    if (ox < 0 || oy < 0 || ox >= O.width || oy >= O.height) { sum += 300; continue }
    const oi = (oy * O.width + ox) * 4
    if (O.data[oi + 3] < 0.5) { sum += 300; continue }
    sum += Math.abs(P.data[pi] - O.data[oi]) + Math.abs(P.data[pi + 1] - O.data[oi + 1]) + Math.abs(P.data[pi + 2] - O.data[oi + 2])
  }
  return sum / Math.max(1, n)
}

function find(P, src) {
  const O8 = shrink(src, 8), O4 = shrink(src, 4), O2 = shrink(src, 2)
  let best = { c: Infinity }
  for (let cw = 360; cw <= 1100; cw += 24) for (let y0 = -200; y0 <= 900; y0 += 16) for (let x0 = -300; x0 <= 900; x0 += 16) {
    const c = cost(P, O8, 8, x0, y0, cw, 4)
    if (c < best.c) best = { c, x0, y0, cw }
  }
  const refine = (O, k, dw, dxy, sw, sxy, step) => {
    const c0 = best
    for (let cw = c0.cw - dw; cw <= c0.cw + dw; cw += sw) for (let y0 = c0.y0 - dxy; y0 <= c0.y0 + dxy; y0 += sxy) for (let x0 = c0.x0 - dxy; x0 <= c0.x0 + dxy; x0 += sxy) {
      const c = cost(P, O, k, x0, y0, cw, step)
      if (c < best.c) best = { c, x0, y0, cw }
    }
  }
  refine(O4, 4, 24, 16, 4, 4, 2)
  refine(O2, 2, 4, 4, 1, 1, 1)
  return best
}

/** 切り出しを W×H になめらかに縮める（範囲の外・透明は透明のまま）。 */
function render(src, { x0, y0, cw }) {
  const s = cw / W
  const dst = createImage(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx0 = x0 + x * s, sx1 = sx0 + s, sy0 = y0 + y * s, sy1 = sy0 + s
    let r = 0, g = 0, b = 0, al = 0, area = 0
    for (let sy = Math.max(0, Math.floor(sy0)); sy < Math.min(Math.ceil(sy1), src.height); sy++) {
      const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0)
      for (let sx = Math.max(0, Math.floor(sx0)); sx < Math.min(Math.ceil(sx1), src.width); sx++) {
        const w = (Math.min(sx + 1, sx1) - Math.max(sx, sx0)) * wy
        const i = (sy * src.width + sx) * 4
        const a = (src.data[i + 3] / 255) * w
        r += src.data[i] * a; g += src.data[i + 1] * a; b += src.data[i + 2] * a; al += a; area += w
      }
    }
    // 切り出しが原画の外にかかる所は面積を 1 画素分として数える（透明として扱う）。
    const full = s * s
    if (al <= 0) continue
    const o = (y * W + x) * 4
    dst.data[o] = Math.round(r / al); dst.data[o + 1] = Math.round(g / al); dst.data[o + 2] = Math.round(b / al)
    dst.data[o + 3] = Math.round(Math.min(1, al / Math.max(area, full)) * 255)
  }
  return dst
}

const only = process.argv[2]
for (const [id, file] of Object.entries(SOURCES)) {
  if (only && id !== only) continue
  if (!fs.existsSync(file)) { console.warn(`skip ${id}: ${file} がありません`); continue }
  const src = readPng(file)
  const P = readPng(path.join('art/source/portraits', `${id}.png`))
  const best = id === 'guardian_mireille' ? { x0: 160, y0: 195, cw: 720, c: 0 } : find(P, src)
  console.log(`${id}: crop x ${best.x0} y ${best.y0} w ${best.cw} (cost ${best.c.toFixed(1)})`)
  const out = render(src, best)
  const dir = 'art/source/portraits_hd'
  fs.mkdirSync(dir, { recursive: true })
  writePng(path.join(dir, `${id}.png`), out)
}
