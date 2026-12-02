#!/usr/bin/env node
// 敵の身長（art/source/actors/enemies/<id>.json の height・lift）を一括で描き直す（2026-12-02）。
// 「基本サイズの敵（ホブゴブリン・オーク・盗賊などの人型）が主人公（約 76 ドット）と近い大きさ」を基準にする。
//   身長 51 までは 1.5 倍（ホブゴブリン 51 → 76）。それより大きい敵は 51〜101 を 76〜120 に縮めて並べる
//   （キャンバス 128・地面 123 行目に収めるため。大きい敵どうしの大小の順はそのまま）。
//   浮いている敵の lift も 1.5 倍。身長＋lift がキャンバスに入るように、横幅も 124 ドットに入るように抑える。
// 一度だけ流す変換（--dry で一覧だけ出す）。元の値は git の履歴にある。
//   node tools/art-pipeline/rescale-enemy-heights.mjs [--dry] && node tools/art-pipeline/build-assets.mjs actors/enemies
import fs from 'node:fs'
import path from 'node:path'
import { readPng } from './png.mjs'
import { cropToContent } from './lib/pixel.mjs'

const DIR = 'art/source/actors/enemies'
const dry = process.argv.includes('--dry')
const scale = (h) => (h <= 51 ? Math.round(h * 1.5) : Math.round(76 + (h - 51) * 0.88))

for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort()) {
  const file = path.join(DIR, f)
  const meta = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (meta.height == null) continue
  const content = cropToContent(readPng(file.replace(/\.json$/, '.png')))
  let height = scale(meta.height)
  let lift = Math.round((meta.lift ?? 0) * 1.5)
  // 横幅がキャンバス（124 ドット）からはみ出さないように。
  const maxByWidth = Math.floor(124 * content.height / content.width)
  height = Math.min(height, maxByWidth, 120)
  if (height + lift > 122) lift = Math.max(0, 122 - height)
  console.log(`${f.replace('.json', '').padEnd(16)} ${String(meta.height).padStart(3)} -> ${String(height).padStart(3)}  lift ${meta.lift ?? 0} -> ${lift}`)
  if (dry) continue
  meta.height = height
  if (meta.lift != null || lift) meta.lift = lift
  fs.writeFileSync(file, JSON.stringify(meta, null, 2) + '\n')
}
