#!/usr/bin/env node
// node tools/art-pipeline/gen-affiliation-frames.mjs
// node tools/art-pipeline/build-assets.mjs cards/frames/affiliations cards/frames/costs cards/frames/rarity
// クラス色は七宝、地金は透過部分に CSS で描く。文字、絵、種類枠、選択時の光はすべて別レイヤー。
import fs from 'node:fs'
import { Canvas } from './lib/draw.mjs'
import { blit, writePng } from './png.mjs'
import { classes, corners } from './lib/card-enamels.mjs'

const ink = '#130a09', metal = '#000000'

// 地金だけを抜く。四隅の外側は描画側の丸みに合わせて落とす。
function punch(c) {
  const { data } = c.img
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0) data[i + 3] = 0
  }
  return c
}

function frame(spec) {
  const c = new Canvas(112, 157)
  const [base, deep, mid, bright, shine] = spec.enamel
  const rim = [ink, metal, metal, ink, mid, deep]
  for (let y = 0; y < 157; y++) for (let x = 0; x < 112; x++) {
    const u = Math.min(x, 111 - x), v = Math.min(y, 156 - y)
    const edge = Math.min(u, v, Math.max(0, u + v - 5))
    c.set(x, y, rim[edge] ?? spec.paper ?? base)
  }
  c.rect(5, 27, 106, 29, ink)
  c.rect(5, 28, 106, 28, metal)
  c.rect(5, 99, 106, 100, metal)
  c.rect(6, 101, 105, 101, ink)
  c.rect(6, 151, 105, 151, metal)

  for (const flip of [false, true]) {
    const X = x => flip ? 111 - x : x
    const bar = (a, b, y, color) => c.line(X(a), y, X(b), y, color)
    for (const [a, b, y, color] of [
      [8, 21, 3, metal], [7, 16, 4, metal], [6, 12, 5, mid],
      [6, 12, 25, mid], [6, 20, 26, bright], [7, 25, 30, mid],
      [7, 24, 98, mid], [10, 46, 153, bright], [36, 55, 152, metal],
    ]) bar(a, b, y, color)
    for (const y of [10, 52, 138]) {
      c.sprite(flip ? 104 : 1, y, [
        'mm.....', 'mmk....', 'mkbm...', 'mkbmm..', 'mksbmm.', 'mksbbmm',
        'mkbbmm.', 'mkbmm..', 'mkbm...', 'mmk....', 'mm.....',
      ], { k: ink, m: metal, b: bright, s: shine }, { flip })
    }
    for (let i = 0; i < 8; i++) {
      bar(5 + i, 7 + i, 146 + i, metal)
      bar(5 + i, 6 + i, 147 + i, ink)
    }
  }
  corners(c, spec)
  return punch(c)
}

function cost({ enamel: [base, , mid, bright] }) {
  const c = new Canvas(28, 28)
  const rim = [ink, metal, mid, bright, ink]
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
    const radius = Math.round(Math.hypot(x - 13.5, y - 13.5))
    c.set(x, y, rim[Math.max(0, 14 - radius)] ?? base)
  }
  return punch(c)
}

// 片側の線を鏡映した紋章。20×20 を 2 倍で使い、透明度は表示側で調整。
function sigils() {
  const sheet = new Canvas(100, 20)
  const strokes = {
    striker: [ // 三つの斜線が一点で交差する閃光
      [0, 2, 8, 10, 8, 8, 3, 3], [1, 8, 9, 16, 9, 14, 5, 10],
      [8, 15, 9, 19], [4, 15, 9, 10], [9, 1, 9, 6, 8, 5],
    ],
    guardian: [ // 二重の盾と門
      [9, 1, 1, 4, 1, 10, 4, 15, 9, 18], [9, 2, 2, 5, 2, 10, 5, 15],
      [5, 7, 5, 11, 9, 15, 9, 6, 7, 8], [6, 10, 9, 13],
    ],
    tactician: [ // 方位の目
      [0, 9, 5, 4, 9, 4], [0, 10, 5, 15, 9, 15], [1, 9, 5, 9],
      [9, 0, 9, 6, 6, 9, 9, 12, 9, 19], [9, 8, 8, 9, 9, 10],
    ],
    enhancer: [ // 響き合う花弁
      [9, 0, 6, 5, 9, 13, 9, 7], [1, 5, 5, 7, 9, 14, 4, 12, 1, 5],
      [0, 11, 3, 15, 9, 16, 9, 19], [6, 17, 9, 15],
    ],
    universal: [ // 環の中の四芒星
      [7, 1, 3, 3, 1, 7], [7, 18, 3, 16, 1, 12],
      [9, 0, 7, 7, 0, 9, 7, 12, 9, 19], [9, 5, 8, 8, 4, 9, 8, 11, 9, 14],
    ],
  }
  Object.entries(classes).forEach(([id, spec], i) => {
    for (const points of strokes[id]) for (const flip of [false, true]) {
      const X = x => 20 * i + (flip ? 19 - x : x)
      for (let j = 2; j < points.length; j += 2) {
        sheet.line(X(points[j - 2]), points[j - 1], X(points[j]), points[j + 1], spec.enamel[spec.paper ? 2 : 3])
      }
    }
  })
  return sheet
}

// 20×10、コモン・レア・エピック・レジェンダリー・トークンの順。
function jewels() {
  const sheet = new Canvas(100, 10)
  const stones = [
    ['#bf7045', '#fff0db', '#b99580', '#664039', [2, 3, 4, 4, 3, 2]],
    ['#c0d4ef', '#99efff', '#258dff', '#17357c', [1, 3, 5, 7, 5, 3, 1]],
    ['#f6ba40', '#ffb5ff', '#c045ff', '#641590', [2, 6, 5, 7, 5, 3, 2, 1]],
    ['#9af4ff', '#fff9aa', '#ffb12f', '#c45410', [1, 3, 7, 6, 5, 6, 3, 1]],
    ['#45484f', '#bdfff4', '#20ae91', '#134449', [4, 5, 5, 5, 5, 4]],
  ]
  stones.forEach(([rim, light, face, dark, widths], i) => {
    const gem = new Canvas(20, 10)
    widths.forEach((half, row) => {
      const y = row + (widths.length === 6 ? 2 : 1)
      for (let x = 10 - half; x < 10 + half; x++) {
        const edge = Math.min(x, 19 - x) === 10 - half
        const facet = y < 5 ? (x < 10 ? light : face) : (x < 10 ? face : dark)
        gem.set(x, y, edge ? rim : facet)
      }
    })
    gem.set(9, 4, '#ffffff')
    for (const x of [1, 18]) gem.set(x, 5, rim)
    const outlined = new Canvas(20, 10)
    outlined.overlay(gem, ink)
    blit(sheet.img, outlined.img, i * 20, 0)
  })
  return sheet
}

// 15px 四方の八角形の金具を共通化。中の七宝の色と印だけを入れ替える。
function marks() {
  const sheet = new Canvas(15, 30)
  const rim = [
    '....kkkkkkk....',
    '...khhhggggk...',
    '..khdddddddgk..',
    '.khdpppppppdbk.',
    'kgdpppppppppdbk',
    'kgdpppppppppdbk',
    'kgdpppppppppdbk',
    'kgdpppppppppdbk',
    'kgdpppppppppdbk',
    'kgdpppppppppdbk',
    'kgdpppppppppdbk',
    '.kgdpppppppdbk.',
    '..kgdddddddbk..',
    '...kggbbbbbk...',
    '....kkkkkkk....',
  ]
  function badge(y, glyph, colors) {
    sheet.sprite(0, y, rim, { k: ink, h: '#fff0ae', g: '#e7ae52', b: '#94501f', ...colors })
    sheet.sprite(2, y + 3, glyph, colors)
  }
  // 強化：翡翠の二重山形
  badge(0, [
    '.....w.....',
    '...wwmww...',
    '..wwmmmww..',
    '.mmi...imm.',
    '.....w.....',
    '...wwmww...',
    '..wwmmmww..',
    '.mmi...imm.',
    '...........',
  ], { d: '#052622', p: '#0b4440', w: '#befff0', m: '#40f7bc', i: '#189c80' })
  // 刻印：紫の星
  badge(15, [
    '.....w.....',
    '....wmw....',
    '...wmimw...',
    '..wmi.imw..',
    'wwmiwwwimww',
    '..wmi.imw..',
    '...wmimw...',
    '....wmw....',
    '.....w.....',
  ], { d: '#230f37', p: '#471963', w: '#ffe5ff', m: '#e291ff', i: '#a047ef' })
  return sheet
}

function save(key, canvas) {
  const out = 'art/source/cards/frames/' + key + '.png'
  fs.mkdirSync(out.slice(0, out.lastIndexOf('/')), { recursive: true })
  writePng(out, canvas.img, { palette: true })
}
for (const [id, spec] of Object.entries(classes)) {
  save('affiliations/' + id, frame(spec))
  save('costs/' + id, cost(spec))
}
save('rarity/jewels', jewels())
save('rarity/sigils', sigils())
save('rarity/marks', marks())
