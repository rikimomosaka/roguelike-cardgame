// カードの管理番号（例: SXWCA01）を振る・振り直す道具（docs/current-card-code-spec.md）。
//
//   node tools/card-codes.mjs                    振り直す（レアリティ・タイプを変えた後、カードを足した・消した後に実行）
//   node tools/card-codes.mjs move <カードID> <所属3文字>   枠を移す（例: move striker_rare_sunder S1K）
//   node tools/card-codes.mjs --check            変更が要るかだけ調べる（要るなら終了コード 1）
//
// やること:
//   1. 各カードの「所属 3 文字」を決める（すでに管理番号があればその所属を使う。無ければデータから決める）。
//   2. レアリティとカードタイプの文字をデータから入れ、同じ条件の中で連番を 01 から詰める（今の並び順は保つ）。
//   3. カードの JSON に "code" を書き、ファイル名を「内部の ID.json」にそろえる。
//   4. 一覧表 docs/current-card-pool-list.md を作り直す（枠ごとの定数との差も出す）。
// カードの ID（内部の ID）は変えない。他のデータ・テスト・セーブは ID で指しているので、振り直しても壊れない。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(root, 'src/Core/Data')
const cardsDir = path.join(dataDir, 'Cards')
const listPath = path.join(root, 'docs/current-card-pool-list.md')

const CLASS_LETTER = { Striker: 'S', Guardian: 'G', Tactician: 'T', Enhancer: 'E' }
const CLASS_NAME = { S: 'ストライカー', G: 'ガーディアン', T: 'タクティシャン', E: 'エンハンサー', U: 'ユニバーサル', X: '特殊', M: '敵・ユニット' }
const RARITY_LETTER = { 1: 'C', 2: 'R', 3: 'E', 4: 'L', 5: 'X' }
const TYPE_LETTER = { Attack: 'A', Skill: 'S', Power: 'P', Unit: 'U', Status: 'J', Curse: 'H' }
const SCOPE_NAME = {
  W: '汎用', K: '共有', P: '専用', D: '初期デッキ', V: 'イベント限定', H: '商人限定', N: '戦闘中の生成',
}
const TIER_LETTER = { Weak: 'Z', Strong: 'Z', Elite: 'F', Boss: 'B' }

// 枠ごとの定数（レアリティ → タイプ → 枚数）。docs/current-card-code-spec.md と同じ値にする。
const QUOTA = {
  W: { C: { A: 4, S: 4 }, R: { A: 3, S: 2, P: 1 }, E: { A: 1, S: 1, P: 2 } },
  K: { C: { A: 1, S: 1 }, R: { A: 1, S: 1 }, E: { A: 1, S: 1 } },
  P: { C: { A: 1, S: 1 }, R: { A: 1, S: 1 }, E: { A: 1, S: 1 } },
  UXW: { C: { A: 4, S: 4 }, R: { A: 4, S: 4 }, E: { A: 4, S: 4 } },
}
const BASIC_KINDS = 2 // クラスの基本（?XD）
const STARTER_KINDS = 5 // キャラの固有の初期カード（?nD）

function readJsonDir(dir) {
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(file => {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8')
    return { file, raw, json: JSON.parse(raw) }
  })
}

const cards = readJsonDir(cardsDir)
const characters = readJsonDir(path.join(dataDir, 'Characters')).map(c => c.json)
const enemies = readJsonDir(path.join(dataDir, 'Enemies')).map(c => c.json)
const units = readJsonDir(path.join(dataDir, 'Units')).map(c => c.json)

const characterPrefix = new Map() // キャラ ID → "S1"
for (const character of characters) {
  const letter = CLASS_LETTER[character.characterClass ?? 'Striker']
  if (!Number.isInteger(character.cardCodeNumber)) {
    throw new Error(`character '${character.id}' needs "cardCodeNumber" (0-9) to build card codes`)
  }
  characterPrefix.set(character.id, `${letter}${character.cardCodeNumber}`)
}

function activeSpec(json) {
  return (json.versions ?? []).find(v => v.version === json.activeVersion)?.spec ?? {}
}

function deckUsers(list, cardId) {
  return list.filter(owner => (owner.deck ?? []).some(entry => (entry.cardId ?? entry) === cardId)
    || (owner.openingActions ?? []).includes(cardId))
}

/** 管理番号がまだ無いカードの所属 3 文字を、データから決める。 */
function defaultPrefix(json) {
  const spec = activeSpec(json)
  const kinds = json.poolKinds ?? []
  const eligible = json.eligibleCharacterIds ?? []
  if (json.poolClass === 'Enemy') {
    const users = deckUsers(enemies, json.id)
    const acts = [...new Set(users.map(u => u.act))]
    const tiers = [...new Set(users.map(u => TIER_LETTER[u.tier]))]
    if (users.length > 1 || users.length === 0) return 'MXW' // 何体もが使う共通の行動
    if (acts.length !== 1 || tiers.length !== 1 || !tiers[0]) throw new Error(`cannot place enemy card '${json.id}'`)
    return `M${acts[0]}${tiers[0]}`
  }
  if (!json.poolClass) {
    if (spec.cardType === 'Curse') return 'XXH'
    if (spec.cardType === 'Status') return 'XXJ'
    if (deckUsers(units, json.id).length > 0) return 'MXZ'
    return 'XXN'
  }
  if (json.poolClass === 'Universal') return kinds.includes('Basic') ? 'UXD' : kinds.includes('Reward') ? 'UXW' : 'UXV'
  const letter = CLASS_LETTER[json.poolClass]
  const owner = eligible.length === 1 ? characterPrefix.get(eligible[0]) : null
  if (kinds.includes('Basic')) return owner ? `${owner}D` : `${letter}XD`
  if (kinds.includes('Reward')) return owner ? `${owner}P` : `${letter}XW`
  return owner ? `${owner}N` : `${letter}XV`
}

function rarityLetter(prefix, spec) {
  // 敵・ユニットの行動と特殊なカードには、レアリティの意味が無い。
  if (prefix[0] === 'M' || prefix[0] === 'X') return 'X'
  return RARITY_LETTER[spec.rarity] ?? 'X'
}

// ---- 引数 ----
const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
const moves = new Map()
if (args[0] === 'move') {
  const [, id, prefix] = args
  if (!id || !/^[SGTEUXM][0-9X][A-Z]$/.test(prefix ?? '')) {
    console.error('usage: node tools/card-codes.mjs move <cardId> <3-letter prefix>')
    process.exit(2)
  }
  if (!cards.some(c => c.json.id === id)) { console.error(`unknown card id '${id}'`); process.exit(2) }
  moves.set(id, prefix)
}

// ---- 振り直し ----
const CODE = /^([SGTEUXM][0-9X][A-Z])([CRELX])([ASPUJH])(\d\d)$/
const entries = cards.map(card => {
  const spec = activeSpec(card.json)
  const old = CODE.exec(card.json.code ?? '')
  const prefix = moves.get(card.json.id) ?? old?.[1] ?? defaultPrefix(card.json)
  const type = TYPE_LETTER[spec.cardType]
  if (!type) throw new Error(`card '${card.json.id}' has unknown cardType '${spec.cardType}'`)
  const bucket = `${prefix}${rarityLetter(prefix, spec)}${type}`
  // 並び順: 同じ条件の中に居続けるカードは今の番号順。新しく入ったカードは後ろへ（コスト → ID の順）。
  const stays = old && `${old[1]}${old[2]}${old[3]}` === bucket
  return { card, spec, prefix, bucket, order: stays ? Number(old[4]) : 1000 + (spec.cost ?? 0), id: card.json.id }
})
const buckets = new Map()
for (const entry of entries) {
  if (!buckets.has(entry.bucket)) buckets.set(entry.bucket, [])
  buckets.get(entry.bucket).push(entry)
}
for (const [bucket, list] of buckets) {
  list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  if (list.length > 99) throw new Error(`${bucket} has more than 99 cards`)
  list.forEach((entry, index) => { entry.code = `${bucket}${String(index + 1).padStart(2, '0')}` })
}

// ---- 書き込み ----
let changed = 0
const renames = []
for (const entry of entries) {
  const { card, code } = entry
  let raw = card.raw
  if (card.json.code !== code) {
    const eol = raw.includes('\r\n') ? '\r\n' : '\n'
    if (/^\s*"code":\s*"[^"]*",?\r?$/m.test(raw)) {
      raw = raw.replace(/^(\s*"code":\s*)"[^"]*"/m, `$1"${code}"`)
    } else {
      // 字下げは空白とタブだけを拾う（\s だと CRLF の \n まで拾ってしまう）。
      const idLine = /^([ \t]*)"id":\s*"[^"]*",/m.exec(raw)
      if (!idLine) throw new Error(`cannot find the id line in ${card.file}`)
      const at = idLine.index + idLine[0].length
      raw = `${raw.slice(0, at)}${eol}${idLine[1]}"code": "${code}",${raw.slice(at)}`
    }
  }
  // ファイル名は「内部の ID.json」（開発用のデータ管理画面が ID からファイルを探すため。管理番号は名前に入れない）。
  const targetFile = `${card.json.id}.json`
  if (raw !== card.raw || card.file !== targetFile) {
    changed++
    renames.push({ from: card.file, to: targetFile, raw })
  }
}

if (checkOnly) {
  if (changed) { console.error(`${changed} card file(s) need renumbering: run "node tools/card-codes.mjs"`); process.exit(1) }
} else if (changed) {
  // 名前の入れ替え（A→B と B→A）でも衝突しないよう、いったん仮の名前へ移してから置く。
  for (const [index, rename] of renames.entries()) {
    rename.temp = `__renumber_${index}.tmp`
    fs.renameSync(path.join(cardsDir, rename.from), path.join(cardsDir, rename.temp))
  }
  for (const rename of renames) {
    fs.writeFileSync(path.join(cardsDir, rename.temp), rename.raw)
    fs.renameSync(path.join(cardsDir, rename.temp), path.join(cardsDir, rename.to))
  }
}

// ---- 一覧表 ----
const characterName = new Map(characters.map(c => [characterPrefix.get(c.id), c.name]))
function prefixLabel(prefix) {
  const [group, who, scope] = prefix
  if (group === 'M') {
    const tier = { W: '全ての敵が共通で使う行動', Z: '雑魚・ユニットの固有行動', F: '強敵の固有行動', B: 'ボスの固有行動' }[scope] ?? scope
    return `${who === 'X' ? '' : `階層 ${who} の`}${tier}`
  }
  if (group === 'X') return { H: 'カース', J: '状態異常のカード', N: '持ち主の無い生成カード' }[scope] ?? scope
  const owner = who === 'X' ? CLASS_NAME[group] : (characterName.get(`${group}${who}`) ?? `${group}${who}`)
  // 基本カード（攻撃の基本・防御の基本）は全クラス共通のユニバーサル（UXD、2026-12-05〜）。
  const scopeName = scope === 'D' && who === 'X' ? (group === 'U' ? '基本（全クラス共通）' : 'クラスの基本') : SCOPE_NAME[scope] ?? scope
  return `${owner} ${scopeName}`
}
function quotaFor(prefix) {
  if (QUOTA[prefix]) return QUOTA[prefix]
  if ('SGTE'.includes(prefix[0]) && QUOTA[prefix[2]]) return QUOTA[prefix[2]]
  return null
}

const byPrefix = new Map()
for (const entry of entries) {
  if (!byPrefix.has(entry.prefix)) byPrefix.set(entry.prefix, [])
  byPrefix.get(entry.prefix).push(entry)
}
const groupOrder = 'SGTEUXM'
const scopeOrder = 'DWKPVHNZFBJ'
const prefixes = [...byPrefix.keys()].sort((a, b) =>
  groupOrder.indexOf(a[0]) - groupOrder.indexOf(b[0])
  || (a[0] === 'M' ? a.localeCompare(b) : 0)
  || scopeOrder.indexOf(a[2]) - scopeOrder.indexOf(b[2])
  || a[1].localeCompare(b[1]))

const out = []
const problems = []
out.push('# カードプール一覧（管理番号順）')
out.push('')
out.push('`node tools/card-codes.mjs` が組込データから作る。**手で直さない。** 管理番号の決まりは [current-card-code-spec.md](current-card-code-spec.md)。')
out.push('')
out.push('## 枠ごとの枚数と定数')
out.push('')
out.push('A = アタック、S = スキル、P = アーツ、U = ユニット、H = カース。「差」は定数に対する過不足（+ は多い、− は足りない）。')
out.push('')
out.push('| 所属 | 枠 | 枚数 | 定数 | 差 |')
out.push('|---|---|---|---|---|')
for (const prefix of prefixes) {
  const list = byPrefix.get(prefix)
  const quota = quotaFor(prefix)
  let quotaText = '–'
  let diffText = '–'
  if (quota) {
    const diffs = []
    let total = 0
    for (const [rarity, types] of Object.entries(quota)) {
      for (const [type, want] of Object.entries(types)) {
        total += want
        const have = list.filter(e => e.code[3] === rarity && e.code[4] === type).length
        if (have !== want) diffs.push(`${{ C: 'コモン', R: 'レア', E: 'エピック' }[rarity]}${type} ${have > want ? '+' : '−'}${Math.abs(have - want)}`)
      }
    }
    for (const entry of list) {
      if (quota[entry.code[3]]?.[entry.code[4]] === undefined) diffs.push(`${entry.code} は定数に無い条件`)
    }
    quotaText = String(total)
    diffText = diffs.length ? diffs.join('、') : '一致'
    if (diffs.length) problems.push(`${prefix}: ${diffs.join(', ')}`)
  } else if ('SGTEU'.includes(prefix[0]) && prefix[2] === 'D') {
    const want = prefix[1] === 'X' ? BASIC_KINDS : STARTER_KINDS
    quotaText = `${want} 種`
    diffText = list.length === want ? '一致' : `${list.length > want ? '+' : '−'}${Math.abs(list.length - want)} 種`
    if (list.length !== want) problems.push(`${prefix}: ${diffText}`)
  }
  out.push(`| \`${prefix}\` | ${prefixLabel(prefix)} | ${list.length} | ${quotaText} | ${diffText} |`)
}
// まだ 1 枚も無い共有・専用の枠も、足りないものとして出す。
for (const [id, prefix] of characterPrefix) {
  const character = characters.find(c => c.id === id)
  if (character.hidden) continue
  for (const scope of ['K', 'P']) {
    if (byPrefix.has(`${prefix}${scope}`)) continue
    out.push(`| \`${prefix}${scope}\` | ${character.name} ${SCOPE_NAME[scope]} | 0 | 6 | 全部足りない |`)
    problems.push(`${prefix}${scope}: empty`)
  }
}
out.push('')
for (const prefix of prefixes) {
  const rank = code => 'CRELX'.indexOf(code[3]) * 10 + 'ASPUJH'.indexOf(code[4])
  const list = byPrefix.get(prefix).slice().sort((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code))
  out.push(`## \`${prefix}\` ${prefixLabel(prefix)}（${list.length}）`)
  out.push('')
  out.push('| 管理番号 | 名前 | コスト | 内部の ID |')
  out.push('|---|---|---|---|')
  for (const entry of list) {
    const name = entry.card.json.displayName ?? entry.card.json.name
    out.push(`| \`${entry.code}\` | ${name} | ${entry.spec.cost ?? '–'} | \`${entry.id}\` |`)
  }
  out.push('')
}
const listText = out.join('\n')
const currentList = fs.existsSync(listPath) ? fs.readFileSync(listPath, 'utf8').replace(/\r\n/g, '\n') : ''
if (checkOnly) {
  if (currentList !== listText) { console.error('docs/current-card-pool-list.md is out of date: run "node tools/card-codes.mjs"'); process.exit(1) }
  console.log('card codes are up to date')
} else {
  fs.writeFileSync(listPath, listText)
  console.log(`${entries.length} cards, ${changed} file(s) updated, list written to docs/current-card-pool-list.md`)
}
if (problems.length) {
  console.log(`\n定数との差（${problems.length} 枠）:`)
  for (const problem of problems) console.log(`  ${problem}`)
}
