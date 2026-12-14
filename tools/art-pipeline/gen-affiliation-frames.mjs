#!/usr/bin/env node
// node tools/art-pipeline/gen-affiliation-frames.mjs
// node tools/art-pipeline/build-assets.mjs cards/frames/affiliations cards/frames/costs cards/frames/rarity
// 原寸の七宝と真鍮。文字、絵、種類枠、選択時の光はすべて別レイヤー。
import fs from 'node:fs'
import { Canvas } from './lib/draw.mjs'
import { blit, writePng } from './png.mjs'

const ink = '#130a09', shade = '#512710', bronze = '#925123'
const gold = '#db9541', light = '#ffcf77', glint = '#fff1af'
const classes = {
  // 下地、陰、地色、明部、反射光。両肩に対の彫金を施す。
  striker: {
    enamel: ['#2a0d0d', '#591013', '#a0221a', '#ed4c29', '#ffab64'],
    motif: [
      '..........g', '........gl.', '......glr..', '....glrr...', '..glrrd..g.',
      '.lrrd..gl..', '.rr..glr...', '.d.glrd....', '..lrd......', '..rd.......', '..d........',
    ],
  },
  guardian: {
    enamel: ['#0b1c28', '#113952', '#126187', '#26adcd', '#9ef7fd'],
    motif: [
      '.ll..gg..gg', '.grgggggggg', '.grrrrrrrrg', '.grddddddrg', '.grdllllrdg',
      '.grdrrrrrdg', '.grddrrddg.', '..grddddg..', '...ggrrg...', '.....gg....',
    ],
  },
  tactician: {
    enamel: ['#192008', '#33430c', '#607416', '#acce36', '#edff94'],
    motif: [
      '.....l.....', '....lrg....', '...lrdgg...', '..lrd..gg..', '.lrd.ll.gg.',
      'lrd.lrrg.gg', '.gg.rrd.gd.', '..gg.d.gd..', '...gg.gd...', '....ggd....', '.....d.....',
    ],
  },
  enhancer: {
    enamel: ['#210f2c', '#422054', '#743394', '#bc6ce8', '#f6bcff'],
    motif: [
      '.....l.....', '..l.lrl.l..', '.lrlrrrlrl.', '.grlrrrlrg.', '..grrlrrg..',
      '...glrlg...', '.glrrdrrlg.', '.rd.ggg.dr.', '....grg....', '.....g.....',
    ],
  },
  universal: {
    enamel: ['#241b17', '#514034', '#927c5a', '#d7c393', '#fff6d8'],
    motif: [
      '....lll....', '..glrrrlg..', '.grrdddrrg.', '.grd.l.drg.', 'grd.lrl.drg',
      'grdlrrrldrg', 'grd.lrl.drg', '.grd.l.drg.', '.grrdddrrg.', '..ggrrrgg..', '....ggg....',
    ],
  },
}

function frame({ enamel: [base, deep, mid, bright, shine], motif }) {
  const c = new Canvas(112, 157)
  // 面取りした外周。名前は y5–26、説明は y101–150 に暗い地を確保。
  for (let y = 0; y < 157; y++) for (let x = 0; x < 112; x++) {
    const u = Math.min(x, 111 - x), v = Math.min(y, 156 - y)
    const edge = Math.min(u, v, Math.floor((u + v - 6) / 1.5))
    if (edge < 0) continue
    const lit = (x === u && u <= v) || (y === v && v < u)
    const rim = [ink, lit ? light : bronze, lit ? bronze : shade, ink, mid, deep, base]
    let color = rim[edge] ?? base
    if (edge > 5 && y >= 27 && y < 101) {
      // 絵の窓の外だけに残る菱形の地紋。
      color = (x + y) % 12 === 0 || (111 - x + y) % 12 === 0 ? deep : base
    }
    if (u >= 6 && y >= 101 && y <= 150) {
      color = y === 101 || u === 6 ? ink : y < 104 ? '#1c0e0a' : '#24150f'
    }
    c.set(x, y, color)
  }

  for (const flip of [false, true]) {
    const X = x => flip ? 111 - x : x
    const bar = (a, b, y, color) => c.line(X(a), y, X(b), y, color)
    const pin = (x, y, color) => c.set(X(x), y, color)
    // 肩から名板の上下に向けて細くなる金の段差。
    for (const [y, a, b, color] of [
      [2, 10, 26, light], [3, 9, 21, gold], [4, 8, 17, bronze],
      [5, 7, 14, shade], [25, 7, 20, mid], [26, 9, 24, bright],
      [27, 6, 55, shade], [28, 5, 55, gold], [29, 7, 55, ink],
      [30, 8, 29, mid], [31, 9, 22, deep], [98, 5, 25, mid],
      [99, 5, 55, light], [100, 5, 55, bronze], [101, 7, 55, shade],
      [151, 6, 55, bronze], [152, 7, 55, deep], [153, 9, 55, mid],
    ]) bar(a, b, y, color)
    for (let y = 7; y < 150; y++) {
      const distance = Math.min(...[14, 28, 59, 97, 144].map(center => Math.abs(y - center)))
      if (distance < 8) pin(2, y, gold)
      if (distance < 4) pin(2, y, light)
      if (distance < 10) pin(4, y, bright)
    }
    for (const y of [9, 93, 140]) {
      for (let d = 0; d < 7; d++) {
        const reach = 7 - Math.abs(d - 3)
        bar(1, reach, y + d, d < 3 ? gold : bronze)
        if (d > 0 && d < 6) bar(2, reach - 1, y + d, d < 3 ? shade : ink)
        if (d > 1 && d < 5) bar(3, reach - 2, y + d, d === 2 ? shine : bright)
      }
    }
    // 両肩の紋章、側面の石留め、下端の扇状の留め金。
    const map = { l: light, g: gold, d: deep, r: bright, s: shine, b: bronze, k: ink }
    c.sprite(X(7) - (flip ? 10 : 0), 31, motif, map, { flip })
    c.sprite(X(1) - (flip ? 10 : 0), 51, [
      '..l........', '..ll.......', '..lrl......', '..grrl.....', '.lgrdrl....',
      '.lgdrrrl...', '.gkrsrrrg..', '.gkrsrrrdg.', '.gkrssrrrdg', '.bkrssrrdg.',
      '.bkdrrrdg..', '.bgddrdg...', '..grrdg....', '..grdg.....', '..gdg......', '..gg.......', '..g........',
    ], map, { flip })
    for (let i = 0; i < 9; i++) {
      bar(6 + i, 8 + i, 145 + i, i % 4 === 0 ? glint : gold)
      bar(6 + i, 7 + i, 146 + i, bronze)
    }
    for (let x = 30; x < 54; x++) {
      const y = x < 39 ? 154 : x < 48 ? 153 : 152
      pin(x, y, light)
      pin(x, y + 1, bronze)
    }
    for (let j = 0; j < 4; j++) {
      bar(50 + j, 55, 153 - Math.min(j, 2), gold)
      bar(50 + j, 55, 153 + j, j === 3 ? ink : bronze)
    }
    bar(53, 55, 153, bright)
    bar(54, 55, 152, shine)
    bar(54, 55, 154, mid)
  }
  return c
}

function cost({ enamel: [base, deep, mid, bright, shine] }) {
  const c = new Canvas(28, 28)
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
    const dx = x - 13.5, dy = y - 13.5
    const radius = Math.round(Math.hypot(dx, dy))
    const lit = dx + dy < 0
    const ring = [ink, lit ? light : bronze, lit ? bright : mid, deep, lit ? shade : gold, ink]
    if (radius <= 14) c.set(x, y, ring[14 - radius] ?? base)
    if (radius === 12 && Math.min(Math.abs(dx), Math.abs(dy)) < 2) c.set(x, y, shine)
  }
  return c
}

// 16×18、左からコモン・レア・エピック・レジェンダリー・トークン。
// 同系色の所属枠に載っても等級を判別できるよう、石の輪郭も変える。
function jewels() {
  const sheet = new Canvas(80, 18)
  const cuts = [
    // 白銀の鋲、青の菱、紫の翼、金の冠、青緑の角石。各値は片側の幅。
    ['#5e5a59', '#b6afa5', '#fff8e2', [0, 0, 0, 0, 0, 1, 2, 3, 3, 3, 3, 2, 1]],
    ['#123381', '#248dff', '#8aeaff', [0, 0, 0, 1, 2, 2, 3, 4, 5, 5, 4, 3, 2, 2, 1]],
    ['#591080', '#b53cff', '#ff9dff', [0, 0, 1, 2, 3, 6, 5, 4, 4, 5, 4, 3, 3, 2, 1, 1]],
    ['#b34309', '#ffae15', '#fff47c', [0, 0, 1, 1, 2, 6, 6, 5, 5, 4, 4, 4, 5, 3, 2, 1]],
    ['#105852', '#22b99d', '#b2ffdf', [0, 0, 0, 0, 0, 3, 4, 4, 4, 4, 4, 4, 3]],
  ]
  cuts.forEach(([dark, face, flash, widths], index) => {
    const gem = new Canvas(16, 18)
    widths.forEach((half, y) => {
      for (let x = 8 - half; x < 8 + half; x++) {
        const edge = Math.min(x, 15 - x) === 8 - half
        let color = x < 8 ? face : dark
        if (y < 9) color = x < 8 ? flash : face
        if (edge) color = y <= 8 ? light : bronze
        if ((y === 7 && x === 7) || (y === 8 && x === 6)) color = '#ffffff'
        gem.set(x, y, color)
      }
    })
    const mount = new Canvas(16, 18)
    mount.overlay(gem, gold)
    const outlined = new Canvas(16, 18)
    outlined.overlay(mount, ink)
    blit(sheet.img, outlined.img, index * 16, 0)
  })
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
