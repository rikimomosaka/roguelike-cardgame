#!/usr/bin/env node
// 新しい画面（UI v2）で使う「きれいな立ち絵」を作る（2026-12-24）。どれも、頭から足まで全部ある絵。
//   node tools/art-pipeline/v2-standing.mjs [--work <art-work のフォルダー>] [--out <書き出し先>] [ID ...]
// 2 組ある。置き方はどちらも standing-hd.mjs と同じで（内容を左右の真ん中・下に 6px の余白で置く）、大写し用はその 1.5 倍。
//   assets/v2/standing/<ID>.webp  600×870。前からある assets/standing_hd に無い 6 人の分だけ（後から加わった 5 人とセレス）。
//   assets/v2/closeup/<ID>.webp   900×1305。大写し（戦技・奥義のカットイン）用。14 枚（13 人 + つかさの前からの絵）。元の絵の大きさで出せる限界に近い。
// 元の絵: 後から加わった 5 人は art/source/portraits/<ID>.png、セレスは art/source/v2/actors/enhancer_ceres.png。
//        セラ・カイン・ミレイユ・ユノと、つかさの前からの絵は art-work/（git 管理外）の、背景を抜いた原画。
// 2026-12-26 の等身調整（lib/standing-pose.mjs の表）: シルヴィ・セレス・アルルは、足元を動かさずに全体を縮める。
//   シオン・リラと、つかさの新しい立ち姿（tutorial_tsukasa）は、描き直した原画（art/source/v2/actors/）を決めた置き方で描く。
//   採用した WebP は試作の絵そのもの。ここで作り直すと、置き方は同じで、縮め方の違いの分だけ画素が変わる。
// 縮小は面積平均。WebP にするのは、E2E で使っている Chrome（ffmpeg は要らない）。
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createImage, readPng, stats, writePng } from './png.mjs'
import { POSED, SHRINK, cleanAlpha, posedPlacement, renderPosed, unshrink } from './lib/standing-pose.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const { chromium } = createRequire(path.join(ROOT, 'src/Client/package.json'))('@playwright/test')
const argv = process.argv.slice(2)
const workAt = argv.indexOf('--work')
const WORK = workAt < 0 ? path.join(ROOT, 'art-work') : path.resolve(argv.splice(workAt, 2)[1])
const outAt = argv.indexOf('--out')
const OUT = outAt < 0 ? path.join(ROOT, 'src/Client/public/assets/v2') : path.resolve(argv.splice(outAt, 2)[1])

const W = 600, H = 870, MARGIN = 6
const CLOSE = 1.5
const later = id => ({ src: path.join(ROOT, 'art/source/portraits', `${id}.png`), small: true, shrink: SHRINK[id] })
const posed = id => ({ src: path.join(ROOT, POSED[id].src), pose: POSED[id] })
/** maxH は、体を低く構えている人・小柄な人の、内容の高さ（standing-hd.mjs と同じ）。 */
const SOURCES = {
  default: { src: path.join(WORK, 'sera/concept/concept_02_keyed.png') },
  striker_shion: posed('striker_shion'),
  striker_cain: { src: path.join(WORK, 'reaper/work/keyed.png') },
  guardian_mireille: { src: path.join(WORK, 'heroes3/mireille_keyed.png') },
  tactician_yuno: { src: path.join(WORK, 'heroes3/yuno_keyed.png') },
  enhancer_lyra: posed('enhancer_lyra'),
  // つかさの前からの絵（会話の表情差分と同じ姿。チュートリアルの間の大写しに使う）と、新しい立ち姿。
  tsukasa: { src: path.join(WORK, 'standing/tsukasa_keyed.png'), maxH: 270 * 3 },
  tutorial_tsukasa: posed('tutorial_tsukasa'),
  guardian_sylvie: later('guardian_sylvie'),
  guardian_baldo: later('guardian_baldo'),
  tactician_theo: later('tactician_theo'),
  tactician_arle: later('tactician_arle'),
  enhancer_lilith: later('enhancer_lilith'),
  enhancer_ceres: { src: path.join(ROOT, 'art/source/v2/actors/enhancer_ceres.png'), small: true, shrink: SHRINK.enhancer_ceres },
}

/** src の四角 (x0, y0)–(x1, y1) の平均の色（半透明のふちは、色を透明度で重み付けする）。[r, g, b, a（0〜1）]。 */
function mean(src, x0, y0, x1, y1) {
  let r = 0, g = 0, b = 0, alpha = 0
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(Math.ceil(y1), src.height); y++) {
    const wy = Math.min(y + 1, y1) - Math.max(y, y0)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(Math.ceil(x1), src.width); x++) {
      const i = (y * src.width + x) * 4
      const a = src.data[i + 3] / 255 * (Math.min(x + 1, x1) - Math.max(x, x0)) * wy
      r += src.data[i] * a; g += src.data[i + 1] * a; b += src.data[i + 2] * a; alpha += a
    }
  }
  return alpha > 0 ? [r / alpha, g / alpha, b / alpha, alpha / ((x1 - x0) * (y1 - y0))] : [0, 0, 0, 0]
}

/** 600×870 の座標の点を、元の絵の座標へ移す決まり。 */
function placement(src, maxH = H - MARGIN * 2) {
  const { minX, maxX, minY, maxY } = stats(src).bounds
  const wide = maxX - minX + 1, tall = maxY - minY + 1
  const scale = Math.min(maxH / tall, (W - 6) / wide, 1)
  const ox = Math.floor((W - Math.round(wide * scale)) / 2), oy = H - MARGIN - Math.round(tall * scale)
  return { x: x => minX + (x - ox) / scale, y: y => minY + (y - oy) / scale }
}

/** 600×870 を times 倍した大きさで描く。 */
function render(src, at, times) {
  const dst = createImage(Math.round(W * times), Math.round(H * times))
  for (let y = 0; y < dst.height; y++) for (let x = 0; x < dst.width; x++) {
    const color = mean(src, at.x(x / times), at.y(y / times), at.x((x + 1) / times), at.y((y + 1) / times))
    if (color[3] <= 0) continue
    const o = (y * dst.width + x) * 4
    for (let i = 0; i < 3; i++) dst.data[o + i] = Math.round(color[i])
    dst.data[o + 3] = Math.round(Math.min(1, color[3]) * 255)
  }
  return dst
}

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
async function save(image, file, quality) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const png = `${file}.tmp.png`
  writePng(png, image)
  const url = await page.evaluate(async ([source, q]) => {
    const picture = new Image()
    picture.src = source
    await picture.decode()
    const canvas = document.createElement('canvas')
    canvas.width = picture.naturalWidth
    canvas.height = picture.naturalHeight
    canvas.getContext('2d').drawImage(picture, 0, 0)
    return canvas.toDataURL('image/webp', q)
  }, [`data:image/png;base64,${fs.readFileSync(png).toString('base64')}`, quality])
  fs.rmSync(png)
  if (!url.startsWith('data:image/webp')) throw new Error('this browser cannot write WebP')
  fs.writeFileSync(file, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
  console.log(`${path.relative(ROOT, file).replaceAll('\\', '/')}  ${image.width}×${image.height}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`)
}

for (const id of argv.length ? argv : Object.keys(SOURCES)) {
  const { src, maxH, small, shrink, pose } = SOURCES[id]
  if (pose) {
    // 描き直した絵。600×870 の正本は standing-hd.mjs が作るので、ここでは大写しだけ。
    const picture = cleanAlpha(readPng(src))
    await save(renderPosed(picture, posedPlacement(picture, pose), CLOSE), path.join(OUT, 'closeup', `${id}.webp`), 0.88)
    continue
  }
  const picture = readPng(src)
  const at = unshrink(placement(picture, maxH), shrink)
  if (small) await save(render(picture, at, 1), path.join(OUT, 'standing', `${id}.webp`), 0.9)
  await save(render(picture, at, CLOSE), path.join(OUT, 'closeup', `${id}.webp`), 0.88)
}
await browser.close()
