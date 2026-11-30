#!/usr/bin/env node
// カードの「今ゲームで使われている版」（開発用の上書きを合成した使用中バージョン）を表示・編集する補助。
//   node tools/card-effective.mjs show <カードID|名前> ...
// 編集は他スクリプトから import { editCard } して使う（上書きがあれば上書き側、無ければ標準データの使用中バージョンを書き換える）。
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
const BASE = path.join(ROOT, 'src/Core/Data/Cards')
const OVR = path.join(ROOT, 'data-local/dev-overrides/cards')

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')) }

/** カード ID（ファイル名ではなく中の id）や名前からファイルを探す。 */
export function findCardFile(key) {
  for (const f of fs.readdirSync(BASE)) {
    if (!f.endsWith('.json')) continue
    const j = readJson(path.join(BASE, f))
    if (j.id === key || f === key + '.json' || j.name === key || j.displayName === key) return f
  }
  return null
}

/** 使用中バージョンの spec と、その書き込み先（上書き or 標準）。 */
export function effective(file) {
  const ovrPath = path.join(OVR, file)
  const basePath = path.join(BASE, file)
  const base = readJson(basePath)
  if (fs.existsSync(ovrPath)) {
    const ovr = readJson(ovrPath)
    const active = ovr.activeVersion ?? base.activeVersion
    const inOvr = (ovr.versions ?? []).find(v => v.version === active)
    if (inOvr) return { path: ovrPath, doc: ovr, version: inOvr, base }
    return { path: basePath, doc: base, version: base.versions.find(v => v.version === active) ?? base.versions[0], base }
  }
  return { path: basePath, doc: base, version: base.versions.find(v => v.version === base.activeVersion) ?? base.versions[0], base }
}

/** 使用中バージョンの spec を patch で書き換える（undefined の項目は消す）。書き込み先を返す。 */
export function editCard(key, patch) {
  const file = findCardFile(key)
  if (!file) throw new Error(`card not found: ${key}`)
  const eff = effective(file)
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete eff.version.spec[k]
    else eff.version.spec[k] = v
  }
  fs.writeFileSync(eff.path, JSON.stringify(eff.doc, null, 2) + '\n')
  // 上書き側を書き換えた時は、標準データの使用中バージョンにも同じ変更を入れる（上書きの無い環境でも同じ数値になるように）。
  const basePath = path.join(BASE, file)
  if (eff.path !== basePath) {
    const base = readJson(basePath)
    const version = base.versions.find(v => v.version === base.activeVersion) ?? base.versions[0]
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete version.spec[k]
      else version.spec[k] = v
    }
    fs.writeFileSync(basePath, JSON.stringify(base, null, 2) + '\n')
  }
  return path.relative(ROOT, eff.path)
}

if (process.argv[2] === 'show') {
  for (const key of process.argv.slice(3)) {
    const file = findCardFile(key)
    if (!file) { console.log('NOT FOUND', key); continue }
    const eff = effective(file)
    const s = eff.version.spec
    console.log(`== ${eff.base.id} ${eff.base.name} [${path.relative(ROOT, eff.path)}] r${s.rarity} ${s.cardType} c${s.cost}${s.upgradedCost !== undefined ? '→' + s.upgradedCost : ''} kw=${JSON.stringify(s.keywords ?? [])}/${JSON.stringify(s.upgradedKeywords ?? null)} uses=${s.usesPerTurn ?? ''}/${s.upgradedUsesPerTurn ?? ''}`)
    console.log('   N:', JSON.stringify(s.effects))
    console.log('   U:', JSON.stringify(s.upgradedEffects))
  }
}
