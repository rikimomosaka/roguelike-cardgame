#!/usr/bin/env node
// 「虚飾の廃都」の敵 22 体の、採用済みの絵（128×128）を、原本の置き場所（art/source/actors/enemies/）へ写す（2026-12-31〜）。
//   node tools/art-pipeline/kyoshoku-enemies.mjs <採用した絵のフォルダー>   … C01.png〜C22.png を <画像 ID>.png として写し、<画像 ID>.json を書く
//   node tools/art-pipeline/build-assets.mjs actors/enemies --only <画像 ID>  … そのあと、表示用（src/Client/public/assets/actors/enemies/）を作る
//
// 絵は 1 ドットも変えない: 切り取り・反転・拡縮・減色をせず、そのまま使う（json の mode: native）。立つ位置（下端の余白）も、絵に描いてあるまま。
// 番号と画像 ID の対応は、この表だけ。名前は src/Client/src/presentation/kyoshokuFoes.ts（画面の対応表）と合わせる。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPng, stats } from './png.mjs'

export const KYOSHOKU_IMAGES = {
  C01: 'neon_drone', C02: 'crime_vendor', C03: 'ghost_stop', C04: 'iron_hound', C05: 'volt_viper', C06: 'holo_idol',
  C07: 'bio_cleaner', C08: 'gate_warden', C09: 'ringing_ghost', C10: 'watch_spider', C11: 'conductor_doll', C12: 'lure_moth',
  C13: 'memory_trader', C14: 'mad_slot', C15: 'arm_collector', C16: 'deadhead_taxi', C17: 'howl_engine', C18: 'mall_captain',
  C19: 'sludge_dragon', C20: 'rouge_queen', C21: 'ordox_ai', C22: 'dynamo_brain',
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const target = path.join(root, 'art/source/actors/enemies')
const from = process.argv[2]
if (!from) throw new Error('採用した絵のフォルダーを指定してください')

for (const [number, id] of Object.entries(KYOSHOKU_IMAGES)) {
  const file = path.join(from, `${number}.png`)
  const image = readPng(file)
  const { bounds, colors, semi } = stats(image)
  if (image.width !== 128 || image.height !== 128) throw new Error(`${number}: 128×128 ではありません（${image.width}×${image.height}）`)
  if (semi) throw new Error(`${number}: 半透明のドットが ${semi} 個あります`)
  fs.copyFileSync(file, path.join(target, `${id}.png`))
  // 色数の上限（ふだんは 32）を超える絵だけ、その絵の色数を書く。
  const meta = { mode: 'native', ...(colors > 32 ? { colors } : {}), note: `虚飾の廃都 ${number}。採用した絵をそのまま使う` }
  fs.writeFileSync(path.join(target, `${id}.json`), `${JSON.stringify(meta, null, 2)}\n`)
  console.log(`${number} ${id}: ${colors} 色 左${bounds.minX} 上${bounds.minY} 右${bounds.maxX} 下${bounds.maxY}`)
}
