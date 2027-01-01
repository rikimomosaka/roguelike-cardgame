#!/usr/bin/env node
// 2 つの計測（manifest.json・runs.jsonl）を、同じキャラ・同じ種の出発どうしで突き合わせ、突破率の差を出す。
//   node tools/balance-report/compare.mjs <基準のフォルダー> <変更後のフォルダー> [--characters <ID,ID>] [--out 報告.md]
// 出発が 1 つでもそろわない・失敗したランがある時は、数字を出さずに止まる。
// --characters は、12 人で採った基準から一部のキャラだけを取り出して、そのキャラだけで採った計測と比べる時に使う（両側に効く）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ACTS = [1, 2, 3]
const FINISHED = new Set(['victory', 'defeat', 'capped'])

/** 対の差の 95% 区間（Agresti–Min の補正。食い違いが 0 組でも幅を持つ）。lost = 基準だけ突破、won = 変更後だけ突破。 */
export function pairedDifference(lost, won, pairs) {
  const n = pairs + 2, b = lost + 0.5, c = won + 0.5
  const center = (c - b) / n
  const half = 1.959964 * Math.sqrt(b + c - (c - b) ** 2 / n) / n
  return { difference: (won - lost) / pairs, low: center - half, high: center + half }
}

/** 食い違った組だけを使う正確な両側検定（McNemar）。 */
export function exactPValue(lost, won) {
  const n = lost + won
  if (!n) return 1
  let logTerm = -n * Math.LN2, tail = 0
  for (let k = 0; k <= Math.min(lost, won); k++) {
    tail += Math.exp(logTerm)
    logTerm += Math.log(n - k) - Math.log(k + 1)
  }
  return Math.min(1, 2 * tail)
}

/** 1 つの計測を「キャラ|依頼した種」で引けるようにする。characters があれば、そのキャラだけ。 */
export function readRuns(folder, characters = null) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'))
  const results = new Map(fs.readFileSync(path.join(folder, 'runs.jsonl'), 'utf8').split(/\r?\n/)
    .filter(line => line.trim()).map(line => JSON.parse(line)).map(run => [run.jobId, run]))
  const runs = new Map()
  for (const id of characters ?? [])
    if (!manifest.jobs.some(job => job.characterId === id)) throw new Error(`${folder}: ${id} の記録がありません`)
  for (const job of manifest.jobs) {
    if (characters && !characters.includes(job.characterId)) continue
    const key = `${job.characterId}|${job.requestedSeed}`
    const run = results.get(job.jobId)
    if (runs.has(key)) throw new Error(`${folder}: ${key} が 2 回あります（方針は 1 つずつ比べる）`)
    if (!run || !FINISHED.has(run.result)) throw new Error(`${folder}: ${job.jobId} は ${run?.result ?? '記録なし'} です`)
    runs.set(key, { characterId: job.characterId, seed: job.actualSeed, ...run })
  }
  return { manifest, runs }
}

const percent = value => `${(value * 100).toFixed(1)}%`
const points = value => `${value < 0 ? '' : '+'}${(value * 100).toFixed(1)}`

/** キャラごと（と、全キャラの合計）の対の差。 */
export function compare(base, changed) {
  const missing = [...new Set([...base.runs.keys(), ...changed.runs.keys()])]
    .filter(key => !base.runs.has(key) || !changed.runs.has(key))
  if (missing.length) throw new Error(`片方にしか無い出発が ${missing.length} 件あります（例: ${missing[0]}）`)
  const groups = new Map()
  for (const [key, a] of base.runs) {
    const b = changed.runs.get(key)
    if (a.seed !== b.seed) throw new Error(`${key}: 実際の種が違います（${a.seed} と ${b.seed}）`)
    for (const name of [a.characterId, '全体']) {
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name).push([a, b])
    }
  }
  return [...groups].map(([name, pairs]) => ({
    name, pairs: pairs.length,
    capped: [0, 1].map(side => pairs.filter(pair => pair[side].result === 'capped').length),
    acts: ACTS.map(act => {
      const passed = side => pairs.filter(pair => pair[side].clearedActs >= act).length
      const lost = pairs.filter(([a, b]) => a.clearedActs >= act && b.clearedActs < act).length
      const won = pairs.filter(([a, b]) => a.clearedActs < act && b.clearedActs >= act).length
      return { act, base: passed(0), changed: passed(1), lost, won, p: exactPValue(lost, won),
        ...pairedDifference(lost, won, pairs.length) }
    }),
  }))
}

export function render(base, changed) {
  const label = ({ manifest: m }) =>
    `方針 ${[...new Set((m.jobs ?? []).map(job => job.policyId))].join('・') || '記録なし'}／版 ${m.commit ?? '記録なし'}／データ ${m.dataSha256 ?? '記録なし'}／` +
    `差し替え ${m.overridesSha256 ?? 'なし'}／敵の重み ${m.cpu?.enemyUsesHeroWeights ? '旧' : '既定'}／次ターン比較 ${m.cpu?.nextTurnLookahead ? 'あり' : 'なし'}`
  const out = ['# 対の比較', '', `- 基準: ${label(base)}`, `- 変更後: ${label(changed)}`,
    '- 突破率は累積（全出発が分母。打ち切りは突破に含めない）。差の括弧は 95% 区間。p は食い違った組だけの正確な両側検定で、層・キャラの数による補正はしていない。', '',
    '| キャラ | 層 | 組 | 基準 | 変更後 | 差（ポイント） | 基準だけ突破 | 変更後だけ突破 | p | 打ち切り |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
  for (const group of compare(base, changed))
    for (const a of group.acts)
      out.push(`| ${group.name} | ${a.act} | ${group.pairs} | ${percent(a.base / group.pairs)} | ${percent(a.changed / group.pairs)} | ` +
        `${points(a.difference)}（${points(a.low)}〜${points(a.high)}） | ${a.lost} | ${a.won} | ${a.p.toFixed(3)} | ${group.capped.join('→')} |`)
  return out.join('\n') + '\n'
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [base, changed, ...rest] = process.argv.slice(2)
  const options = {}
  for (let i = 0; i < rest.length; i += 2) options[rest[i]] = rest[i + 1]
  if (!base || !changed || Object.entries(options).some(([name, value]) => !['--characters', '--out'].includes(name) || !value)) {
    console.error('使い方: node tools/balance-report/compare.mjs <基準のフォルダー> <変更後のフォルダー> [--characters <ID,ID>] [--out 報告.md]')
    process.exit(2)
  }
  try {
    const characters = options['--characters']?.split(',') ?? null, target = options['--out']
    const text = render(readRuns(base, characters), readRuns(changed, characters))
    if (target) fs.writeFileSync(target, text)
    else process.stdout.write(text)
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
