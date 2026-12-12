#!/usr/bin/env node
// ドット絵ではない大きな絵（きれいな立ち絵・きれいな顔絵・タイトルロゴ）を、表示用の WebP にする（2026-12-12）。
// PNG のままだと 1 枚 0.4〜2 MB あり、回線の遠い人には読み込みが重い。WebP（画質 90・透明はそのまま）で 1/5〜1/30 になる。
//   node tools/art-pipeline/to-webp.mjs --ffmpeg <ffmpeg の実行ファイル> [--only standing_hd|portraits_hd|logo] [--quality 90]
// 元の絵（PNG）は art/source/ に置いたまま（こちらが正本）。出力は src/Client/public/assets/ の同じ名前の .webp。
//   art/source/standing_hd/*.png   → assets/standing_hd/*.webp   （standing-hd.mjs が作る 600×870）
//   art/source/portraits_hd/*.png  → assets/portraits_hd/*.webp  （portrait-hd.mjs が作る 480×640）
//   art/source/ui/title/logo.png   → assets/ui/title/logo.webp   （key-logo.mjs が緑を抜いた絵を、横 880 に縮める）
// ロゴは画面で横 440（舞台の 1280 に対して）で出す。舞台は窓に合わせて拡大するので、その 2 倍（横 2560 の画面で等倍）を持つ。
// ドット絵（カード・戦闘キャラ・アイコンなど）は元から小さいので、ここでは扱わない。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readPng, writePng, createImage } from './png.mjs'

const args = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1]
if (!args.ffmpeg) {
  console.error('usage: node tools/art-pipeline/to-webp.mjs --ffmpeg <ffmpeg> [--only standing_hd|portraits_hd|logo] [--quality 90]')
  process.exit(1)
}
const QUALITY = Number(args.quality ?? 90)
const OUT = 'src/Client/public/assets'
const LOGO_WIDTH = 880

/** 面積平均でなめらかに縮める（半透明のふちは、色を透明度で重み付けして平均する。色のにじみ・暗いふちが出ない）。 */
function shrink(src, W) {
  const H = Math.round(src.height * W / src.width)
  const sx = src.width / W, sy = src.height / H
  const dst = createImage(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = x * sx, x1 = x0 + sx, y0 = y * sy, y1 = y0 + sy
    let r = 0, g = 0, b = 0, al = 0, area = 0
    for (let py = Math.floor(y0); py < Math.min(Math.ceil(y1), src.height); py++) {
      const wy = Math.min(py + 1, y1) - Math.max(py, y0)
      for (let px = Math.floor(x0); px < Math.min(Math.ceil(x1), src.width); px++) {
        const w = (Math.min(px + 1, x1) - Math.max(px, x0)) * wy
        const i = (py * src.width + px) * 4
        const a = (src.data[i + 3] / 255) * w
        r += src.data[i] * a; g += src.data[i + 1] * a; b += src.data[i + 2] * a; al += a; area += w
      }
    }
    if (!area || al <= 0) continue
    const o = (y * W + x) * 4
    dst.data[o] = Math.round(r / al); dst.data[o + 1] = Math.round(g / al); dst.data[o + 2] = Math.round(b / al)
    dst.data[o + 3] = Math.round((al / area) * 255)
  }
  return dst
}

/** PNG を WebP にする（色は画質 QUALITY、透明度は劣化なし）。source は大きさを比べる元の絵（縮めてから渡す時に指定する）。 */
function encode(png, webp, source = png) {
  fs.mkdirSync(path.dirname(webp), { recursive: true })
  execFileSync(args.ffmpeg, ['-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', String(QUALITY),
    '-compression_level', '6', '-preset', 'picture', webp])
  const before = fs.statSync(source).size, after = fs.statSync(webp).size
  console.log(`${webp}  ${(before / 1024).toFixed(0)} KB → ${(after / 1024).toFixed(0)} KB`)
  return [before, after]
}

const total = [0, 0]
const add = ([before, after]) => { total[0] += before; total[1] += after }

for (const dir of ['standing_hd', 'portraits_hd']) {
  if (args.only && args.only !== dir) continue
  const srcDir = path.join('art/source', dir)
  for (const file of fs.readdirSync(srcDir).filter(name => name.endsWith('.png')).sort()) {
    add(encode(path.join(srcDir, file), path.join(OUT, dir, file.replace(/\.png$/, '.webp'))))
  }
}

if (!args.only || args.only === 'logo') {
  const src = 'art/source/ui/title/logo.png'
  const small = path.join(os.tmpdir(), `rcg-logo-${process.pid}.png`)
  try {
    writePng(small, shrink(readPng(src), LOGO_WIDTH))
    add(encode(small, path.join(OUT, 'ui/title/logo.webp'), src))
  } finally {
    fs.rmSync(small, { force: true })
  }
}

console.log(`合計 ${(total[0] / 1024 / 1024).toFixed(2)} MB → ${(total[1] / 1024 / 1024).toFixed(2)} MB`)
