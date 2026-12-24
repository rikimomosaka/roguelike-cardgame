#!/usr/bin/env node
// UI v2 の紹介の画面にだけ出る、まだゲームに出ていない主人公の、仮の立ち絵を作る（2026-12-24〜）。
//   node tools/art-pipeline/v2-stand.mjs <元の絵> <キャラクターの ID>
// 描き足しはしない。承認済みの全身の絵を、ほかの主人公と同じ形（128×128・足元は 123 行目・体の高さ 76 ドット）へ縮めるだけ。
//   元の絵の写し … art/source/v2/actors/<ID>.png
//   表示用       … src/Client/public/assets/v2/actors/<ID>.png
// 正式なドット絵が入ったら、どちらも消して、src/Client/src/v2/ui/heroSheets.ts の STAND_IN から外す。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSpec, cropToContent, paste, quantize, resizeArea } from './lib/pixel.mjs'
import { createImage, readPng, writePng } from './png.mjs'

const [from, id] = process.argv.slice(2)
if (!from || !/^[a-z_]+$/.test(id ?? '')) throw new Error('使い方: node tools/art-pipeline/v2-stand.mjs <元の絵> <キャラクターの ID>')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SIZE = 128
const FOOT = 123
const TALL = 76
const COLORS = 48

/** いちばん大きい、つながった所だけを残す（切り抜きの残りの点を消す）。 */
function largestPart(image) {
  const { width, height, data } = image
  const part = new Int32Array(width * height)
  let best = { id: 0, size: 0 }
  for (let start = 0, count = 0; start < part.length; start++) {
    if (part[start] || data[start * 4 + 3] < 128) continue
    const queue = [start]
    part[start] = ++count
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i]
      const x = at % width
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next < 0 || next >= part.length || part[next] || data[next * 4 + 3] < 128) continue
        part[next] = count
        queue.push(next)
      }
    }
    if (queue.length > best.size) best = { id: count, size: queue.length }
  }
  for (let i = 0; i < part.length; i++) if (part[i] !== best.id) data.fill(0, i * 4, i * 4 + 4)
  return image
}

const original = path.join(root, 'art/source/v2/actors', `${id}.png`)
if (!fs.existsSync(original)) {
  fs.mkdirSync(path.dirname(original), { recursive: true })
  fs.copyFileSync(path.resolve(from), original)
}
const body = cropToContent(largestPart(readPng(original)))
const small = largestPart(resizeArea(body, Math.round(body.width * TALL / body.height), TALL))
const made = createImage(SIZE, SIZE)
paste(made, small, Math.round((SIZE - small.width) / 2), FOOT - TALL + 1)
quantize(made, COLORS)
const file = path.join(root, 'src/Client/public/assets/v2/actors', `${id}.png`)
const [trouble] = checkSpec(made, { w: SIZE, h: SIZE, colors: COLORS })
if (trouble) throw new Error(trouble)
fs.mkdirSync(path.dirname(file), { recursive: true })
writePng(file, made, { palette: true })
console.log(`${path.relative(root, file).replaceAll('\\', '/')} ${small.width}×${small.height}`)
