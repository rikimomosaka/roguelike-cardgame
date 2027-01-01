// ランCPU（src/Core/Run/Cpu）へ渡す査定 JSON を作る。呼び出しは `node tools/card-value-audit.mjs --json <出力先>`。
//
// 点数の表はここにも C# にも持たない。全部 cardValue.ts に計算させ、その結果を部品に分けるだけ。
// 組込データだけを見る（data-local の上書きは入れない）。計測が組込データで歩くため。
// 読む側は RunValueTable.cs。データの指紋の作り方は、両方で同じにする。
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { assessCardSpec, valueCard } from '../../src/Client/src/cardValue/cardValue.ts'

export const SCHEMA = 1
/** 指紋に入れるデータのフォルダー（点数を出す元になる物）。 */
export const FINGERPRINT_FOLDERS = ['Cards', 'Potions', 'Relics']
/** 実測の係数の土台に、さらに入れるフォルダー（失う HP が変わる物）。 */
const ENEMY_FOLDERS = ['Encounters', 'Enemies']
/** 実測の係数の置き場所。作るのは roster-calibration.mjs。無ければ、較正なしの JSON になる（方針の版 /1 は使える）。 */
export const CALIBRATION_FILE = 'tools/balance-report/roster-calibration.json'

const normalize = text => text.replace(/^﻿/, '').replace(/\r\n/g, '\n')
const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex')
const readJson = file => JSON.parse(normalize(fs.readFileSync(file, 'utf8')))
const jsonFiles = dir => fs.readdirSync(dir).filter(f => f.endsWith('.json'))

/** データの指紋。改行（CRLF/LF）と BOM の違いでは変わらない。 */
export function dataFingerprint(dataDir, folders = FINGERPRINT_FOLDERS) {
  const lines = folders.flatMap(folder => jsonFiles(path.join(dataDir, folder))
    .map(file => `${folder}/${file} ${sha256(normalize(fs.readFileSync(path.join(dataDir, folder, file), 'utf8')))}`))
  return sha256(lines.sort().join('\n'))
}

/** 査定の計算（cardValue.ts）の指紋。 */
export const rulesFingerprint = root =>
  sha256(normalize(fs.readFileSync(path.join(root, 'src/Client/src/cardValue/cardValue.ts'), 'utf8')))

/** 実測の係数の土台の指紋。カードなど・査定の計算・敵のどれかが変わると変わる。作り方は RunValueTable.Basis と同じ。 */
export function calibrationBasis(root) {
  const dataDir = path.join(root, 'src/Core/Data')
  return sha256([dataFingerprint(dataDir), rulesFingerprint(root), dataFingerprint(dataDir, ENEMY_FOLDERS)].join('\n'))
}

/** キャラの項目に、実測の係数を添える。古いかどうかは、読む側（RunValueTable.RequireCalibration）が指紋で決める。 */
export function withCalibration(characters, calibration) {
  return Object.fromEntries(Object.entries(characters).map(([id, entry]) => {
    const own = calibration?.characters?.[id]
    return [id, own ? { ...entry, calibration: own } : entry]
  }))
}

/** 遊べるキャラ（チュートリアル専用は除く）の定義の指紋。キャラの数値や初期デッキが変わったら、査定 JSON を作り直させる。 */
export function characterFingerprints(dataDir, character = null) {
  const ids = jsonFiles(path.join(dataDir, 'Characters')).map(f => f.replace(/\.json$/, ''))
    .filter(id => !id.startsWith('tutorial_')).sort()
  if (character && !ids.includes(character)) throw new Error(`キャラが見つかりません: ${character}（${ids.join(' / ')}）`)
  return Object.fromEntries(ids.filter(id => !character || id === character).map(id => [id, {
    fingerprint: sha256(normalize(fs.readFileSync(path.join(dataDir, 'Characters', `${id}.json`), 'utf8'))),
  }]))
}

const minCombo = e => e.maxComboMin ?? e.comboMin ?? 0
/** 使った時ではなく、後で起きる効果。条件なしのアタックは、査定が発動タイミングを見ずに数えるので含めない。 */
const isLate = e => !!e.trigger && e.trigger !== 'OnPlayCard' && !(e.action === 'attack' && !minCombo(e))
const bare = e => ({ ...e, trigger: null, maxComboMin: null, comboMin: null })

/** 残光を付ける部分だけを、1 つずつの効果に分ける。 */
const afterimages = effects => effects.filter(e => e.action === 'buff').flatMap(e =>
  (e.statusChanges ?? [{ name: e.name, amount: e.amount }])
    .filter(c => c.name === 'afterimage').map(c => ({ ...bare(e), statusChanges: [c] })))

/** 味方全体へのバフ・回復を、本人 1 人の分だけにする（査定は味方の人数を見込んで多めに数える）。 */
const solo = e => e.scope === 'all' && e.side !== 'enemy' && ['buff', 'heal'].includes(e.action) ? { ...e, scope: 'single' } : e

/** カードの通常版か強化版を、デッキの働きの見積もりに要る部品へ分ける。 */
export function cardSide(spec, upgraded, lookup) {
  const points = effects => assessCardSpec({ effects }, false, lookup).points
  const unit = (action, amountSource) => points([{ action, scope: action === 'attack' ? 'single' : 'self', amountSource }])
  const effects = (upgraded ? spec.upgradedEffects : null) ?? spec.effects ?? []
  const base = {
    rarity: spec.rarity, cardType: spec.cardType, cost: spec.cost,
    keywords: upgraded ? spec.upgradedKeywords : spec.keywords,
    abilities: upgraded ? spec.upgradedAbilities : spec.abilities,
  }
  const now = effects.filter(e => !isLate(e))
  const flat = now.filter(e => !minCombo(e))
  const conditional = now.filter(minCombo)
  const flatPoints = assessCardSpec({ ...base, effects: flat }, false, lookup).points
  const total = valueCard(spec, upgraded, lookup)
  // 分けた部品を足すと、正本の査定に戻ること（cardValue.ts の数え方が変わったら、ここで気付く）。
  const sum = flatPoints + conditional.reduce((n, e) => n + points([e]), 0)
  if (Math.abs(sum - total.points) > 1e-6) throw new Error(`査定の部品の合計が合いません: ${sum} ≠ ${total.points}`)

  const attacks = flat.filter(e => e.action === 'attack')
  const ownAttack = attacks.filter(e => e.amountSource === 'selfAttack')
  const ownBlock = flat.filter(e => e.action === 'block' && e.amountSource === 'selfDefense')
  const stacks = list => list.reduce((n, e) => n + e.statusChanges[0].amount, 0)
  const flatAfterimages = afterimages(flat)
  return {
    points: total.points,
    // 能力値を参照する分は、キャラの攻撃力・守備力で計算し直すので外しておく。
    fixed: flatPoints - points(ownAttack) - points(ownBlock),
    fixedAttack: points(attacks) - points(ownAttack),
    attackUnits: points(ownAttack) / unit('attack', 'selfAttack'),
    blockUnits: points(ownBlock) / unit('block', 'selfDefense'),
    afterimage: stacks(flatAfterimages),
    afterimagePoints: points(flatAfterimages),
    // アーツが後のターンに出す効果の、1 回分。
    triggered: spec.cardType === 'Power' ? points(effects.filter(isLate).map(bare)) : 0,
    // 乗勢の効果は、率を掛ける前の点で出す（満たせるかは手札ごとに見る）。
    momentum: conditional.map(e => {
      const raw = bare(e)
      const own = afterimages([raw])
      return {
        min: minCombo(e), points: points([raw]), attack: e.action === 'attack' ? points([raw]) : 0,
        afterimage: stacks(own), afterimagePoints: points(own),
      }
    }),
    // fixed のうち、ほかの味方がいる前提で乗せた分。1 人のランで引く（セラの方針は読まない）。
    partyExtra: points(flat) - points(flat.map(solo)),
    judge: total.extras,
  }
}

/** 状態 1 つを自身（敵の弱体は単体）に付ける点。キャラの特性で意味がなくなる状態の点を、読む側が引くのに使う。 */
function statusPoints(cards, points) {
  const names = new Set()
  const walk = e => {
    if (e.action === 'buff' || e.action === 'debuff')
      for (const c of e.statusChanges ?? [{ name: e.name }]) if (c.name) names.add(`${e.action}:${c.name}`)
  }
  for (const side of cards) for (const e of side) walk(e)
  return Object.fromEntries([...names].sort().map(tag => {
    const [action, name] = tag.split(':')
    return [tag, points([{ action, scope: action === 'buff' ? 'self' : 'single', name, amount: 1 }])]
  }))
}

const activeSpec = c => c.versions
  ? (c.versions.find(v => v.version === c.activeVersion) ?? c.versions[0]).spec
  : c
const upgradable = s => [s.upgradedCost, s.upgradedEffects, s.upgradedKeywords, s.upgradedUsesPerTurn, s.upgradedAbilities]
  .some(v => v != null)

/**
 * @param character 1 人だけの JSON を作る時のキャラ ID。カード・ポーション・レリックの素点は全員で同じ物で、
 *   キャラの項目（characters）だけが絞られる。省略すると 12 人分。
 */
export function buildCardValues(root, character = null) {
  const dataDir = path.join(root, 'src/Core/Data')
  const load = folder => new Map(jsonFiles(path.join(dataDir, folder)).sort()
    .map(f => readJson(path.join(dataDir, folder, f))).map(c => [c.id, c]))
  const cards = load('Cards')
  const lookup = {
    isCurse: id => cards.has(id) && activeSpec(cards.get(id)).cardType === 'Curse',
    cardName: id => cards.get(id)?.displayName ?? cards.get(id)?.name ?? id,
  }
  const points = effects => assessCardSpec({ effects }, false, lookup).points

  const outCards = {}
  const ownEffects = []
  for (const [id, card] of cards) {
    if (card.poolClass === 'Enemy' || id.startsWith('enemy_')) continue
    const spec = activeSpec(card)
    ownEffects.push(spec.effects ?? [], spec.upgradedEffects ?? [])
    outCards[id] = {
      cost: spec.cost ?? null, upgradedCost: spec.upgradedCost ?? null,
      normal: cardSide(spec, false, lookup),
      upgraded: upgradable(spec) ? cardSide(spec, true, lookup) : null,
    }
  }
  const potions = {}
  for (const [id, potion] of load('Potions')) potions[id] = points((activeSpec(potion).effects ?? []).map(bare))
  const relics = {}
  for (const [id, relic] of load('Relics')) {
    const spec = activeSpec(relic)
    relics[id] = spec.implemented === false ? [] : (spec.effects ?? []).map(e => ({
      action: e.action, trigger: e.trigger ?? '', amount: e.amount ?? 0, points: points([bare(e)]),
    }))
  }
  const calibrationFile = path.join(root, CALIBRATION_FILE)
  return {
    schema: SCHEMA,
    dataFingerprint: dataFingerprint(dataDir),
    rulesFingerprint: rulesFingerprint(root),
    // 計測に使った JSON から、どのデータで歩いた記録かを roster-calibration.mjs が確かめるための控え。
    calibrationBasis: calibrationBasis(root),
    blockPoint: points([{ action: 'block', scope: 'self', amount: 1 }]),
    characters: withCalibration(characterFingerprints(dataDir, character),
      fs.existsSync(calibrationFile) ? readJson(calibrationFile) : null),
    statusPoints: statusPoints(ownEffects, points),
    cards: outCards, potions, relics,
  }
}
