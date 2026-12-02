#!/usr/bin/env node
// 第 1 層の開始レリック 2 種のアイコン（32×32）をコードで描く（2026-12-02）。ほかのレリックと同じく、黒の輪郭と 3 段の陰影。
//   act1_start_11 研ぎ澄ました短剣（攻撃 +1）: 斜めに構えた短剣。銀の刃・金の鍔・革巻きの柄。
//   act1_start_12 鋲打ちの小盾（防御 +1）: 鉄の縁と鋲の付いた、青い小さな盾。
//   node tools/art-pipeline/gen-relic-icons-2026-12-02.mjs && node tools/art-pipeline/build-assets.mjs icons/relics
import fs from 'node:fs'
import path from 'node:path'
import { writePng } from './png.mjs'
import { Canvas, gradient, paintShape, polygonMask, shieldMask } from './lib/draw.mjs'

const OUT = 'art/source/icons/relics'
const O = '#140e0a'

function save(id, cv) {
  writePng(path.join(OUT, `${id}.png`), cv.img, { palette: true })
  fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify({ mode: 'native' }) + '\n')
  console.log(`${id}: ${cv.colors()} colors`)
}

// 短剣: 左下の柄頭から右上の切っ先へ、45 度に構える（刃は太め。ほかのレリックと同じくらいの大きさで描く）。
{
  const cv = new Canvas(32, 32)
  const L = new Canvas(32, 32)
  // 刃: 切っ先 (29.5, 2.5) から根元 (13, 19) へ。根元の幅は中心線から ±3。
  const blade = polygonMask([[29.8, 2.2], [15.6, 21.4], [10.6, 16.4]])
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    if (!blade(x, y)) continue
    // 中心線（x + y = 32 付近）より左上が明るい面、右下が影の面。中心に細い溝。
    const d = (x + 0.5) + (y + 0.5) - 32
    L.set(x, y, d < -1.2 ? '#f4f6fb' : d < 0.6 ? '#c8d0dc' : d < 2 ? '#8a92a4' : '#6c7486')
  }
  // 鍔（つば）: 刃に直交する金の棒（2 ドットの太さ）と赤い石。
  L.line(8, 15, 17, 24, '#f0c860')
  L.line(9, 15, 17, 23, '#ffe08a')
  L.line(8, 16, 16, 24, '#b08030')
  L.set(12, 19, '#ff6a5a'); L.set(13, 20, '#c03a3a')
  // 柄（革巻き、斜めの巻き目）。
  for (let k = 0; k < 6; k++) {
    const x = 10 - k, y = 21 + k
    L.set(x, y, k % 2 ? '#5a3418' : '#8a5a34'); L.set(x + 1, y, '#7a4a2a'); L.set(x, y - 1, '#9a6a40'); L.set(x + 1, y + 1, '#5a3418')
  }
  // 柄頭（金の丸）。
  for (const [x, y, c] of [[3, 27, '#f0c860'], [4, 27, '#b08030'], [3, 28, '#b08030'], [4, 28, '#8a6020'], [3, 26, '#ffe08a'], [2, 27, '#ffe08a'], [4, 26, '#f0c860'], [2, 28, '#b08030'], [3, 29, '#8a6020']]) L.set(x, y, c)
  cv.overlay(L, O)
  // 刃のきらめき。
  cv.set(24, 7, '#ffffff'); cv.set(23, 7, '#ffffff'); cv.set(24, 6, '#ffffff')
  save('act1_start_11', cv)
}

// 小盾: 鉄の縁（立体）に青い面、四隅と中央に鋲。
{
  const cv = new Canvas(32, 32)
  paintShape(cv, shieldMask(6, 3, 25, 29, 0.42), {
    rings: [O, { light: '#e8ecf2', mid: '#a8b0c0', dark: '#5a6274' }, { light: '#a8b0c0', mid: '#7a8294', dark: '#454c5c' }],
    fill: gradient([[0, '#5a86cc'], [0.15, '#3c68b0'], [0.6, '#2c5090'], [0.85, '#203c6c']], 24),
  })
  // 中央の十字の補強と鋲。
  for (let y = 7; y <= 25; y++) { cv.set(15, y, '#8a92a4'); cv.set(16, y, '#5a6274') }
  for (let x = 9; x <= 22; x++) { cv.set(x, 13, '#8a92a4'); cv.set(x, 14, '#5a6274') }
  for (const [x, y] of [[15, 13], [10, 7], [21, 7], [10, 19], [21, 19]]) {
    cv.set(x, y, '#ffffff'); cv.set(x + 1, y, '#c8d0dc'); cv.set(x, y + 1, '#c8d0dc'); cv.set(x + 1, y + 1, '#5a6274')
  }
  // 左上の光。
  cv.set(9, 6, '#ffffff'); cv.set(10, 5, '#ffffff')
  save('act1_start_12', cv)
}
