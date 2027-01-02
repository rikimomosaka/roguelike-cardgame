#!/usr/bin/env node
// 12 人の係数を、較正用の記録（方針 Roster = roster-standard/1、種の基準 7919）の実測から作る。
//   node tools/balance-report/roster-calibration.mjs --in <記録のフォルダー> --values <その計測に使った card-values.json> [--out <書き出し先>]
// 既定の書き出し先は roster-calibration.json。既にあれば、記録にいるキャラの項目だけを入れ替える。
// この後で査定 JSON を作り直すと（node tools/card-value-audit.mjs --json …）、方針の版 /3（Roster3）が使えるようになる。
// 採り直す時は、下の VERSION を 1 つ上げ、RosterRunPolicy と BalanceRunner に同じ番号の版を足す。
//
// 評価用（20270102 など）・分岐用（777001）の種、差し替え（--overrides）つきの記録は受け付けない。
// 戦闘が MIN 戦に満たない所は null = 土台の値（セラは /2、ほかは /1 の仮の値）のまま。
// 戦闘 CPU の版は照合できない。記録の版と CPU の設定を source に残すので、評価の manifest.json と目で比べる。
// 式は RunCoefficients.cs・RunPathModel.cs・StandardRunPolicy.cs と同じ物。向こうを変えたら、ここも直す。
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { CALIBRATION_FILE, calibrationBasis, characterFingerprints } from './card-values.mjs'

export const SEED = 7919
/** BalanceRunner が、ランごとに種を進める幅。 */
const SEED_STEP = 104729
/** 実測に置き換えるのに要る数（戦闘、または行ごとのデッキ）。 */
export const MIN = 20
const ROSTER = 'roster-standard/1'
/** この道具が作る較正で動く方針の版（RunCalibration.Version）。 */
export const VERSION = 3
/** 記録を歩いた、そのキャラの方針。roster-standard/1 の中でも、セラだけは較正済みの /2 で歩く。 */
function walkedBy(id) {
  if (id === 'default') return 'sera-standard/2'
  const revised = !id.startsWith('striker_')
  return id.split('_')[1] + (revised ? '-standard/1.1' : '-standard/1')
}
// RunCoefficients.V2 の StrengthPower・SpreadRate・SpreadFloor。
const POWER = 0.7, SPREAD = 0.4, SPREAD_FLOOR = 0.035
const MAX_LOSS = 3, MAX_RISK = 0.95

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const sum = (list, of) => list.reduce((total, x) => total + of(x), 0)
const round = (value, digits = 4) => value === null ? null : Number(value.toFixed(digits))
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b), at = (sorted.length - 1) / 2
  return (sorted[Math.floor(at)] + sorted[Math.ceil(at)]) / 2
}

const spread = loss => Math.max(SPREAD_FLOOR, SPREAD * loss)
/** HP だけで決まる分の、負ける割合（RunCoefficients.Survive の裏返し）。 */
const defeat = (fight, loss) => 1 / (1 + Math.exp((fight.items + fight.hp - loss) / spread(loss)))
const softplus = x => x > 30 ? x : Math.log1p(Math.exp(x))

/**
 * 平均 loss の戦いで実際に減る HP の平均。持ち物が先に受け、減るのは今ある HP まで（倒れた戦いの本当の損失は見えない）。
 * 通常戦は、方針がばらつきを見ずに平均をそのまま引くので、こちらも合わせる。
 */
function shownLoss(fight, loss, normal) {
  if (normal) return clamp(loss - fight.items, 0, fight.hp)
  const s = spread(loss)
  return s * (softplus((loss - fight.items) / s) - softplus((loss - fight.items - fight.hp) / s))
}

/** 負けた割合のうち、HP だけでは説明できない分。 */
function extraRisk(fights, lost, loss) {
  const expected = sum(fights, f => 1 - defeat(f, loss * f.scale))
  return expected > 0 ? clamp(1 - (fights.length - lost) / expected, 0, MAX_RISK) : 0
}

/**
 * 1 つの区分の、失う HP の目安。戦闘が足りなければ null。
 * fight: { hp, items, lost }（最大 HP に対する割合）、scale（強さと最大 HP による倍率）、result。
 * 「HP と関係なく負ける分」を先に 0 とみなして損失を出し、敗北の数と合うまで交互に直す。
 * 損失の平均だけに押し込むと、1 体の相性の悪い敵への全損が、ほかの敵との戦いまで危なく見せるため。
 * 40 ターンで止まった戦闘は、HP の減りを代表しないので、損失からは外す（risk では負けに数える）。
 */
export function fitLoss(fights, normal = false) {
  const settled = fights.filter(f => f.result !== 'capped')
  if (settled.length < MIN) return null
  const defeats = settled.filter(f => f.result !== 'victory').length
  const seen = sum(settled, f => f.lost)
  let loss = MAX_LOSS, risk = 0
  for (let turn = 0; turn < 200; turn++) {
    let low = 0, high = MAX_LOSS
    for (let i = 0; i < 50; i++) {
      const at = (low + high) / 2
      const total = sum(settled, f => (1 - risk) * shownLoss(f, at * f.scale, normal) + risk * f.hp)
      if (total < seen) low = at
      else high = at
    }
    loss = high
    const next = extraRisk(settled, defeats, loss)
    if (Math.abs(next - risk) < 1e-7) break
    risk = next
  }
  return loss
}

/** 記録の種が、較正用の系列（7919 から、決まった幅で進む）だけか。 */
function requireSeeds(jobs) {
  for (const job of jobs) {
    const at = job.requestedSeed - SEED
    if (!Number.isInteger(at) || at < 0 || at % SEED_STEP !== 0)
      throw new Error(`較正に使えない種の記録です: ${job.jobId} の種 ${job.requestedSeed}（較正用は ${SEED} から始まる系列だけ）`)
  }
}

async function* rows(file) {
  for await (const line of readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity }))
    if (line.trim()) yield line
}

/** 持ち物で減らせる HP（StandardRunPolicy の Items と同じ。ボス戦の満額）。 */
function itemShare(before, potions) {
  const points = before.backpack.items.map(({ definitionId: id }) => {
    const known = potions[id] ?? (id.endsWith('+') ? potions[id.slice(0, -1)] * 2 : NaN)
    return Math.max(4, Number.isFinite(known) ? known : 12)
  })
  const best = points.sort((a, b) => b - a).slice(0, 3)
  return clamp(sum(best, x => x) * 0.6 / before.maxHp, 0, 0.45)
}

/** 記録を読み、キャラごとに、マスへ入る時のデッキ・HP と戦闘の結果を組にする。 */
export async function readFights(folder, potions) {
  const manifest = readJson(path.join(folder, 'manifest.json'))
  requireSeeds(manifest.jobs)
  // 差し替えは組込データの指紋に出ないので、ここで止めないと、別のデータの実測が混ざる。
  if (manifest.overridesSha256) throw new Error('差し替え（--overrides）つきの記録は、較正に使えません')
  const jobs = new Map(), characters = new Map()
  for (const job of manifest.jobs) {
    if (job.policyId !== ROSTER) throw new Error(`${job.jobId}: 方針 ${job.policyId} の記録は使えません（${ROSTER} だけ）`)
    if (!characters.has(job.characterId))
      characters.set(job.characterId, { runs: 0, routes: [], fights: [], unmatched: 0 })
    jobs.set(job.jobId, { character: characters.get(job.characterId), nodes: new Map() })
  }
  // 途中で失敗したランと、まだ終わっていないランは使わない。
  const finished = new Set()
  for await (const line of rows(path.join(folder, 'runs.jsonl'))) {
    const run = JSON.parse(line)
    if (run.result !== 'error' && jobs.has(run.jobId)) finished.add(run.jobId)
  }
  for (const id of [...jobs.keys()]) if (!finished.has(id)) jobs.delete(id)
  for (const job of jobs.values()) job.character.runs++

  for await (const line of rows(path.join(folder, 'decisions.jsonl'))) {
    if (!line.includes('"kind":"route"')) continue
    const { jobId, choice } = JSON.parse(line)
    const job = jobs.get(jobId)
    if (!job || choice.point.kind !== 'route') continue
    const route = {
      act: choice.point.act, row: choice.row, maxHp: choice.before.maxHp,
      work: choice.forecasts.find(f => f.moveId === choice.moveId).deckWork,
      items: itemShare(choice.before, potions),
    }
    job.character.routes.push(route)
    job.nodes.set(`${route.act}|${choice.moveId}`, route)
  }
  for await (const line of rows(path.join(folder, 'battles.jsonl'))) {
    const { jobId, battle } = JSON.parse(line)
    const job = jobs.get(jobId)
    if (!job) continue
    const route = job.nodes.get(`${battle.act}|${battle.nodeId}`)
    if (!route) { job.character.unmatched++; continue }
    const kind = battle.tier === 'Boss' ? 'boss' : battle.tier === 'Elite' ? 'elite'
      : route.row + 1 <= 3 ? 'early' : 'late'      // 方針と同じく、入るマスの行で分ける
    job.character.fights.push({
      act: route.act, row: route.row, work: route.work, maxHp: route.maxHp, kind, result: battle.result,
      hp: battle.hpBefore / route.maxHp,
      lost: clamp(battle.hpBefore - battle.hpAfter, 0, battle.hpBefore) / route.maxHp,
      items: route.items * (kind === 'boss' ? 1 : kind === 'elite' ? 0.5 : 0),
    })
  }
  return characters
}

/** 1 つの層の実測値と、その元になった数。 */
export function calibrateAct(routes, fights, baseMaxHp) {
  const empty = { workStart: null, workEnd: null, earlyLoss: null, lateLoss: null, eliteLoss: null, bossLoss: null,
    fightRisk: null, eliteRisk: null, bossRisk: null }
  const at = row => routes.filter(r => r.row === row).map(r => r.work)
  const start = at(0), end = at(15)
  const count = kind => fights.filter(f => f.kind === kind).length
  const counts = { start: start.length, end: end.length, early: count('early'), late: count('late'), elite: count('elite'),
    boss: count('boss'), capped: fights.filter(f => f.result === 'capped').length }
  // 求める強さが無いと、失う HP も「どの強さの時の値か」が決まらないので、層ごと仮の値のままにする。
  if (start.length < MIN || end.length < MIN) return { act: empty, counts }

  const workStart = median(start)
  // 15 行目（ボスの 1 つ前）までの伸びを、ボスの行（16）まで延ばす。
  const workEnd = workStart + (median(end) - workStart) * 16 / 15
  const scaled = fights.map(f => ({
    ...f,
    scale: clamp(((workStart + (workEnd - workStart) * clamp(f.row, 0, 16) / 16) / f.work) ** POWER, 0.5, 2.5)
      * baseMaxHp / f.maxHp,
  }))
  const of = kind => scaled.filter(f => f.kind === kind)
  const loss = { early: fitLoss(of('early'), true), late: fitLoss(of('late'), true), elite: fitLoss(of('elite')), boss: fitLoss(of('boss')) }
  const risk = kinds => {
    const cells = kinds.filter(kind => loss[kind] !== null)
    if (!cells.length) return null
    // 区分ごとに損失の目安が違うので、scale に掛けておき、1 つの組として数える。
    const list = cells.flatMap(kind => of(kind).map(f => ({ ...f, scale: f.scale * loss[kind] })))
    return extraRisk(list, list.filter(f => f.result !== 'victory').length, 1)
  }
  return {
    act: {
      workStart: round(workStart), workEnd: round(workEnd),
      earlyLoss: round(loss.early), lateLoss: round(loss.late), eliteLoss: round(loss.elite), bossLoss: round(loss.boss),
      fightRisk: round(risk(['early', 'late'])), eliteRisk: round(risk(['elite'])), bossRisk: round(risk(['boss'])),
    },
    counts,
  }
}

/** 計測に使った査定 JSON が、今のデータと同じか。違えば、その記録から作った係数は最初から古い。 */
function requireCurrent(values, root, ids) {
  if (values.calibrationBasis !== calibrationBasis(root))
    throw new Error('計測に使った査定 JSON と、今のカード・査定・敵のデータが違います。今のデータで記録を採り直してください')
  const now = characterFingerprints(path.join(root, 'src/Core/Data'))
  for (const id of ids) {
    if (!now[id]) throw new Error(`キャラが見つかりません: ${id}`)
    if (values.characters?.[id]?.fingerprint !== now[id].fingerprint)
      throw new Error(`計測に使った査定 JSON と、今の「${id}」の定義が違います。記録を採り直してください`)
  }
}

/** 記録のフォルダーと、その計測に使った査定 JSON から、キャラごとの較正を作る。 */
export async function calibrate(folder, values, root) {
  const records = await readFights(folder, values.potions)
  requireCurrent(values, root, records.keys())
  const { commit = null, cpu = null } = readJson(path.join(folder, 'manifest.json'))
  const characters = {}
  for (const [id, record] of records) {
    const baseMaxHp = readJson(path.join(root, 'src/Core/Data/Characters', `${id}.json`)).maxHp
    const acts = [1, 2, 3].map(act => calibrateAct(
      record.routes.filter(r => r.act === act), record.fights.filter(f => f.act === act), baseMaxHp))
    characters[id] = {
      version: VERSION,
      seed: SEED,
      policyId: walkedBy(id),
      characterFingerprint: values.characters[id].fingerprint,
      basis: values.calibrationBasis,
      acts: acts.map(a => a.act),
      source: { commit, cpu },
      runs: record.runs, unmatched: record.unmatched, counts: acts.map(a => a.counts),
    }
  }
  return characters
}

async function main(args) {
  const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : null
  const input = option('--in'), valuesFile = option('--values')
  if (!input || !valuesFile) {
    console.error('使い方: node tools/balance-report/roster-calibration.mjs --in <記録のフォルダー> --values <計測に使った card-values.json> [--out <書き出し先>]')
    return 2
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const out = option('--out') ?? path.join(root, CALIBRATION_FILE)
  const fresh = await calibrate(input, readJson(valuesFile), root)
  const old = fs.existsSync(out) ? readJson(out).characters : {}
  const all = { ...old, ...fresh }
  fs.writeFileSync(out, JSON.stringify({
    schema: 1, characters: Object.fromEntries(Object.keys(all).sort().map(id => [id, all[id]])),
  }, null, 1) + '\n')
  for (const [id, entry] of Object.entries(fresh)) {
    const missing = entry.acts.flatMap((act, i) => Object.keys(act).filter(key => act[key] === null).map(key => `${i + 1}層 ${key}`))
    console.log(`${id}: ${entry.runs} ラン${entry.unmatched ? `・マスと結び付かない戦闘 ${entry.unmatched}` : ''}・仮の値のまま ${missing.join('、') || 'なし'}`)
  }
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2))
