#!/usr/bin/env node
// 「虚飾の廃都」の景色 4 枚と、ルージュの広告 3 枚を、コードで描く（2026-12-31〜。絵の中身は lib/neon-city.mjs）。
//   node tools/art-pipeline/kyoshoku-fields.mjs            … 全部描く
//   node tools/art-pipeline/kyoshoku-fields.mjs hub_plaza  … 名前を書いた物だけ
//
//   fields/neon_capital.png      … 地図（places.ts の neon_capital）
//   fields/curtain_avenue.png    … 通常の敵（neon_alley）
//   fields/curtain_crossing.png  … 強敵（billboard_crossing）
//   fields/hub_plaza.png         … ボス（control_plaza）
//   ads/rouge_curtain_{large,medium,small}.png … 強敵・地図・通常の「帳の塔」の画面に重ねる広告（rougeSpots.ts）
//
// 原画（art/source/v2/）と表示用（src/Client/public/assets/v2/）へ、同じ物を書く。規格はほかの戦場と同じ: 640×360・不透明・96 色まで・壁と床の境目は 186 行目。
// 絵を差し替える時は、前の絵が端末に残っていても取り違えないよう、名前も変える（前の絵は art/source/_archive/ へ）。
// 看板に字は書かない（読めない光紋だけ。決まりは lib/neon-city.mjs の SIGILS の所）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CITY_NAMES, VISIONS, paintCity, paintVision } from './lib/neon-city.mjs'
import { readPng, writePng } from './png.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const only = process.argv.slice(2)

function save(kind, name, { width, height, data }) {
  if (only.length && !only.includes(name)) return
  for (const folder of ['art/source/v2', 'src/Client/public/assets/v2']) {
    const file = path.join(root, folder, kind, `${name}.png`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    writePng(file, { width, height, data: Buffer.from(data) }, { palette: true })
    console.log(`${path.relative(root, file).replaceAll('\\', '/')} ${Math.round(fs.statSync(file).size / 1024)} KB`)
  }
}

/** 似顔絵（字を消した物）。near = すぐ頭の上・地図、far = 通りの奥。 */
const bust = { near: readPng(path.join(root, 'art/source/v2/ads/rouge_bust.png')), far: readPng(path.join(root, 'art/source/v2/ads/rouge_bust_far.png')) }
/** 景色の名前 → その画面に映る広告（路面に映る色に使う）。 */
const shown = {}
for (const [name, city] of Object.entries(VISIONS)) save('ads', name, shown[city] = paintVision(name, bust))
for (const name of CITY_NAMES) if (!only.length || only.includes(name)) save('fields', name, paintCity(name, shown[name]))
