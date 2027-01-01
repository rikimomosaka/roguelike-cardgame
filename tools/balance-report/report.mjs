#!/usr/bin/env node
// 計測の記録（manifest.json・runs.jsonl・battles.jsonl・decisions.jsonl）だけを読み、表にする。
//   node tools/balance-report/report.mjs <記録のフォルダー> [--out 報告.md]
// 記録の形は BalanceRunner の下書き（2027-01-01）に合わせた暫定。必要な項目が無ければ、行を示して止まる。
// カードを取ったランの突破率は出さない（強いランほど良い札を取れるので、カードの強さに見えてしまう）。
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const ACTS = [1, 2, 3]
const FINISHED = new Set(['victory', 'defeat', 'capped'])
// 95% 区間の片側がこれより広い割合には印を付ける（400 ランで約 ±5 ポイント）。
const WIDE = 0.05

/** 割合の 95% 区間（Wilson）。分母が 0 なら null。 */
export function wilson(hit, total) {
  if (!total) return null
  const z = 1.959964, p = hit / total, d = 1 + z * z / total
  const center = (p + z * z / (2 * total)) / d
  const half = z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / d
  return { rate: p, low: Math.max(0, center - half), high: Math.min(1, center + half), half }
}

const percent = value => `${(value * 100).toFixed(1)}%`

function rate(hit, total) {
  const ci = wilson(hit, total)
  if (!ci) return '0/0（未判定）'
  return `${hit}/${total} = ${percent(ci.rate)}（${percent(ci.low)}〜${percent(ci.high)}${ci.half > WIDE ? '・幅が広い' : ''}）`
}

const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
const show = (value, digits = 1) => value === null || value === undefined ? '記録なし' : value.toFixed(digits)

function quantile(values, q) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b), at = (sorted.length - 1) * q, low = Math.floor(at)
  return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (at - low)
}

function need(row, keys, where) {
  for (const key of keys)
    if (row?.[key] === undefined || row[key] === null) throw new Error(`${where}: 「${key}」がありません`)
  return row
}

async function* lines(file) {
  const stream = fs.createReadStream(file, 'utf8')
  let number = 0
  try {
    for await (const line of readline.createInterface({ input: stream, crlfDelay: Infinity })) {
      number++
      if (!line.trim()) continue
      const where = `${path.basename(file)}:${number}`
      let row
      try { row = JSON.parse(line) } catch { throw new Error(`${where}: JSON として読めません`) }
      yield { row, where }
    }
  } finally { stream.destroy() }
}

const newCard = () => ({ offered: 0, taken: 0, other: 0, skipped: 0, gaps: [], shopOffered: 0, bought: 0, upgraded: 0, removed: 0 })

/** 記録を読んで、キャラ × 方針ごとにまとめる。 */
export async function readRecords(folder) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'))
  need(manifest, ['schema', 'jobs'], 'manifest.json')
  const groups = new Map(), byJob = new Map()
  const groupOf = (characterId, policyId) => {
    const key = `${characterId} × ${policyId}`
    if (!groups.has(key)) groups.set(key, { key, planned: 0, runs: [], failed: [], battles: [], cards: new Map() })
    return groups.get(key)
  }
  for (const job of manifest.jobs) {
    need(job, ['jobId', 'characterId', 'policyId'], 'manifest.json の jobs')
    if (byJob.has(job.jobId)) throw new Error(`manifest.json: ${job.jobId} が 2 回出ています`)
    const group = groupOf(job.characterId, job.policyId)
    group.planned++
    byJob.set(job.jobId, { group, run: null })
  }
  const jobOf = (id, where) => byJob.get(id) ?? (() => { throw new Error(`${where}: manifest に無い ${id}`) })()

  for await (const { row, where } of lines(path.join(folder, 'runs.jsonl'))) {
    need(row, ['jobId', 'result', 'reachedAct', 'clearedActs'], where)
    const job = jobOf(row.jobId, where)
    if (job.run) throw new Error(`${where}: ${row.jobId} が 2 回出ています`)
    job.run = row
    ;(FINISHED.has(row.result) ? job.group.runs : job.group.failed).push(row)
  }
  // 途中で失敗したランの戦闘と選択は数えない。
  const counted = id => FINISHED.has(byJob.get(id)?.run?.result)

  for await (const { row, where } of lines(path.join(folder, 'battles.jsonl'))) {
    const battle = need(row.battle ?? row, ['act', 'tier', 'hpBefore', 'hpAfter', 'result'], where)
    const job = jobOf(row.jobId, where)
    if (counted(row.jobId)) job.group.battles.push(battle)
  }

  const visits = new Set()
  for await (const { row, where } of lines(path.join(folder, 'decisions.jsonl'))) {
    const choice = need(row.choice ?? row, ['point', 'options', 'moveId'], where)
    const job = jobOf(row.jobId, where)
    if (!counted(row.jobId)) continue
    const picked = choice.options.find(o => o.id === choice.moveId)
    if (!picked) throw new Error(`${where}: 選んだ手 ${choice.moveId} が候補にありません`)
    countCards(job.group.cards, choice, picked, id => {
      const key = `${row.jobId}|${choice.point.act}|${choice.point.nodeId}|${id}`
      if (visits.has(key)) return false
      visits.add(key)
      return true
    })
  }
  return { manifest, groups: [...groups.values()] }
}

function countCards(cards, choice, picked, firstSeen) {
  const card = id => cards.get(id) ?? cards.set(id, newCard()).get(id)
  const ids = kind => new Set(choice.options.filter(o => o.kind === kind && o.cardId).map(o => o.cardId))

  const offered = ids('take-card')
  const forecasts = new Map((choice.forecasts ?? []).map(f => [f.moveId, f.clearThisAct * f.clearNextAct]))
  const skip = choice.options.find(o => o.kind === 'skip')
  for (const id of offered) {
    const entry = card(id)
    entry.offered++
    if (picked.kind === 'take-card' && picked.cardId === id) entry.taken++
    else if (picked.kind === 'skip') entry.skipped++
    else entry.other++
    const move = choice.options.find(o => o.kind === 'take-card' && o.cardId === id)
    if (skip && forecasts.has(skip.id) && forecasts.has(move.id))
      entry.gaps.push(forecasts.get(move.id) - forecasts.get(skip.id))
  }
  // 商人には何度も聞くので、同じ店の同じ札は 1 回と数える。
  for (const id of ids('buy-card')) if (firstSeen(id)) card(id).shopOffered++
  if (!picked.cardId) return
  if (picked.kind === 'buy-card') card(picked.cardId).bought++
  // 休憩・商人のほか、イベントのカード操作（"event-upgrade"・"event-remove"）も数える。
  if (/^(event-)?upgrade$/i.test(picked.kind)) card(picked.cardId).upgraded++
  if (/^(remove-card|(event-)?remove)$/i.test(picked.kind)) card(picked.cardId).removed++
}

const table = (head, rows) => [
  `| ${head.join(' | ')} |`, `|${head.map((_, i) => i ? '---:' : '---').join('|')}|`,
  ...rows.map(row => `| ${row.join(' | ')} |`), '',
]

const checkpoint = (run, act, kind) => run.checkpoints?.find(c => c.kind === kind && c.state?.act === act)?.state

function clearTable(group) {
  const total = group.runs.length
  return [
    '### 突破率', '',
    ...table(['層', '累積（全出発が分母）', '条件つき（その層へ入ったランが分母）'], ACTS.map(act => {
      const cleared = group.runs.filter(r => r.clearedActs >= act).length
      return [`${act}`, rate(cleared, total), rate(cleared, group.runs.filter(r => r.reachedAct >= act).length)]
    })),
    `打ち切り（ターン上限）${group.runs.filter(r => r.result === 'capped').length} 件は、突破していないランとして分母に入れた。`, '',
  ]
}

function hpTable(group) {
  const rows = ACTS.map(act => {
    const runs = group.runs.filter(r => r.reachedAct >= act)
    // 層の移動での全回復は、回復に数えない。
    const flow = (pick, inBattle) => mean(runs.filter(r => r.steps).map(r => r.steps
      .filter(s => s.act === act && s.delta.reason !== 'act-transition' && (s.delta.reason === 'battle') === inBattle)
      .reduce((sum, s) => sum + (s.delta.hp?.[pick] ?? 0), 0)))
    const hp = kind => mean(runs.map(r => checkpoint(r, act, kind)?.hp).filter(v => v !== undefined))
    return [`${act}`, `${runs.length}`, show(hp('act-entry')), show(flow('damage', true)), show(flow('damage', false)),
      show(flow('healing', true)), show(flow('healing', false)), show(hp('boss-before')), show(hp('boss-after'))]
  })
  return ['### HP の推移（その層へ入ったランの平均。戦闘の数は失った量の合計）', '',
    ...table(['層', 'ラン', '入った時', '戦闘で失う', '戦闘の外で失う', '戦闘中の回復', '戦闘の外の回復', 'ボスの前', 'ボスの後'], rows)]
}

function battleTable(group) {
  const kinds = new Map()
  for (const b of group.battles) {
    const key = `${b.act}|${b.tier}`
    if (!kinds.has(key)) kinds.set(key, [])
    kinds.get(key).push(b)
  }
  const rows = [...kinds].sort(([a], [b]) => a < b ? -1 : 1).map(([key, list]) => {
    const [act, tier] = key.split('|')
    const loss = list.map(b => b.hpBefore - b.hpAfter)
    return [`${act} 層 ${tier}`, `${list.length}`, show(quantile(loss, 0.5)), show(quantile(loss, 0.9)),
      rate(list.filter(b => b.result === 'defeat').length, list.length)]
  })
  return ['### 戦闘ごとの HP の減り（回復を差し引いた値）', '', ...table(['区分', '戦闘', '中央値', '上位 10%', '敗北'], rows)]
}

/**
 * 負けた・止まった戦闘を、相手ごとに並べる。終焉の王の敗北が 10 ターン目に集まるなら、受けるダメージではなく火力不足（時間制限）。
 * 打ち切りで「手札を残した敵のターン」が多ければ、敵が攻撃を見送る膠着（CPU の問題）。
 */
function lossTable(group) {
  const kinds = new Map()
  for (const b of group.battles) {
    if (b.result === 'victory') continue
    const key = `${b.act} 層 ${b.encounterId ?? '記録なし'}（${b.result === 'capped' ? '打ち切り' : '敗北'}）`
    if (!kinds.has(key)) kinds.set(key, [])
    kinds.get(key).push(b)
  }
  const rows = [...kinds].sort(([a, x], [b, y]) => y.length - x.length || (a < b ? -1 : 1)).slice(0, 12).map(([key, list]) => {
    const turns = list.map(b => b.turns).filter(v => v !== undefined)
    const enemyTurns = list.reduce((sum, b) => sum + (b.enemyTurns ?? 0), 0)
    const held = list.reduce((sum, b) => sum + (b.enemyHeldTurns ?? 0), 0)
    return [key, `${list.length}`, show(quantile(turns, 0.5)), `${turns.filter(t => t >= 10).length}`,
      show(mean(list.map(b => b.hp?.damage).filter(v => v !== undefined))), enemyTurns ? percent(held / enemyTurns) : '記録なし']
  })
  return ['### 負けた・止まった戦闘（多い順に 12 件まで）', '',
    ...table(['相手', '戦闘', 'ターンの中央値', '10 ターン以上', '平均の被ダメージ', '手札を残した敵のターン'], rows)]
}

function carryTable(group) {
  const runs = group.runs.filter(r => r.clearedActs >= 1 && checkpoint(r, 1, 'act-exit'))
    .map(r => ({ won: r.clearedActs >= 2, end: checkpoint(r, 1, 'act-exit') }))
  const head = ['### 第 1 層の終わりの状態と、第 2 層の結果', '']
  if (!runs.length) return [...head, '記録なし（第 1 層を抜けたランが無いか、節目の記録が無い）。', '']
  const measures = [
    ['デッキの枚数', e => e.deck.length], ['所持金', e => e.gold],
    ['レリックの数', e => e.relics.length], ['最大 HP', e => e.maxHp],
  ]
  const rows = measures.map(([name, read]) => {
    const middle = quantile(runs.map(r => read(r.end)), 0.5)
    const low = runs.filter(r => read(r.end) <= middle), high = runs.filter(r => read(r.end) > middle)
    const wins = list => rate(list.filter(r => r.won).length, list.length)
    return [name, show(mean(runs.filter(r => r.won).map(r => read(r.end)))),
      show(mean(runs.filter(r => !r.won).map(r => read(r.end)))), show(middle), wins(low), wins(high)]
  })
  return [...head, `第 1 層を抜けた ${runs.length} ラン。並べて見るだけの表で、因果は示さない（ほかの条件もそろっていない）。`, '',
    ...table(['項目', '2 層を突破した平均', '突破できなかった平均', '中央値', '中央値以下の 2 層突破', '中央値より上の 2 層突破'], rows)]
}

function cardTable(group) {
  const rows = [...group.cards].sort(([a, x], [b, y]) => y.offered - x.offered || (a < b ? -1 : 1))
    .map(([id, c]) => [id, `${c.offered}`, c.offered ? rate(c.taken, c.offered) : '提示なし', `${c.other}`, `${c.skipped}`,
      c.gaps.length ? `${(mean(c.gaps) * 100).toFixed(2)}` : '記録なし',
      `${c.bought}/${c.shopOffered}`, `${c.upgraded}`, `${c.removed}`])
  return ['### カードの選択', '',
    '取得率は「方針が選んだ割合」で、カードの強さではない。見込みの差は、選ぶ前の方針自身の計算（取る − 見送る、2 層分の突破見込みのポイント）で、実測ではない。',
    '強化・削除は自分で選んだ分だけ（イベントのランダムな変化は入らない）。', '',
    ...table(['カード', '報酬の提示', '取得', '別の手を選んだ', '全部見送った', '見込みの差', '購入/店の提示', '強化', '削除'], rows)]
}

/** 全員の突破率（累積）を 1 つに並べた表。平均は、キャラ × 方針の組の単純平均。 */
function summaryTable(groups) {
  const measured = groups.filter(g => g.runs.length)
  const share = (group, act) => group.runs.filter(r => r.clearedActs >= act).length / group.runs.length
  const capped = group => group.runs.filter(r => r.result === 'capped').length
  const rows = measured.map(g => [g.key, `${g.runs.length}`, ...ACTS.map(act => percent(share(g, act))), `${capped(g)}`])
  if (measured.length > 1)
    rows.push(['平均（打ち切りは合計）', `${measured.reduce((sum, g) => sum + g.runs.length, 0)}`,
      ...ACTS.map(act => percent(mean(measured.map(g => share(g, act))))), `${measured.reduce((sum, g) => sum + capped(g), 0)}`])
  return ['## 突破率の一覧（累積）', '', ...table(['キャラ × 方針', 'ラン', '層 1', '層 2', '層 3', '打ち切り'], rows)]
}

export function render({ manifest, groups }) {
  const out = ['# ランの計測の集計', '',
    `- 版: ${manifest.commit ?? '記録なし'}／データ: ${manifest.dataSha256 ?? '記録なし'}／記録の形: ${manifest.schema}`,
    '- 割合の括弧は 95% 区間（Wilson）。「幅が広い」は片側が 5 ポイントを超える物で、難度の判断には使わない。', '', ...summaryTable(groups)]
  for (const group of groups) {
    const missing = group.planned - group.runs.length - group.failed.length
    out.push(`## ${group.key}`, '', `出発 ${group.planned}・集計 ${group.runs.length}・失敗 ${group.failed.length}・記録なし ${missing}`, '')
    if (group.failed.length || missing)
      out.push('**この束は未完。失敗したランを除いた数字なので、採用しない。**',
        ...group.failed.slice(0, 5).map(r => `- ${r.jobId}: ${r.result} ${String(r.error ?? '').split('\n')[0]}`), '')
    out.push(...clearTable(group), ...hpTable(group), ...battleTable(group), ...lossTable(group), ...carryTable(group), ...cardTable(group))
  }
  return out.join('\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, flag, target] = process.argv.slice(2)
  if (!folder || (flag && (flag !== '--out' || !target))) {
    console.error('使い方: node tools/balance-report/report.mjs <記録のフォルダー> [--out 報告.md]')
    process.exit(2)
  }
  try {
    const text = render(await readRecords(folder))
    if (target) fs.writeFileSync(target, text)
    else process.stdout.write(text)
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
