#!/usr/bin/env node
// キャラ別テーマの会話用。node tools/art-pipeline/tsukasa-dialogue.mjs --ffmpeg <ffmpeg>
// 顔だけを同じ位置に貼り、髪飾り・衣装・透過縁・足元を全表情で共有する。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { blit, readPng, writePng } from './png.mjs'
import { quantize, resizeArea } from './lib/pixel.mjs'

const ffmpeg = process.argv[2] === '--ffmpeg' ? process.argv[3] : 'ffmpeg'
const out = 'src/Client/public/assets/dialogue'
const { expressions } = JSON.parse(fs.readFileSync('src/Client/src/presentation/generated/adopted-art.json', 'utf8'))
const hd = readPng('art/source/standing_hd/tsukasa.png')
const dot = readPng('art/source/standing/tsukasa_normal.png')
const x0 = 279, y0 = 135, size = 126

// 非可逆圧縮で顔以外の色まで変わるのを防ぐ。共有部分のRGBだけ5刻みに丸める（最大差2）。
// 顔の色と全身の透明度は原寸のまま可逆圧縮する。
for (let i = 0; i < hd.data.length; i += 4) {
  for (let c = 0; c < 3; c++) hd.data[i + c] = 5 * Math.round(hd.data[i + c] / 5)
}

const colors = new Map()
for (let i = 0; i < dot.data.length; i += 4) {
  if (dot.data[i + 3]) colors.set(dot.data.readUInt32BE(i), [...dot.data.subarray(i, i + 3)])
}

function pixelFace(face) {
  const small = resizeArea(face, size / 3, size / 3)
  // 縮小すると肌に埋もれやすい細い口や眉に、3×3内の最も濃い線の色を少し戻す。
  for (let y = 0; y < small.height; y++) for (let x = 0; x < small.width; x++) {
    const p = (y * small.width + x) * 4
    let darkest = (y * 3 * size + x * 3) * 4
    let lightest = darkest
    let gold = 0
    for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) {
      const i = ((y * 3 + v) * size + x * 3 + u) * 4
      if (face.data[i + 1] < face.data[darkest + 1]) darkest = i
      if (face.data[i + 1] > face.data[lightest + 1]) lightest = i
      if (face.data[i] > 245 && face.data[i + 1] > 220 && face.data[i + 1] - face.data[i + 2] > 28) gold++
    }
    // 瞳の星や涙の反射が周囲のピンクに混ざらないようにする。
    if (gold >= 3) {
      small.data.set([251, 243, 162], p)
      continue
    }
    const mouth = x >= 13 && x <= 25 && y >= 31 && y <= 40
    const highlight = !mouth && face.data[lightest + 1] > 248 && small.data[p + 1] > 156
    const detail = highlight ? lightest : darkest
    const amount = mouth || highlight ? 0.72 : 0.24
    for (let c = 0; c < 3; c++) {
      small.data[p + c] = Math.round(small.data[p + c] * (1 - amount) + face.data[detail + c] * amount)
    }
  }
  quantize(small, colors.size, [...colors.values()])
  return small
}

function exportWebp(name) {
  const png = path.join(os.tmpdir(), `tsukasa-${process.pid}.png`)
  try {
    writePng(png, hd)
    execFileSync(ffmpeg, [
      '-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-lossless', '1',
      '-compression_level', '5', '-quality', '80', `${out}/${name}.webp`,
    ], { stdio: 'inherit' })
  } finally {
    fs.rmSync(png, { force: true })
  }
}

fs.mkdirSync(out, { recursive: true })
for (const id of Object.keys(expressions)) {
  const face = readPng(`art/source/dialogue/tsukasa/faces/${id}.png`)
  if (face.width !== size || face.height !== size || face.data.some((v, i) => i % 4 === 3 && v !== 255)) {
    throw new Error(`${id}: 顔は不透明な ${size}×${size} PNG が必要です`)
  }
  blit(hd, face, x0, y0)
  blit(dot, pixelFace(face), x0 / 3, y0 / 3)
  writePng(`${out}/tsukasa_${id}.png`, dot, { palette: true })
  exportWebp(id === 'normal' ? 'tsukasa' : `tsukasa_${id}`)
}
