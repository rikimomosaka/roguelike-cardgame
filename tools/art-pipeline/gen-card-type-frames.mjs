#!/usr/bin/env node
// カードの種類ごとの枠（cards/frames/types）と、イラストの窓（cards/frames/masks）をコードで描く。
//   node tools/art-pipeline/gen-card-type-frames.mjs
//   node tools/art-pipeline/build-assets.mjs cards/frames/types cards/frames/masks
//
// 窓の輪郭を種類ごとに多角形で決め（SHAPES）、それを外へ FRAME ドット広げた形との間を金属の枠として塗る。
// 種類の違いは飾りではなく窓の輪郭そのもので見分けられるようにする（2026-12-05 再設計）:
//   attack = 左右が尖った六角形 / skill = 角の丸い四角 / power = 四隅を四角く欠いた十字形
//   unit（SUMMON）= 上が丸い門 / status = 右上を斜めに落とした札 / curse = 左右がぎざぎざに割れた形
// 下中央のラベル台座（ATTACK などの文字入り）もコードで描く（2026-12-05〜。前は縮小した絵を重ねていて、文字がにじんでいた）。
// 文字は 1 ドット単位で決めた太字のフォント（GLYPHS）。台座の縁は、その種類の枠と同じ金属の色。
// 出力は 112×157 の原寸（asset-rules.mjs では native 扱い。ビルドは色数の検査とパレット化だけ行う）。
import fs from 'node:fs'
import path from 'node:path'
import { writePng, createImage } from './png.mjs'
import { hex, polygonMask } from './lib/draw.mjs'

const W = 112, H = 157
const SRC = 'art/source/cards/frames'
/** 枠の太さ（ドット）。 */
const FRAME = 7
/** 窓のいちばん広い範囲（左上を含み、右下は含まない）。枠はこの外側へ FRAME ドット。 */
const X0 = 14, X1 = 98, Y0 = 33, Y1 = 90
const MX = (X0 + X1) / 2, MY = (Y0 + Y1) / 2

const arc = (cx, cy, rx, ry, fromDeg, toDeg, steps = 16) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = (fromDeg + (toDeg - fromDeg) * i / steps) * Math.PI / 180
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]
  })

/** 窓の輪郭（時計回り）。rivets は鋲を打つ頂点の番号。 */
const SHAPES = {
  // 攻撃: 刃のように左右が尖る。
  attack: {
    points: [[X0, MY], [X0 + 16, Y0], [X1 - 16, Y0], [X1, MY], [X1 - 16, Y1], [X0 + 16, Y1]],
    rivets: [0, 3],
  },
  // スキル: 角を大きく丸める。
  skill: (() => {
    const r = 20
    const points = [
      ...arc(X0 + r, Y0 + r, r, r, 180, 270),
      ...arc(X1 - r, Y0 + r, r, r, 270, 360),
      ...arc(X1 - r, Y1 - r, r, r, 0, 90),
      ...arc(X0 + r, Y1 - r, r, r, 90, 180),
    ]
    return { points, rivets: [8, 25, 42, 59] }
  })(),
  // アーツ: 四隅を四角く欠く（重い段付き）。
  power: (() => {
    const n = 11
    return {
      points: [
        [X0 + n, Y0], [X1 - n, Y0], [X1 - n, Y0 + n], [X1, Y0 + n],
        [X1, Y1 - n], [X1 - n, Y1 - n], [X1 - n, Y1], [X0 + n, Y1],
        [X0 + n, Y1 - n], [X0, Y1 - n], [X0, Y0 + n], [X0 + n, Y0 + n],
      ],
      rivets: [2, 5, 8, 11],
    }
  })(),
  // 召喚: 上が丸い門。下は柱の足元まで真っすぐ。
  unit: (() => {
    const ry = 27
    const top = arc(MX, Y0 + ry, (X1 - X0) / 2, ry, 180, 360, 32)
    return { points: [...top, [X1, Y1], [X0, Y1]], rivets: [33, 34] }
  })(),
  // 状態異常: 右上を斜めに落とした札。左下に小さな欠け。
  status: {
    points: [[X0, Y0], [X1 - 22, Y0], [X1, Y0 + 22], [X1, Y1], [X0 + 9, Y1], [X0 + 9, Y1 - 9], [X0, Y1 - 9]],
    rivets: [1, 2],
  },
  // 呪い: 左右がぎざぎざに割れる。上辺はまっすぐ。
  curse: {
    points: [
      [X0 + 4, Y0], [X1 - 3, Y0],
      [X1, Y0 + 6], [X1 - 7, Y0 + 13], [X1, Y0 + 21], [X1 - 6, Y0 + 28], [X1, Y0 + 36], [X1 - 8, Y0 + 43], [X1, Y0 + 50],
      [X1 - 4, Y1], [X0 + 3, Y1],
      [X0, Y1 - 7], [X0 + 7, Y1 - 14], [X0, Y1 - 22], [X0 + 6, Y1 - 30], [X0, Y1 - 37], [X0 + 8, Y1 - 45], [X0, Y1 - 51],
    ],
    rivets: [],
  },
}

const STEEL = {
  line: '#090705', light: '#a09588', mid: '#6c6359', dark: '#2d2a25',
  body: '#49433d', body2: '#3f3b36', seam: '#1c1813', rivet: '#debd51', rivetDark: '#7a6828',
}
const PALETTES = {
  attack: STEEL, skill: STEEL, power: STEEL, unit: STEEL, status: STEEL,
  // 呪いだけは紫がかった鉄。
  curse: {
    line: '#050606', light: '#8e7497', mid: '#60466c', dark: '#281b2e',
    body: '#432d47', body2: '#35223d', seam: '#170f1d', rivet: '#83678c', rivetDark: '#4a3455',
  },
}

/**
 * 多角形を外へ d だけ広げる（辺を平行にずらし、隣どうしの交点を新しい頂点にする）。
 * 尖りすぎる角は先を落とす。返り値は { points, at }（at[i] は元の頂点 i に対応する新しい頂点の位置）。
 */
function offsetPolygon(points, d) {
  const n = points.length
  let area = 0
  for (let i = 0; i < n; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % n]
    area += x1 * y2 - x2 * y1
  }
  const sign = area > 0 ? 1 : -1 // 画面座標（y が下向き）で時計回りなら正
  const edges = points.map((p, i) => {
    const q = points[(i + 1) % n]
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    // 外向きの法線
    const nx = sign * (q[1] - p[1]) / len, ny = -sign * (q[0] - p[0]) / len
    return { p: [p[0] + nx * d, p[1] + ny * d], dir: [(q[0] - p[0]) / len, (q[1] - p[1]) / len], n: [nx, ny] }
  })
  const out = [], at = []
  for (let i = 0; i < n; i++) {
    const a = edges[(i - 1 + n) % n], b = edges[i]
    const cross = a.dir[0] * b.dir[1] - a.dir[1] * b.dir[0]
    let vertex
    if (Math.abs(cross) < 1e-6) {
      vertex = b.p
    } else {
      const t = ((b.p[0] - a.p[0]) * b.dir[1] - (b.p[1] - a.p[1]) * b.dir[0]) / cross
      vertex = [a.p[0] + a.dir[0] * t, a.p[1] + a.dir[1] * t]
    }
    const reach = Math.hypot(vertex[0] - points[i][0], vertex[1] - points[i][1])
    if (reach > d * 1.6) {
      // 尖りすぎ: 2 辺それぞれをずらした位置で止めて、先を落とす。
      const k = d * 0.9
      out.push([points[i][0] + a.n[0] * d + a.dir[0] * k, points[i][1] + a.n[1] * d + a.dir[1] * k])
      out.push([points[i][0] + b.n[0] * d - b.dir[0] * k, points[i][1] + b.n[1] * d - b.dir[1] * k])
      at.push([points[i][0] + (a.n[0] + b.n[0]) * d / 2, points[i][1] + (a.n[1] + b.n[1]) * d / 2])
    } else {
      out.push(vertex)
      at.push(vertex)
    }
  }
  return { points: out, at }
}

const hash = (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0

/** 表示用の枠の色数の上限（asset-rules.mjs の cards/frames/types と同じ）。 */
const MAX_COLORS = 48

/**
 * 色数が上限を超えていたら、いちばん近い 2 色のうち使用ドットの少ない方を多い方へ寄せる（上限に収まるまで）。
 * 台座の絵は色が多いので、枠の色と合わせると上限を少し超えることがある。
 */
function limitColors(image, max) {
  const count = new Map()
  for (let i = 0; i < image.data.length; i += 4) {
    if (!image.data[i + 3]) continue
    const key = (image.data[i] << 16) | (image.data[i + 1] << 8) | image.data[i + 2]
    count.set(key, (count.get(key) ?? 0) + 1)
  }
  const remap = new Map()
  const rgb = (key) => [(key >> 16) & 255, (key >> 8) & 255, key & 255]
  while (count.size > max) {
    const keys = [...count.keys()]
    let best = Infinity, from = 0, to = 0
    for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++) {
      const [r1, g1, b1] = rgb(keys[a]), [r2, g2, b2] = rgb(keys[b])
      const distance = (r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2
      if (distance < best) {
        best = distance
        ;[from, to] = count.get(keys[a]) <= count.get(keys[b]) ? [keys[a], keys[b]] : [keys[b], keys[a]]
      }
    }
    count.set(to, count.get(to) + count.get(from))
    count.delete(from)
    remap.set(from, to)
  }
  if (!remap.size) return
  const resolve = (key) => { while (remap.has(key)) key = remap.get(key); return key }
  for (let i = 0; i < image.data.length; i += 4) {
    if (!image.data[i + 3]) continue
    const key = resolve((image.data[i] << 16) | (image.data[i + 1] << 8) | image.data[i + 2])
    image.data.set(rgb(key), i)
  }
}

/** ラベルの文字（高さ 7 ドットの太字。縦の線は 2 ドット、横の線は 1 ドット）。 */
const GLYPHS = {
  A: ['.####.', '##..##', '##..##', '######', '##..##', '##..##', '##..##'],
  C: ['.#####', '##....', '##....', '##....', '##....', '##....', '.#####'],
  E: ['######', '##....', '##....', '#####.', '##....', '##....', '######'],
  I: ['####', '.##.', '.##.', '.##.', '.##.', '.##.', '####'],
  K: ['##..##', '##.##.', '####..', '###...', '####..', '##.##.', '##..##'],
  L: ['##....', '##....', '##....', '##....', '##....', '##....', '######'],
  M: ['##....##', '###..###', '########', '##.##.##', '##....##', '##....##', '##....##'],
  N: ['##...##', '###..##', '####.##', '##.####', '##..###', '##...##', '##...##'],
  O: ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  P: ['#####.', '##..##', '##..##', '#####.', '##....', '##....', '##....'],
  R: ['#####.', '##..##', '##..##', '#####.', '####..', '##.##.', '##..##'],
  S: ['.#####', '##....', '##....', '.####.', '....##', '....##', '#####.'],
  T: ['######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'],
  U: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  W: ['##....##', '##....##', '##....##', '##.##.##', '##.##.##', '########', '.##..##.'],
}
/** 種類ごとのラベルの文字。 */
const LABELS = { attack: 'ATTACK', skill: 'SKILL', power: 'POWER', unit: 'SUMMON', status: 'STATUS', curse: 'CURSE' }
/** 台座の範囲（左上・右下を含む。58×13）。枠の下の辺の中央に掛かる。 */
const PLAQUE = { x0: 27, y0: 85, x1: 84, y1: 97 }
/** 文字の色（上から: 明るい金 2 段・金 3 段・暗い金 2 段）と、台座の地の色。 */
const TEXT_ROWS = ['#fff0b4', '#ffe38a', '#f6cf5c', '#f6cf5c', '#eabd48', '#c9962f', '#b07f24']
const PLAQUE_FILL = ['#2a1d12', '#22170e', '#1c130b']

/** ラベルの台座: 両端の丸い札。縁はその種類の枠と同じ金属（上が明るく下が暗い）、中は暗い地に金の文字。 */
function drawPlaque(put, type, pal) {
  const { x0, y0, x1, y1 } = PLAQUE
  const r = (y1 - y0) / 2
  const inside = (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const cy = (y0 + y1) / 2
    const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x
    return (x - cx) ** 2 + (y - cy) ** 2 <= (r + 0.35) ** 2
  }
  // 外から何ドット目か（上下左右のどれかが外なら 0）。
  const ring = (x, y) => {
    for (let d = 0; d < 3; d++) {
      if ([[d + 1, 0], [-d - 1, 0], [0, d + 1], [0, -d - 1]].some(([dx, dy]) => !inside(x + dx, y + dy))) return d
    }
    return 3
  }
  const mid = (y0 + y1) / 2
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!inside(x, y)) continue
    const d = ring(x, y)
    const color = d === 0 ? pal.line
      : d === 1 ? (y < mid - 1 ? pal.light : y > mid + 1 ? pal.dark : pal.mid)
      : PLAQUE_FILL[y < mid - 1 ? 0 : y > mid + 1 ? 2 : 1]
    put(x, y, color)
  }
  // 文字（中央ぞろえ、字の間は 1 ドット）。右下に 1 ドットの影を先に置く。
  const glyphs = [...LABELS[type]].map(ch => GLYPHS[ch])
  const width = glyphs.reduce((sum, g) => sum + g[0].length, 0) + glyphs.length - 1
  const top = y0 + 3
  const each = (fn) => {
    let x = Math.round((x0 + x1 + 1 - width) / 2)
    for (const g of glyphs) {
      g.forEach((row, gy) => [...row].forEach((ch, gx) => { if (ch === '#') fn(x + gx, top + gy, gy) }))
      x += g[0].length + 1
    }
  }
  each((x, y) => put(x + 1, y + 1, '#000000'))
  each((x, y, gy) => put(x, y, TEXT_ROWS[gy]))
}

function drawType(type) {
  const shape = SHAPES[type], pal = PALETTES[type]
  const windowMask = polygonMask(shape.points)
  const outer = offsetPolygon(shape.points, FRAME)
  const outerPolygon = polygonMask(outer.points)
  // 枠は、タイトルと本文に掛からない範囲に収める。
  const outerMask = (x, y) => x >= 6 && x <= 105 && y >= Y0 - FRAME && y < Y1 + FRAME && outerPolygon(x, y)
  const isWindow = (x, y) => x >= 0 && y >= 0 && x < W && y < H && windowMask(x, y)
  const isMetal = (x, y) => x >= 0 && y >= 0 && x < W && y < H && outerMask(x, y) && !windowMask(x, y)

  // 金属の各ドットから、いちばん近い「外」と「窓」までの距離と向き。
  const outside = [], inside = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (isMetal(x, y)) continue
    const nearMetal = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
      .some(([dx, dy]) => isMetal(x + dx, y + dy))
    if (!nearMetal) continue
    ;(isWindow(x, y) ? inside : outside).push([x, y])
  }
  const nearest = (list, x, y) => {
    let best = Infinity, bx = 0, by = 0
    for (const [px, py] of list) {
      const dd = (px - x) ** 2 + (py - y) ** 2
      if (dd < best) { best = dd; bx = px - x; by = py - y }
    }
    return { d: Math.sqrt(best), dx: bx, dy: by }
  }

  const frame = createImage(W, H)
  const put = (x, y, color) => { if (x >= 0 && y >= 0 && x < W && y < H) frame.data.set(hex(color), (y * W + x) * 4) }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!isMetal(x, y)) continue
    const out = nearest(outside, x, y), win = nearest(inside, x, y)
    const edge = out.d <= win.d ? out : win
    let color
    if (edge.d <= 1.01) {
      color = pal.line
    } else if (edge.d <= 2.3) {
      // 金属でない側が上・左にあれば光が当たる面、下・右なら影の面。
      const facing = (edge.dx + edge.dy) / edge.d
      color = facing < -0.35 ? pal.light : facing > 0.35 ? pal.dark : pal.mid
    } else if (Math.abs(out.d - win.d) <= 0.9) {
      color = pal.seam
    } else {
      color = hash(x, y) % 5 === 0 ? pal.body2 : pal.body
    }
    put(x, y, color)
  }

  // 鋲: 窓の頂点と枠の頂点の中間に 2×2。
  for (const index of shape.rivets) {
    const [wx, wy] = shape.points[index], [ox, oy] = outer.at[index]
    const rx = Math.round((wx + ox) / 2 - 1), ry = Math.round((wy + oy) / 2 - 1)
    if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => isMetal(rx + dx, ry + dy))) continue
    put(rx, ry, pal.rivet); put(rx + 1, ry, pal.rivet)
    put(rx, ry + 1, pal.rivet); put(rx + 1, ry + 1, pal.rivetDark)
  }

  // ラベルの台座を重ねる。
  drawPlaque(put, type, pal)

  limitColors(frame, MAX_COLORS)

  const mask = createImage(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (isWindow(x, y)) mask.data.set([255, 255, 255, 255], (y * W + x) * 4)
  }
  return { frame, mask }
}

for (const type of Object.keys(SHAPES)) {
  const { frame, mask } = drawType(type)
  for (const [kind, image] of [['types', frame], ['masks', mask]]) {
    const file = path.join(SRC, kind, `${type}.png`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    writePng(file, image)
  }
  console.log(`drew ${type}`)
}
