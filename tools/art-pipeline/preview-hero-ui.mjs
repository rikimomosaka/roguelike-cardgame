#!/usr/bin/env node
// 主人公ごとの戦闘操作UIを 1 キャラ 1 行に並べた確認用の画像を作る（暗い地に整数倍）。
//   node tools/art-pipeline/preview-hero-ui.mjs --out art-work/review/hero-ui.png [--scale 4] [--dir art/source/ui/heroes]
import fs from 'node:fs'
import path from 'node:path'
import { readPng, writePng, createImage, blit } from './png.mjs'

const a = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1]
const dir = a.dir ?? 'art/source/ui/heroes', S = Number(a.scale ?? 4), gap = 8 * S / 2
const parts = ['energy', 'combo', 'tactical', 'ultimate', 'ready', 'intent_plate']
const ids = fs.readdirSync(dir).filter(d => fs.existsSync(path.join(dir, d, 'combo.png'))).sort()
const rows = ids.map(id => parts.map(p => readPng(path.join(dir, id, `${p}.png`))))
const W = Math.max(...rows.map(r => r.reduce((s, im) => s + im.width * S + gap, gap)))
const H = rows.reduce((s, r) => s + Math.max(...r.map(im => im.height)) * S + gap, gap)
const out = createImage(W, H, [40, 34, 30, 255])
let y = gap
for (const r of rows) {
  let x = gap
  for (const im of r) { blit(out, im, x, y, S); x += im.width * S + gap }
  y += Math.max(...r.map(im => im.height)) * S + gap
}
fs.mkdirSync(path.dirname(a.out), { recursive: true })
writePng(a.out, out)
console.log(ids.join(' / '))
