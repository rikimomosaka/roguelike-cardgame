// node tools/cpu-batch-summary.mjs tmp/batches/base.jsonl tmp/batches/stage2.jsonl …
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

const sum = (rows, f) => rows.reduce((n, row) => n + Number(f(row)), 0)
const mean = (rows, f) => sum(rows, f) / rows.length
const win = r => r.outcome === 'Victory'
const hp = r => win(r) ? 100 * sum(r.hp, n => Math.max(0, n)) / sum(r.initial, a => a.MaxHp) : 0
const key = r => JSON.stringify([r.f, r.seed, r.initial, r.deck, r.bag, r.pool, r.overrides])
const lost = r => sum(r.events, e => e.CarryLost)
const rate = n => Number(n.toFixed(2))

// 同じ seed の別条件を独立とせず、種ごとの平均差から正規近似の区間を作る。
function paired(rows, reference, f) {
  const grouped = Object.values(Object.groupBy(rows, r => r.seed))
  const differences = grouped.map(g => mean(g, r => f(r) - f(reference.get(key(r)))))
  const avg = mean(differences, x => x)
  const n = differences.length
  if (n < 2) return [rate(avg)]
  const margin = 1.96 * Math.sqrt(sum(differences, x => (x - avg) ** 2) / (n * (n - 1)))
  return [avg, avg - margin, avg + margin].map(rate)
}

const files = process.argv.slice(2)
if (!files.length) throw Error('戦闘別 JSONL を指定してください')
let baseline
for (const file of files) {
  const all = readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
  const standard = new Map(all.filter(r => r.cap === 2400).map(r => [key(r), r]))
  baseline ??= standard
  for (const [cap, rows] of Object.entries(Object.groupBy(all, r => r.cap))) {
    if (rows.length !== baseline.size || new Set(rows.map(key)).size !== rows.length ||
        rows.some(r => !baseline.has(key(r)) || !standard.has(key(r)))) throw Error('比較条件が異なります ' + file)
    const complete = rows.filter(r => [r, baseline.get(key(r)), standard.get(key(r))]
      .every(x => x.outcome !== 'Pending'))
    const plans = rows.flatMap(r => r.plans)
    const events = rows.flatMap(r => r.events)
    const countTurns = predicate => sum(rows, r => new Set(r.events.filter(predicate)
      .map(e => JSON.stringify([e.Participant, e.Turn]))).size)
    const turns = kind => countTurns(e => e.Kind === kind)
    const calls = rows.flatMap(r => r.calls).sort((a, b) => a - b)
    const diff = ref => complete.length && {
      win: paired(complete, ref, r => 100 * win(r)), hp: paired(complete, ref, hp),
    }
    console.log(basename(file), cap, JSON.stringify({
      n: rows.length, cutoff: sum(rows, r => r.outcome === 'Pending'), wins: sum(rows, win),
      hp: rate(mean(rows.filter(r => r.outcome !== 'Pending'), hp)), turns: rate(mean(rows, r => r.turns)),
      p95: Math.round(calls[Math.ceil(calls.length * 0.95) - 1]),
      vsBase: diff(baseline), vs2400: diff(standard),
      cases: Object.values(Object.groupBy(rows, r => JSON.stringify(r.f)))
        .map(g => [sum(g, win), sum(g, lost)]),
      budget: turns('budget'), discard: turns('discard'), bottleStop: turns('bottleStop'),
      greedyTurns: countTurns(e => e.Greedy),
      greedy: sum(events, e => e.Greedy), incomplete: sum(rows, r => r.IncompleteRoots),
      actions: Object.fromEntries(['mix', 'use', 'take', 'ultimate'].map(k => [k, sum(events, e => e.Kind === k)])),
      brewedUses: sum(events, e => e.Kind === 'use' && e.Brewed),
      fills: sum(events, e => e.Kind === 'ultimate' && e.Generated > 0),
      carryByAction: Object.fromEntries(['mix', 'use', 'take'].map(k =>
        [k, sum(events, e => e.Kind === k ? e.CarryLost : 0)])),
      filled: sum(events, e => e.Kind === 'ultimate' ? e.Generated : 0),
      unused: sum(rows, r => r.unused), lost: sum(rows, lost), plans: plans.length,
      ...Object.fromEntries(['Rejected', 'PreviewFailed', 'ReplayStopped', 'ConsumptionMismatch',
        'NotExpanded', 'SafeSkipped', 'CarryRejected', 'Outscored', 'CertainWin', 'SampleWins']
        .map(k => [k, sum(plans, p => p[k])])),
    }))
  }
}
