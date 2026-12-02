#!/usr/bin/env node
// 会話・奥義のカットインで使う「きれいな立ち絵」（ドット絵にしない版、2026-12-02）を作る。
// ドット絵の立ち絵（art/source/standing/、200×290 を 3 倍表示）と同じ原画・同じ置き方で、600×870 に縮小する。
// 縮小は面積平均（半透明のふちも残す）。表示側は image-rendering: auto で出す。
//   node tools/art-pipeline/standing-hd.mjs [id]
// 原画（背景を抜いたもの）は art-work/（git 管理外）にある。出力は art/source/standing_hd/ と表示用の
// src/Client/public/assets/standing_hd/ の両方に書く（変換しないので同じもの）。
import fs from 'node:fs'
import path from 'node:path'
import { readPng, writePng, createImage, stats } from './png.mjs'

const W = 600, H = 870, MARGIN = 6
/**
 * 原画と最大の高さ（ドット絵の立ち絵の --max-h の 3 倍。省略時はキャンバスいっぱい）。
 * ドット絵と同じ縮尺になるので、会話での位置・大きさは変わらない。
 */
const SOURCES = {
  default: { src: 'art-work/sera/concept/concept_02_keyed.png' },
  striker_shion: { src: 'art-work/standing/shion_keyed.png', maxH: 243 * 3 },
  guardian_mireille: { src: 'art-work/heroes3/mireille_keyed.png' },
  tactician_yuno: { src: 'art-work/heroes3/yuno_keyed.png' },
  enhancer_lyra: { src: 'art-work/heroes3/lyra_keyed.png' },
  tsukasa: { src: 'art-work/standing/tsukasa_keyed.png', maxH: 270 * 3 },
}

function fitSmooth(src, maxH) {
  const b = stats(src).bounds
  const cw = b.maxX - b.minX + 1, ch = b.maxY - b.minY + 1
  const scale = Math.min((maxH ?? H - MARGIN * 2) / ch, (W - 6) / cw, 1)
  const tw = Math.round(cw * scale), th = Math.round(ch * scale)
  const dst = createImage(W, H)
  const ox = Math.floor((W - tw) / 2), oy = H - MARGIN - th
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const sx0 = b.minX + x / scale, sx1 = b.minX + (x + 1) / scale
    const sy0 = b.minY + y / scale, sy1 = b.minY + (y + 1) / scale
    let r = 0, g = 0, bl = 0, al = 0, area = 0
    for (let sy = Math.floor(sy0); sy < Math.min(Math.ceil(sy1), b.maxY + 1); sy++) {
      const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0)
      for (let sx = Math.floor(sx0); sx < Math.min(Math.ceil(sx1), b.maxX + 1); sx++) {
        const w = (Math.min(sx + 1, sx1) - Math.max(sx, sx0)) * wy
        const i = (sy * src.width + sx) * 4
        const a = (src.data[i + 3] / 255) * w
        r += src.data[i] * a; g += src.data[i + 1] * a; bl += src.data[i + 2] * a
        al += a; area += w
      }
    }
    if (!area || al <= 0) continue
    const o = ((oy + y) * W + ox + x) * 4
    dst.data[o] = Math.round(r / al); dst.data[o + 1] = Math.round(g / al); dst.data[o + 2] = Math.round(bl / al)
    dst.data[o + 3] = Math.round((al / area) * 255)
  }
  return { dst, scale }
}

const only = process.argv[2]
for (const [id, { src, maxH }] of Object.entries(SOURCES)) {
  if (only && id !== only) continue
  if (!fs.existsSync(src)) { console.warn(`skip ${id}: ${src} がありません`); continue }
  const { dst, scale } = fitSmooth(readPng(src), maxH)
  for (const dir of ['art/source/standing_hd', 'src/Client/public/assets/standing_hd']) {
    fs.mkdirSync(dir, { recursive: true })
    writePng(path.join(dir, `${id}.png`), dst)
  }
  console.log(`${id}: scale ${scale.toFixed(3)}`)
}
