#!/usr/bin/env node
// 差分の絵を、元の絵に重なるように動かす（拡大縮小＋平行移動。2026-12-02、つかさの表情差分用）。
// 比べる範囲（--region、元の絵の座標）の中で、元の絵が不透明な画素の色の差が一番小さくなる倍率とずれを探す。
// 表情差分では顔まわり（髪・リボン）を範囲にすると、表情を切り替えても顔の位置がそろう。
//   node tools/art-pipeline/align-to.mjs --base base_keyed.png --in variant_keyed.png --out variant_aligned.png --region 200,190,850,620
// 粗い探索（1/8 の大きさ）→ 細かい探索（1/2）の 2 段。結果の倍率・ずれを表示する。
import { readPng, writePng, createImage } from './png.mjs'

const a = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1]
const base = readPng(a.base), src = readPng(a.in)
const [rx0, ry0, rx1, ry1] = a.region.split(',').map(Number)

/** 1/k に縮める（面積平均、アルファ付き）。 */
function shrink(img, k) {
  const W = Math.floor(img.width / k), H = Math.floor(img.height / k)
  const out = { width: W, height: H, data: new Float32Array(W * H * 4) }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, al = 0
    for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) {
      const i = ((y * k + yy) * img.width + x * k + xx) * 4
      const w = img.data[i + 3] / 255
      r += img.data[i] * w; g += img.data[i + 1] * w; b += img.data[i + 2] * w; al += w
    }
    const o = (y * W + x) * 4
    const n = k * k
    out.data[o + 3] = al / n
    if (al > 0) { out.data[o] = r / al; out.data[o + 1] = g / al; out.data[o + 2] = b / al }
  }
  return out
}

/** 縮めた画像どうしで、倍率 s・ずれ (dx, dy)（元の大きさの画素）の時の差。 */
function cost(B, S, k, s, dx, dy) {
  let sum = 0, n = 0
  const x0 = Math.floor(rx0 / k), x1 = Math.floor(rx1 / k), y0 = Math.floor(ry0 / k), y1 = Math.floor(ry1 / k)
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const bi = (y * B.width + x) * 4
    if (B.data[bi + 3] < 0.9) continue
    // 元の絵の (x, y) に来る差分の画素: 差分の座標 = (元の座標 - ずれ) / 倍率。
    const sx = Math.round(((x + 0.5) * k - dx) / s / k - 0.5), sy = Math.round(((y + 0.5) * k - dy) / s / k - 0.5)
    n++
    if (sx < 0 || sy < 0 || sx >= S.width || sy >= S.height) { sum += 300; continue }
    const si = (sy * S.width + sx) * 4
    if (S.data[si + 3] < 0.5) { sum += 300; continue }
    sum += Math.abs(B.data[bi] - S.data[si]) + Math.abs(B.data[bi + 1] - S.data[si + 1]) + Math.abs(B.data[bi + 2] - S.data[si + 2])
  }
  return sum / Math.max(1, n)
}

function search(k, sRange, sStep, dRange, dStep, center) {
  const B = shrink(base, k), S = shrink(src, k)
  let best = { c: Infinity }
  for (let s = center.s - sRange; s <= center.s + sRange + 1e-9; s += sStep) {
    for (let dy = center.dy - dRange; dy <= center.dy + dRange; dy += dStep) {
      for (let dx = center.dx - dRange; dx <= center.dx + dRange; dx += dStep) {
        const c = cost(B, S, k, s, dx, dy)
        if (c < best.c) best = { c, s, dx, dy }
      }
    }
  }
  return best
}

// ずれの初期値: 範囲の中心どうしを合わせる前提で 0。倍率は 0.85〜1.15。
let best = search(8, 0.15, 0.01, 96, 8, { s: 1, dx: 0, dy: 0 })
best = search(4, 0.02, 0.004, 12, 2, best)
best = search(2, 0.006, 0.001, 4, 1, best)
console.log(`${a.in}: scale ${best.s.toFixed(3)} dx ${best.dx} dy ${best.dy} cost ${best.c.toFixed(1)}`)

// 元の大きさで動かして書き出す（面積平均ではなく、拡大縮小がわずかなので双線形で十分）。
const out = createImage(base.width, base.height)
for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
  const fx = (x + 0.5 - best.dx) / best.s - 0.5, fy = (y + 0.5 - best.dy) / best.s - 0.5
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0
  let r = 0, g = 0, b = 0, al = 0
  for (const [xx, yy, w] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]]) {
    if (xx < 0 || yy < 0 || xx >= src.width || yy >= src.height) continue
    const i = (yy * src.width + xx) * 4
    const aw = (src.data[i + 3] / 255) * w
    r += src.data[i] * aw; g += src.data[i + 1] * aw; b += src.data[i + 2] * aw; al += aw
  }
  if (al <= 0.002) continue
  const o = (y * out.width + x) * 4
  out.data[o] = Math.round(r / al); out.data[o + 1] = Math.round(g / al); out.data[o + 2] = Math.round(b / al)
  out.data[o + 3] = Math.round(Math.min(1, al) * 255)
}
writePng(a.out, out)
