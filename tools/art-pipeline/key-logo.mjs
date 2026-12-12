#!/usr/bin/env node
// タイトルロゴの緑背景（#00FF00）を抜く。キャラ用の key.mjs と違い、縁を半透明でなめらかに残す（ドット絵ではない絵のため）。
//   node tools/art-pipeline/key-logo.mjs --in art/source/ui/title/the-karmic-summoner-concept.png --out art/source/ui/title/logo.png
// 表示用（src/Client/public/assets/ui/title/logo.webp、横 880）は、この後に tools/art-pipeline/to-webp.mjs --only logo で作る（2026-12-12〜）。
//   [--lo 30]   緑の強さ（G − max(R,B)）がこれ以下なら不透明
//   [--hi 170]  これ以上なら透明
//   [--guard 4] 透明な所からこの画素数より離れた所は不透明にする（黒フチの中に残った暗い緑のにじみを穴にしない）
//   [--pad 8]   切り出す時の余白
import { readPng, writePng, createImage } from './png.mjs'

const a = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1]
if (!a.in || !a.out) throw new Error('--in and --out are required')
const lo = Number(a.lo ?? 30), hi = Number(a.hi ?? 170), guard = Number(a.guard ?? 4), pad = Number(a.pad ?? 8)

const img = readPng(a.in)
const W = img.width, H = img.height
const alpha = new Float32Array(W * H)
for (let i = 0; i < W * H; i++) {
  const o = i * 4
  const r = img.data[o], g = img.data[o + 1], b = img.data[o + 2]
  const green = g - Math.max(r, b)
  alpha[i] = green <= lo ? 1 : green >= hi ? 0 : 1 - (green - lo) / (hi - lo)
}

// 透明な所（背景）からの距離を測る（上下左右の 2 回走査）。
const INF = 1e9
const dist = new Float32Array(W * H)
for (let i = 0; i < W * H; i++) dist[i] = alpha[i] < 0.08 ? 0 : INF
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x
  if (x > 0) dist[i] = Math.min(dist[i], dist[i - 1] + 1)
  if (y > 0) dist[i] = Math.min(dist[i], dist[i - W] + 1)
}
for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
  const i = y * W + x
  if (x < W - 1) dist[i] = Math.min(dist[i], dist[i + 1] + 1)
  if (y < H - 1) dist[i] = Math.min(dist[i], dist[i + W] + 1)
}

let minX = W, minY = H, maxX = -1, maxY = -1, filled = 0
for (let i = 0; i < W * H; i++) {
  const o = i * 4
  let al = alpha[i]
  if (al < 1 && dist[i] > guard) { al = 1; filled++ }
  // 緑かぶりを取る: 緑を赤・青の強い方まで下げる（背景の緑が混ざった分が消え、黒フチは黒に、白は白のまま）。
  const other = Math.max(img.data[o], img.data[o + 2])
  if (img.data[o + 1] > other) img.data[o + 1] = other
  img.data[o + 3] = Math.round(al * 255)
  if (al > 0.02) {
    const x = i % W, y = (i / W) | 0
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
  } else {
    img.data[o] = 0; img.data[o + 1] = 0; img.data[o + 2] = 0; img.data[o + 3] = 0
  }
}

minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad)
maxX = Math.min(W - 1, maxX + pad); maxY = Math.min(H - 1, maxY + pad)
const outW = maxX - minX + 1, outH = maxY - minY + 1
const out = createImage(outW, outH)
for (let y = 0; y < outH; y++) {
  img.data.copy(out.data, y * outW * 4, ((y + minY) * W + minX) * 4, ((y + minY) * W + minX + outW) * 4)
}
writePng(a.out, out)
console.log(`key-logo ${a.in} -> ${a.out} ${outW}x${outH} (interior pixels kept opaque: ${filled})`)
