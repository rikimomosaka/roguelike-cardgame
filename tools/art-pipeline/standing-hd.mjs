#!/usr/bin/env node
// 会話・奥義のカットインで使う「きれいな立ち絵」（ドット絵にしない版、2026-12-02）を作る。
// ドット絵の立ち絵（art/source/standing/、200×290 を 3 倍表示）と同じ原画・同じ置き方で、600×870 に縮小する。
// 縮小は面積平均（半透明のふちも残す）。表示側は image-rendering: auto で出す。
//   node tools/art-pipeline/standing-hd.mjs [id] [--out <書き出し先>]
// 原画（背景を抜いたもの）は art-work/（git 管理外）にある。出力は art/source/standing_hd/（PNG。こちらが正本）。
// 表示用（src/Client/public/assets/standing_hd/*.webp）は、この後に tools/art-pipeline/to-webp.mjs で作る（2026-12-12〜）。
// 描き直した絵（シオン・リラ・つかさの立ち姿）は、原画が art/source/v2/actors/ にあり、置き方は lib/standing-pose.mjs の表で決める。
// 採用した正本と WebP は試作の絵そのもの（art/source/_prototypes/2026-12-26-proportions/）。ここで作り直すと、置き方は同じで、縮め方の違いの分だけ画素が変わる。
import fs from 'node:fs'
import path from 'node:path'
import { readPng, writePng, createImage, stats } from './png.mjs'
import { POSED, cleanAlpha, posedPlacement, renderPosed } from './lib/standing-pose.mjs'

const W = 600, H = 870, MARGIN = 6
const argv = process.argv.slice(2)
const outAt = argv.indexOf('--out')
const OUT_DIR = outAt < 0 ? 'art/source/standing_hd' : argv.splice(outAt, 2)[1]
/**
 * 原画と最大の高さ（ドット絵の立ち絵の --max-h の 3 倍。省略時はキャンバスいっぱい）。
 * ドット絵と同じ縮尺になるので、会話での位置・大きさは変わらない。
 */
const SOURCES = {
  default: { src: 'art-work/sera/concept/concept_02_keyed.png' },
  guardian_mireille: { src: 'art-work/heroes3/mireille_keyed.png' },
  tactician_yuno: { src: 'art-work/heroes3/yuno_keyed.png' },
  striker_cain: { src: 'art-work/reaper/work/keyed.png' },
  // 会話の表情差分と同じ置き方の、前からの絵（会話・チュートリアル・旧 UI が使う）。新しい立ち姿は POSED の tutorial_tsukasa。
  tsukasa: { src: 'art-work/standing/tsukasa_keyed.png', maxH: 270 * 3 },
}

/** 置き方（縮尺と、原画の内容の左上 → 出力の位置）を元の絵の内容の範囲から決める。 */
function placement(src, maxH) {
  const b = stats(src).bounds
  const cw = b.maxX - b.minX + 1, ch = b.maxY - b.minY + 1
  const scale = Math.min((maxH ?? H - MARGIN * 2) / ch, (W - 6) / cw, 1)
  const tw = Math.round(cw * scale), th = Math.round(ch * scale)
  return { scale, bx: b.minX, by: b.minY, ox: Math.floor((W - tw) / 2), oy: H - MARGIN - th }
}

/** 決めた置き方で、出力のキャンバス全体を面積平均で塗る（差分の絵は元の絵と同じ置き方を使う）。 */
function render(src, { scale, bx, by, ox, oy }) {
  const dst = createImage(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx0 = bx + (x - ox) / scale, sx1 = bx + (x - ox + 1) / scale
    const sy0 = by + (y - oy) / scale, sy1 = by + (y - oy + 1) / scale
    if (sx1 <= 0 || sy1 <= 0 || sx0 >= src.width || sy0 >= src.height) continue
    let r = 0, g = 0, bl = 0, al = 0, area = 0
    for (let sy = Math.max(0, Math.floor(sy0)); sy < Math.min(Math.ceil(sy1), src.height); sy++) {
      const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0)
      for (let sx = Math.max(0, Math.floor(sx0)); sx < Math.min(Math.ceil(sx1), src.width); sx++) {
        const w = (Math.min(sx + 1, sx1) - Math.max(sx, sx0)) * wy
        const i = (sy * src.width + sx) * 4
        const a = (src.data[i + 3] / 255) * w
        r += src.data[i] * a; g += src.data[i + 1] * a; bl += src.data[i + 2] * a
        al += a; area += w
      }
    }
    if (!area || al <= 0) continue
    const o = (y * W + x) * 4
    dst.data[o] = Math.round(r / al); dst.data[o + 1] = Math.round(g / al); dst.data[o + 2] = Math.round(bl / al)
    dst.data[o + 3] = Math.round((al / area) * 255)
  }
  return dst
}

/**
 * 表情差分（元の絵に顔の位置を合わせ済みの原画。tools/art-pipeline/align-to.mjs）。
 * 元の絵と同じ置き方で描くので、表情を切り替えても顔が動かない。
 */
const VARIANTS = {
  tsukasa: {
    smile: 'art-work/tsukasa/expr/cheer_aligned.png',
    gentle: 'art-work/tsukasa/expr/peace_aligned.png',
    wink: 'art-work/tsukasa/expr/wink_aligned.png',
    surprise: 'art-work/tsukasa/expr/surprise_aligned.png',
    trouble: 'art-work/tsukasa/expr/trouble_aligned.png',
  },
}

const write = (name, img) => {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  writePng(path.join(OUT_DIR, `${name}.png`), img)
}

const only = argv[0]
for (const [id, pose] of Object.entries(POSED)) {
  if (only && id !== only) continue
  const picture = cleanAlpha(readPng(pose.src))
  const place = posedPlacement(picture, pose)
  write(id, renderPosed(picture, place))
  console.log(`${id}: scale ${place.scale.toFixed(3)}（描き直した絵）`)
}
for (const [id, { src, maxH }] of Object.entries(SOURCES)) {
  if (only && id !== only) continue
  if (!fs.existsSync(src)) { console.warn(`skip ${id}: ${src} がありません`); continue }
  const place = placement(readPng(src), maxH)
  write(id, render(readPng(src), place))
  console.log(`${id}: scale ${place.scale.toFixed(3)}`)
  for (const [expression, file] of Object.entries(VARIANTS[id] ?? {})) {
    if (!fs.existsSync(file)) { console.warn(`skip ${id}_${expression}: ${file} がありません`); continue }
    write(`${id}_${expression}`, render(readPng(file), place))
    console.log(`  ${id}_${expression}`)
  }
}
