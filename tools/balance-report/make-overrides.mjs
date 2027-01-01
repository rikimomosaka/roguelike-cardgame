#!/usr/bin/env node
// 対照実験の差し替えフォルダー（BalanceRunner の --overrides に渡す物）を、組込データから作る。組込データは書き換えない。
//   node tools/balance-report/make-overrides.mjs --out <新しいフォルダー> <変更>...
//
// 変更は何度でも書け、書いた順に重ねる:
//   --set characters/<ID> <項目><演算><値>         例: --set characters/tactician_yuno "maxHp*1.15"
//   --set enemies/<ID | act:層 | act:層:種類> …    例: --set enemies/act:3:Boss "hp*0.85"
//   --set cards/<ID> …                             例: --set cards/tactician_yuno_ricochet "effects.0.amount+2"（有効版の spec の中の項目）
//   --deck <キャラ> <元のカード> <替えるカード>    初期デッキの元のカードを、全部替える
//   --card <カード> <版>                           有効版を替える（例: v1）
//   --git <git の版> characters/<ID>               その版のキャラ定義に丸ごと戻す（同じキャラの、ほかの変更より先に書く）
//
// 演算は = + - *（* は四捨五入して整数にする）。項目は今ある物だけ（例: skills.0.comboGaugeCost=4、trait.clauses=[]）。
// 効いていない変更・コストの変更（方針の査定と合わず、差し替えでは測れない）は、書き出す前に止める。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const FOLDERS = { characters: 'Characters', enemies: 'Enemies', cards: 'Cards' }
const ARGUMENTS = { '--set': 2, '--deck': 3, '--card': 2, '--git': 2 }

const parse = text => JSON.parse(text.replace(/^﻿/, ''))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** 1 つの項目を書き換えて、前と後の値を返す。 */
export function change(target, expression) {
  const match = /^([A-Za-z0-9.]+)([=+*-])(.+)$/.exec(expression)
  if (!match) throw new Error(`変更の書き方が違います: ${expression}（例: maxHp*1.15）`)
  const [, where, operator, text] = match
  const keys = where.split('.'), last = keys.pop()
  const owner = keys.reduce((node, key) => node?.[key], target)
  const before = owner?.[last]
  if (before === undefined) throw new Error(`項目がありません: ${where}`)
  let after
  if (operator === '=') {
    try { after = JSON.parse(text) } catch { after = text }
  } else {
    const number = Number(text)
    if (typeof before !== 'number' || !Number.isFinite(number)) throw new Error(`数ではありません: ${expression}（今の値 ${JSON.stringify(before)}）`)
    after = operator === '*' ? Math.round(before * number) : operator === '+' ? before + number : before - number
  }
  owner[last] = after
  return { before, after }
}

/** 変更の並びから、差し替えるファイル（"characters/<ID>" → 中身）と、画面に出す説明を作る。 */
export function buildOverrides(root, steps) {
  const files = new Map(), notes = []
  const folder = kind => path.join(root, 'src/Core/Data', FOLDERS[kind])
  const embedded = (kind, id) => {
    const file = path.join(folder(kind), `${id}.json`)
    if (!fs.existsSync(file)) throw new Error(`組込データにありません: ${kind}/${id}`)
    return parse(fs.readFileSync(file, 'utf8'))
  }
  const entry = (card, name) => {
    const found = card.versions?.find(v => v.version === name)
    if (!found) throw new Error(`カード ${card.id} に版 ${name} がありません`)
    return found
  }
  const open = (kind, id) => {
    const key = `${kind}/${id}`
    if (!files.has(key)) {
      const data = embedded(kind, id)
      // カードは有効版だけを書く。読む側（CardOverrideMerger）が、同じ名前の版を置き換える。
      files.set(key, kind === 'cards'
        ? { id, activeVersion: data.activeVersion, versions: [entry(data, data.activeVersion)] } : data)
    }
    return files.get(key)
  }
  const split = target => {
    const [kind, id, ...rest] = target.split('/')
    if (!FOLDERS[kind] || !id || rest.length) throw new Error(`対象の書き方が違います: ${target}（characters・enemies・cards のどれか/ID）`)
    return [kind, id]
  }
  const matching = (kind, id) => {
    const filter = kind === 'enemies' && /^act:([0-9]+)(?::([A-Za-z]+))?$/.exec(id)
    if (!filter) return [id]
    const ids = fs.readdirSync(folder(kind)).filter(f => f.endsWith('.json')).sort().map(f => embedded(kind, f.slice(0, -5)))
      .filter(e => e.act === Number(filter[1]) && (!filter[2] || e.tier === filter[2])).map(e => e.id)
    if (!ids.length) throw new Error(`当てはまる敵がいません: ${id}`)
    return ids
  }

  for (const [name, ...values] of steps) {
    if (name === '--set') {
      const [target, expression] = values, [kind, id] = split(target)
      const results = matching(kind, id).map(each => {
        const data = open(kind, each)
        return change(kind === 'cards' ? data.versions[0].spec : data, expression)
      })
      const changed = results.filter(r => !same(r.before, r.after)).length
      if (!changed) throw new Error(`何も変わりません: ${target} ${expression}`)
      notes.push(results.length === 1
        ? `${target} ${expression}: ${JSON.stringify(results[0].before)} → ${JSON.stringify(results[0].after)}`
        : `${target} ${expression}: ${results.length} 体のうち ${changed} 体が変わる（残りは四捨五入で同じ値）`)
    } else if (name === '--deck') {
      const [character, from, to] = values, data = open('characters', character)
      embedded('cards', to)
      const count = data.deck.filter(id => id === from).length
      if (!count || from === to) throw new Error(`初期デッキで替える札がありません: ${character} ${from}`)
      data.deck = data.deck.map(id => id === from ? to : id)
      notes.push(`${character} の初期デッキ: ${from} ${count} 枚 → ${to}`)
    } else if (name === '--card') {
      const [id, version] = values, data = open('cards', id)
      if (data.activeVersion === version) throw new Error(`カード ${id} は、もう版 ${version} です`)
      notes.push(`${id}: 版 ${data.activeVersion} → ${version}`)
      data.activeVersion = version
      data.versions = [entry(embedded('cards', id), version)]
    } else {
      const [revision, target] = values, [kind, id] = split(target)
      if (kind !== 'characters') throw new Error('--git で戻せるのは characters だけです（カードは --card で版を選ぶ）')
      if (files.has(target)) throw new Error(`--git は、${target} のほかの変更より先に書いてください`)
      embedded(kind, id)
      files.set(target, parse(execFileSync('git', ['show', `${revision}:src/Core/Data/${FOLDERS[kind]}/${id}.json`],
        { cwd: root, encoding: 'utf8' })))
      notes.push(`${target}: ${revision} の定義`)
    }
  }
  for (const [key, data] of files) {
    if (!key.startsWith('cards/')) continue
    const card = embedded('cards', data.id), now = entry(card, card.activeVersion).spec, next = data.versions[0].spec
    for (const cost of ['cost', 'upgradedCost'])
      if (!same(now[cost] ?? null, next[cost] ?? null)) throw new Error(`${data.id}: コストの変更は差し替えでは測れません。組込データを直し、両側を方針 Roster で測ってください`)
  }
  return { files, notes }
}

/** コマンドの引数を、出力先と変更の並びに分ける。 */
export function readArguments(args) {
  let out = null
  const steps = []
  for (let i = 0; i < args.length;) {
    const name = args[i], count = name === '--out' ? 1 : ARGUMENTS[name]
    const values = args.slice(i + 1, i + 1 + count)
    if (!count || values.length < count) throw new Error(`知らない・足りない引数です: ${name}`)
    if (name === '--out') out = values[0]
    else steps.push([name, ...values])
    i += 1 + count
  }
  if (!out || !steps.length) throw new Error('使い方: node tools/balance-report/make-overrides.mjs --out <新しいフォルダー> <変更>...（変更の書き方はファイルの先頭）')
  return { out, steps }
}

export function writeOverrides(out, files) {
  // 前の実験のファイルが残ったフォルダーへ足すと、2 つの変更が混ざる。
  if (fs.existsSync(out)) throw new Error(`出力先がもうあります: ${out}`)
  for (const [key, data] of files) {
    const file = path.join(out, `${key}.json`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(data, null, 1) + '\n')
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { out, steps } = readArguments(process.argv.slice(2))
    const { files, notes } = buildOverrides(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), steps)
    writeOverrides(out, files)
    console.log([...notes, `${files.size} ファイル → ${out}`].join('\n'))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
