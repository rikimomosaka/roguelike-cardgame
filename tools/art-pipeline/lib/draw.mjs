// コードでドット絵を描くための小さな道具（gen-hero-ui.mjs・gen-card-back.mjs で使う）。
// 形は「(x, y) が中に入るか」の関数（マスク）で表し、外から何ドット目かで縁の色を塗り分ける。
import { createImage } from '../png.mjs'

export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255]

export class Canvas {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.img = createImage(w, h)
  }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h }
  set(x, y, c) {
    if (c == null || !this.in(x, y)) return
    this.img.data.set(hex(c), (y * this.w + x) * 4)
  }
  clear(x, y) { if (this.in(x, y)) this.img.data.fill(0, (y * this.w + x) * 4, (y * this.w + x) * 4 + 4) }
  filled(x, y) { return this.in(x, y) && this.img.data[(y * this.w + x) * 4 + 3] > 0 }
  rect(x0, y0, x1, y1, c) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c) }
  line(x0, y0, x1, y1, c) { for (const [x, y] of linePoints(x0, y0, x1, y1)) this.set(x, y, typeof c === 'function' ? c(x, y) : c) }
  /** 文字列の絵を置く。'.' と ' ' は透明。map は文字 → 色。 */
  sprite(x0, y0, rows, map, { flip = false } = {}) {
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      const color = map[ch]
      if (color) this.set(flip ? x0 + row.length - 1 - x : x0 + x, y0 + y, color)
    }))
  }
  /** 別の層を重ねる。outline を渡すと、層の絵の周り（上下左右）を 1 ドットその色で縁取ってから重ねる。 */
  overlay(layer, outline) {
    if (outline) {
      const ring = []
      for (let y = 0; y < layer.h; y++) for (let x = 0; x < layer.w; x++) {
        if (layer.filled(x, y)) continue
        if (layer.filled(x - 1, y) || layer.filled(x + 1, y) || layer.filled(x, y - 1) || layer.filled(x, y + 1)) ring.push([x, y])
      }
      for (const [x, y] of ring) this.set(x, y, outline)
    }
    for (let y = 0; y < layer.h; y++) for (let x = 0; x < layer.w; x++) {
      if (!layer.filled(x, y)) continue
      const i = (y * layer.w + x) * 4
      this.img.data.set(layer.img.data.subarray(i, i + 4), (y * this.w + x) * 4)
    }
  }
  colors() {
    const set = new Set()
    const d = this.img.data
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) set.add(`${d[i]},${d[i + 1]},${d[i + 2]}`)
    return set.size
  }
}

export function linePoints(x0, y0, x1, y1) {
  const pts = []
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
  let err = dx + dy, x = x0, y = y0
  for (;;) {
    pts.push([x, y])
    if (x === x1 && y === y1) break
    const e2 = 2 * err
    if (e2 >= dy) { err += dy; x += sx }
    if (e2 <= dx) { err += dx; y += sy }
  }
  return pts
}

// ---- 形（マスク）。座標は画素の左上、判定は画素の中心（+0.5）で行う。端は両端を含む。 ----

export const rectMask = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1

/** 角を斜めに c ドット落とした四角。 */
export const chamferMask = (x0, y0, x1, y1, c) => (x, y) =>
  x >= x0 && x <= x1 && y >= y0 && y <= y1
  && (x - x0) + (y - y0) >= c && (x1 - x) + (y - y0) >= c && (x - x0) + (y1 - y) >= c && (x1 - x) + (y1 - y) >= c

/** 角を半径 r で丸めた四角。 */
export const roundMask = (x0, y0, x1, y1, r) => (x, y) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const px = x + 0.5, py = y + 0.5
  const cx = px < x0 + r ? x0 + r : px > x1 + 1 - r ? x1 + 1 - r : px
  const cy = py < y0 + r ? y0 + r : py > y1 + 1 - r ? y1 + 1 - r : py
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r + 0.01
}

/** 角を n ドット四角く欠いた四角（地図・書類の角）。 */
export const notchMask = (x0, y0, x1, y1, n) => (x, y) =>
  x >= x0 && x <= x1 && y >= y0 && y <= y1
  && !((x < x0 + n || x > x1 - n) && (y < y0 + n || y > y1 - n))

/** 両端が尖った刃の形（横長の六角形）。p は尖りの長さ。 */
export const bladeMask = (x0, y0, x1, y1, p) => {
  const cy = (y0 + y1 + 1) / 2, half = (y1 - y0 + 1) / 2
  return (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const k = Math.min(1, (x - x0 + 0.5) / p, (x1 - x + 0.5) / p)
    return Math.abs(y + 0.5 - cy) <= half * k + 0.01
  }
}

/** 矢の形: 右端は矢じり、左端は矢羽の切れ込み。 */
export const arrowMask = (x0, y0, x1, y1, head, notch) => {
  const cy = (y0 + y1 + 1) / 2, half = (y1 - y0 + 1) / 2
  return (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const a = Math.abs(y + 0.5 - cy) / half
    return x1 - x + 0.5 >= head * a && x - x0 + 0.5 >= notch * (1 - a)
  }
}

/** リボンの形: 両端が V 字に切れ込む。 */
export const ribbonMask = (x0, y0, x1, y1, notch) => {
  const cy = (y0 + y1 + 1) / 2, half = (y1 - y0 + 1) / 2
  return (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const a = 1 - Math.abs(y + 0.5 - cy) / half
    return x - x0 + 0.5 >= notch * a && x1 - x + 0.5 >= notch * a
  }
}

export const circleMask = (cx, cy, r) => (x, y) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r

/** 盾（上は平ら、下へ向かって細くなり尖る）。 */
export const shieldMask = (x0, y0, x1, y1, straight = 0.45) => {
  const cx = (x0 + x1 + 1) / 2, half = (x1 - x0 + 1) / 2
  const ym = y0 + (y1 - y0 + 1) * straight
  return (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const py = y + 0.5
    if (py <= ym) return true
    const t = (py - ym) / (y1 + 1 - ym)
    return Math.abs(x + 0.5 - cx) <= half * Math.sqrt(Math.max(0, 1 - t ** 1.7)) + 0.01
  }
}

export function polygonMask(points) {
  return (x, y) => {
    const px = x + 0.5, py = y + 0.5
    let inside = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j]
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }
}

export function starPoints(cx, cy, R, r, n = 5, rot = -Math.PI / 2) {
  const pts = []
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 ? r : R
    const a = rot + (i * Math.PI) / n
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad])
  }
  return pts
}

export const union = (...masks) => (x, y) => masks.some(m => m(x, y))
export const minus = (a, b) => (x, y) => a(x, y) && !b(x, y)

/**
 * 形を塗る。外側から 1 ドット目を rings[0]、2 ドット目を rings[1] … で塗り、残りを fill で塗る。
 * 縁の色は { light, mid, dark }（上・左に面した所が light、下・右が dark）か、色か、(x, y, side) => 色。
 * fill は (x, y, t) => 色（t は形の上端 0 〜 下端 1）。返り値は深さの表（飾りの位置決めに使う）。
 */
export function paintShape(cv, mask, { rings, fill }) {
  const W = cv.w, H = cv.h
  const depth = new Int16Array(W * H)
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask(x, y)
  let minY = H, maxY = -1
  const queue = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inside(x, y)) continue
    minY = Math.min(minY, y); maxY = Math.max(maxY, y)
    if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) {
      depth[y * W + x] = 1
      queue.push([x, y])
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const [x, y] = queue[q], d = depth[y * W + x]
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (!inside(nx, ny) || depth[ny * W + nx]) continue
      depth[ny * W + nx] = d + 1
      queue.push([nx, ny])
    }
  }
  const dAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0 : depth[y * W + x]
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = depth[y * W + x]
    if (!d) continue
    if (d <= rings.length) {
      const ring = rings[d - 1]
      const up = dAt(x, y - 1) < d, down = dAt(x, y + 1) < d, left = dAt(x - 1, y) < d, right = dAt(x + 1, y) < d
      const score = (up ? 1 : 0) + (left ? 1 : 0) - (down ? 1 : 0) - (right ? 1 : 0)
      const side = score > 0 ? 'light' : score < 0 ? 'dark' : 'mid'
      cv.set(x, y, typeof ring === 'string' ? ring : typeof ring === 'function' ? ring(x, y, side) : ring[side])
    } else {
      const t = maxY > minY ? (y - minY) / (maxY - minY) : 0
      cv.set(x, y, fill(x, y, t, d))
    }
  }
  return { depth: dAt, minY, maxY }
}

/** 縦のグラデーション（境目は市松模様でまぜる）。stops = [[t, 色], ...]（t の小さい順）。 */
export function gradient(stops, rows = 24) {
  return (x, y, t) => {
    const jitter = ((x + y) % 2 ? 0.5 : -0.5) / rows
    const tt = t + jitter
    let color = stops[0][1]
    for (const [at, c] of stops) if (tt >= at) color = c
    return color
  }
}
