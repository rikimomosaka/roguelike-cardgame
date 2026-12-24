#!/usr/bin/env node
// UI v2「ドットファンタジー」だけで使うイベントの背景を、今ある背景の絵から組み立てる（2026-12-23〜）。
//   node tools/art-pipeline/v2-event-backgrounds.mjs
//
// 「森の祠」の絵（forest_shrine。茨の聖杯も同じ絵）には、しめ縄・紙垂・石灯籠があって和風に見える。
// v2 ではそこを取り、戸口に水晶（森の祠）か聖杯（茨の聖杯）、灯籠の所に折れた石柱を置く。従来の画面の絵は変えない。
// 材料は同じゲームのほかの背景だけ: 祝福の泉の石柱、地底湖の水晶。聖杯は、下の文字の並びで打つ。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPng, writePng } from './png.mjs'

const assets = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/Client/public/assets')
const read = id => readPng(path.join(assets, 'backgrounds/events', `${id}.png`))
const shrine = read('forest_shrine')
const fountain = read('blessing_fountain')
const lake = read('underground_lake')
const { width: W, height: H } = shrine

const at = (picture, x, y) => {
  const i = (y * picture.width + x) * 4
  return [picture.data[i], picture.data[i + 1], picture.data[i + 2]]
}
const luma = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(value => (value + 0.5) / 16)
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)]

/** 元の絵で使われている色のうち、いちばん近い物（貼った石が、絵の色から浮かないように）。 */
const palette = [...new Set(Array.from({ length: W * H }, (_, i) => shrine.data.readUIntBE(i * 4, 3)))].map(value => [value >> 16, (value >> 8) & 255, value & 255])
function nearest([r, g, b]) {
  let best = palette[0], score = Infinity
  for (const color of palette) {
    const distance = (color[0] - r) ** 2 * 0.9 + (color[1] - g) ** 2 * 1.2 + (color[2] - b) ** 2 * 0.8
    if (distance < score) { score = distance; best = color }
  }
  return best
}
/** 泉の絵の石を、祠の絵の暖かい日の色へ寄せる。 */
const warm = ([r, g, b], light) => [r * 1.1 * light, g * 0.99 * light, b * 0.86 * light]

function inside(polygon, x, y) {
  let hit = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

// 取る物・貼る物の輪郭（元の絵の座標）。
const LEFT_LANTERN = [[261, 157], [267, 157], [269, 163], [279, 172], [279, 177], [273, 179], [273, 188], [277, 190], [277, 195], [272, 198], [271, 226], [256, 226], [258, 199], [250, 196], [250, 187], [254, 178], [249, 176], [249, 172], [258, 165]]
const RIGHT_LANTERN = [[371, 167], [379, 167], [380, 174], [390, 181], [391, 186], [386, 190], [387, 199], [390, 201], [387, 206], [383, 208], [384, 220], [390, 230], [386, 240], [368, 240], [366, 228], [370, 206], [361, 203], [361, 198], [366, 195], [366, 189], [360, 186], [361, 182], [368, 176]]
const STUMP = [[265, 143], [268, 140], [282, 136], [285, 137], [287, 141], [288, 156], [294, 166], [291, 174], [286, 182], [270, 178], [268, 163], [265, 149]]
const FALLEN = [[272, 201], [274, 194], [290, 184], [301, 174], [307, 171], [313, 173], [319, 181], [320, 190], [316, 196], [304, 204], [294, 212], [286, 213], [274, 210]]
const ROPE_LEFT = [[305, 124], [311, 124], [322, 138], [320, 148], [311, 144], [306, 134]]
const ROPE_RIGHT = [[347, 137], [366, 125], [368, 130], [360, 139], [349, 147], [346, 145]]
const DOOR = { left: 322, right: 349, top: 135, bottom: 184 }

const CUP = [
  '..hhhhhhhhh..',
  '.hRRRRRPRRRg.',
  'hggRRRRRRRggd',
  'h.gggggggggdd',
  'hh.hggggggd.d',
  '.hhhggggggddd',
  '...hggggdd...',
  '....hggdd....',
  '.....hgd.....',
  '......g......',
  '.....hgd.....',
  '......g......',
  '....hhggd....',
  '..hhhgggddd..',
]
const CUP_INK = { h: [255, 236, 168], g: [226, 170, 62], d: [140, 88, 30], R: [214, 40, 62], P: [255, 140, 140] }

/** 戸口の闇（下へ行くほど、置いた物の光の色になる）。 */
const DARK = {
  crystal: [[9, 10, 18], [12, 18, 34], [17, 34, 58], [26, 60, 92]],
  chalice: [[12, 9, 14], [30, 12, 20], [56, 18, 26], [92, 30, 32]],
}

function compose(kind) {
  const out = { width: W, height: H, data: Buffer.from(shrine.data) }
  const put = (x, y, [r, g, b]) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const i = (y * W + x) * 4
    out.data[i] = Math.max(0, Math.min(255, Math.round(r)))
    out.data[i + 1] = Math.max(0, Math.min(255, Math.round(g)))
    out.data[i + 2] = Math.max(0, Math.min(255, Math.round(b)))
  }
  const over = (left, top, right, bottom, paint) => {
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) paint(x, y)
  }

  // 左の灯籠: 隣の草で消して、折れた石柱を立てる。根元の明るい草は、柱の手前に残す。
  over(246, 155, 282, 228, (x, y) => { if (inside(LEFT_LANTERN, x, y)) put(x, y, at(shrine, 496 - x, Math.min(214, y + 6))) })
  over(262, 134, 297, 184, (x, y) => {
    const color = at(fountain, x, y)
    const behind = color[2] > color[0] + 16 && color[1] > color[0] + 16 && luma(color) > 40
    if (inside(STUMP, x + 0.5, y + 0.5) && !behind) put(x - 14, y + 40, nearest(warm(color, 1.08)))
  })
  over(246, 203, 284, 228, (x, y) => {
    const color = at(shrine, x, y)
    if (color[0] > 105 && color[1] > 95 && color[2] < 90) put(x, y, color)
  })

  // 右の灯籠: 奥の茂みで消して、倒れた石柱を置く。
  over(358, 165, 393, 242, (x, y) => { if (inside(RIGHT_LANTERN, x, y)) put(x, y, at(shrine, x + 50, Math.max(166, y - 8))) })
  over(270, 168, 323, 216, (x, y) => { if (inside(FALLEN, x + 0.5, y + 0.5)) put(x + 81, y + 26, nearest(warm(at(fountain, x, y), 0.8))) })
  over(350, 226, 404, 242, (x, y) => {
    const color = at(shrine, x, y)
    if (color[0] > 95 && color[1] > 88 && color[2] < 80 && bayer(x, y) < 0.8) put(x, y, color)
  })

  // しめ縄と紙垂: 色で見分けて、下の壁・上の梁の色で消す。縄の端は、通っていた所をまとめて塗り直す（黄緑の蔦は残す）。
  over(304, 126, 368, 166, (x, y) => {
    const color = at(shrine, x, y)
    const rope = color[0] > 84 && color[0] > color[2] + 18 && !(color[1] > color[0] - 6)
    const paper = luma(color) > 120 && y > 138
    if (!rope && !paper) return
    if (x >= 322) put(x, y, at(shrine, x, 126))
    else if (x > 309 && y > 128) put(x, y, at(shrine, x, Math.min(182, y + 24)))
  })
  over(302, 122, 370, 150, (x, y) => {
    if (inside(ROPE_LEFT, x, y)) {
      const color = at(shrine, x, y)
      const vine = color[1] > color[0] - 8 && color[1] > color[2] + 24
      if (!vine) put(x, y, at(shrine, x, x < 311 ? y + 24 : y + 30))
    }
    if (inside(ROPE_RIGHT, x, y)) put(x, y, at(shrine, x + 3, y + 26))
  })

  // 戸口の中。
  const dark = DARK[kind]
  over(DOOR.left, DOOR.top, DOOR.right, DOOR.bottom, (x, y) => {
    const edge = Math.min(x - DOOR.left, DOOR.right - 1 - x)
    const near = Math.max(0, 1 - Math.hypot((x - 336) / 17, (y - (kind === 'chalice' ? 160 : 170)) / 30))
    put(x, y, dark[Math.max(0, Math.min(3, Math.floor(near * 3.2 + bayer(x, y) * 0.9 - (edge < 2 ? 1 : 0))))])
  })
  if (kind === 'crystal') {
    // 地底湖の右の束の、真ん中と右の水晶。
    over(324, 206, 351, 242, (x, y) => {
      const color = at(lake, x, y)
      if ((color[2] > 118 && color[2] > color[0] + 24) || (luma(color) > 168 && x < 346)) put(x - 1, y - 58, color)
    })
  } else {
    // 石の台と、赤い液体をたたえた杯。
    over(326, 172, 346, DOOR.bottom, (x, y) => {
      const lip = y < 175
      if (!lip && (x < 328 || x > 343)) return
      put(x, y, nearest(lip ? (x < 336 ? [188, 178, 140] : [130, 124, 100]) : x < 332 ? [120, 112, 88] : x < 339 ? [84, 80, 66] : [48, 48, 44]))
    })
    CUP.forEach((row, j) => [...row].forEach((ink, i) => { if (CUP_INK[ink]) put(329 + i, 158 + j, CUP_INK[ink]) }))
  }

  // 段と戸口の縁に、網目の照り返し。
  over(296, 140, 366, 212, (x, y) => {
    if (x >= DOOR.left && x < DOOR.right && y < DOOR.bottom) return
    const near = Math.max(0, 1 - Math.hypot((x - 336) / 34, (y - 176) / 32))
    if (near * 0.9 < bayer(x, y)) return
    const [r, g, b] = at(out, x, y)
    const light = luma([r, g, b]) / 255
    if (light < 0.08) return
    put(x, y, kind === 'chalice'
      ? [r * 0.9 + 150 * light, g * 0.78 + 26 * light, b * 0.78 + 30 * light]
      : [r * 0.72 + 20 * light, g * 0.86 + 96 * light, b * 0.9 + 190 * light])
  })
  return out
}

const folder = path.join(assets, 'v2/events')
fs.mkdirSync(folder, { recursive: true })
for (const [name, kind] of [['forest_shrine', 'crystal'], ['thorn_chalice', 'chalice']]) {
  const file = path.join(folder, `${name}.png`)
  writePng(file, compose(kind), { palette: true })
  console.log(`${path.relative(process.cwd(), file)} ${Math.round(fs.statSync(file).size / 1024)} KB`)
}
