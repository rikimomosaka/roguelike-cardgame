#!/usr/bin/env node
// 画像の一部を拡大して、画素の境目に格子を引いた確認用の画像を作る（ドット絵の手修正用）。
//   node tools/art-pipeline/zoom.mjs --in src.png --out zoom.png --x 95 --y 50 --w 64 --h 56 [--scale 12]
import { readPng, writePng, createImage } from './png.mjs'
const a = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1]
const src = readPng(a.in)
const X = Number(a.x), Y = Number(a.y), W = Number(a.w), H = Number(a.h), S = Number(a.scale ?? 12)
const out = createImage(W * S, H * S)
for (let y = 0; y < H * S; y++) for (let x = 0; x < W * S; x++) {
  const sx = X + Math.floor(x / S), sy = Y + Math.floor(y / S)
  const o = (y * out.width + x) * 4
  const grid = x % S === 0 || y % S === 0
  const major = (Math.floor(x / S) % 8 === 0 && x % S === 0) || (Math.floor(y / S) % 8 === 0 && y % S === 0)
  let r = 40, g = 40, b = 48, al = 255
  if (sx >= 0 && sy >= 0 && sx < src.width && sy < src.height) {
    const i = (sy * src.width + sx) * 4
    if (src.data[i + 3] > 0) { r = src.data[i]; g = src.data[i + 1]; b = src.data[i + 2] }
  }
  if (grid) { const k = major ? 0.45 : 0.75; r *= k; g *= k; b *= k }
  out.data[o] = r; out.data[o + 1] = g; out.data[o + 2] = b; out.data[o + 3] = al
}
writePng(a.out, out)
console.log(`zoom ${a.in} (${X},${Y}) ${W}x${H} x${S} -> ${a.out}`)
