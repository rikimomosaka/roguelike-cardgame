#!/usr/bin/env node
// node tools/balance-report/branches.mjs <記録フォルダー> [--out 報告.md]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const sum = xs => xs.reduce((a, b) => a + b, 0)
const mean = xs => sum(xs) / xs.length
const pct = n => (100 * n).toFixed(1) + '%'
const points = n => (100 * n).toFixed(2)
const ratio = (n, d) => d ? `${n}/${d} (${pct(n / d)})` : '0/0'
const finished = r => !r.error && ['victory', 'defeat', 'capped'].includes(r.result)
const requireThat = (ok, message) => { if (!ok) throw new Error(message) }
const unique = xs => new Set(xs).size === xs.length

// 予定された全候補 × 全未来がそろうまで、成功した行だけを使った表は作らない。
export function match(manifest, runs, scenes, branches) {
  const p = manifest.branch
  const jobs = new Map(manifest.jobs.map(j => [j.jobId, j]))
  requireThat(manifest.branchSchema === 1 && p?.futures > 0 && p.scenes > 0 && p.candidates >= 2 &&
    p.kinds.length && unique(p.kinds) && p.policyId && manifest.dataSha256, '分岐計画の不備')
  requireThat(jobs.size && jobs.size === manifest.jobs.length && runs.length === jobs.size &&
    unique(runs.map(r => r.jobId)), '採取ランの不足または重複')
  for (const r of runs) {
    const j = jobs.get(r.jobId)
    requireThat(j && !j.error && finished(r) && r.policyId === p.policyId && j.policyId === p.policyId &&
      j.actualSeed === r.actualSeed, '採取ラン失敗 ' + r.jobId)
  }
  const index = new Map()
  for (const kind of p.kinds)
    requireThat(scenes.filter(s => s.point.kind === kind).length === p.scenes, '場面数不一致 ' + kind)
  for (const s of scenes) {
    const ids = s.options.map(m => m.id)
    const expected = s.ranking.slice(0, p.candidates)
    if (p.includeSkip && s.point.kind === 'card-reward') {
      if (!expected.includes('skip')) expected.push('skip')
      const takes = s.options.filter(o => o.kind === 'take-card').map(o => o.id)
      if (!takes.some(id => expected.includes(id))) expected.push(s.ranking.find(id => takes.includes(id)))
    }
    requireThat(jobs.has(s.jobId) && !index.has(s.sceneId) && p.kinds.includes(s.point.kind) &&
      [1, 2, 3].includes(s.point.act) && ids.length >= 2 && unique(ids) && unique(s.ranking) &&
      ids.length === s.ranking.length && s.ranking.every(id => ids.includes(id)) &&
      s.decision.moveId === s.ranking[0] && s.moves.length === expected.length &&
      expected.every((id, i) => s.moves[i] === id), '場面・候補不一致 ' + s.sceneId)
    index.set(s.sceneId, { ...s, rows: new Map(s.moves.map(id => [id, Array(p.futures)])) })
  }
  const seeds = new Map()
  for (const r of branches) {
    const s = index.get(r.sceneId), rows = s?.rows.get(r.moveId), f = r.future
    requireThat(rows && Number.isInteger(f) && f >= 0 && f < p.futures && !rows[f] &&
      Number.isSafeInteger(r.futureSeed) && finished(r), '分岐失敗・重複・計画外 ' + r.sceneId + '/' + r.moveId)
    requireThat([1, 2, 3].includes(r.reachedAct) && r.reachedAct >= s.point.act &&
      r.clearedActs === (r.result === 'victory' ? 3 : r.reachedAct - 1) &&
      (r.result !== 'victory' || r.reachedAct === 3) && r.acts.length === r.reachedAct - s.point.act + 1 &&
      r.acts.every((a, i) => a.act === s.point.act + i && a.cleared === (a.act <= r.clearedActs) &&
        Number.isFinite(a.deckWork)), '層末記録不一致 ' + r.sceneId)
    const pair = s.sceneId + '/' + f
    requireThat(!seeds.has(r.futureSeed) || seeds.get(r.futureSeed) === pair, '未来種の重複 ' + pair)
    seeds.set(r.futureSeed, pair)
    rows[f] = r
  }
  for (const s of index.values()) {
    for (let f = 0; f < p.futures; f++) {
      const seed = s.rows.get(s.moves[0])[f]?.futureSeed
      requireThat(seed !== undefined && s.moves.every(id => s.rows.get(id)[f]?.futureSeed === seed),
        '共通乱数の対が不足または不一致 ' + s.sceneId + '/' + f)
    }
  }
  return [...index.values()]
}

// 同じ出発の全場面を1群とする、切片だけの回帰のクラスタ頑健標準誤差。
// t(群数-1) の両側95%点。表にない自由度は小さい側を使う。
function critical(df) {
  const t = [Infinity, 12.707, 4.303, 3.183, 2.777, 2.571, 2.447, 2.365, 2.307, 2.263, 2.229,
    2.201, 2.179, 2.161, 2.145, 2.132, 2.120, 2.110, 2.101, 2.094, 2.087]
  return t[df] ?? (df >= 120 ? 1.981 : df >= 60 ? 2.001 : df >= 40 ? 2.022 : df >= 30 ? 2.043 : 2.087)
}

export function contrast(scenePairs) {
  const avg = mean(scenePairs.map(p => p.diff))
  const residuals = new Map()
  for (const p of scenePairs)
    residuals.set(p.jobId, (residuals.get(p.jobId) ?? 0) + (p.diff - avg))
  const g = residuals.size
  const ss = sum([...residuals.values()].map(r => r ** 2))
  const half = g > 1 && ss > 1e-20 ? critical(g - 1) * Math.sqrt(ss * g / (g - 1)) / scenePairs.length : 2
  return { avg, low: Math.max(-1, avg - half), high: Math.min(1, avg + half),
    wide: half > 0.05 || g < 20, groups: g, scenes: scenePairs.length, pairs: sum(scenePairs.map(p => p.n)) }
}

function pair(s, left, right, act = 3) {
  const a = s.rows.get(left), b = s.rows.get(right)
  return { jobId: s.jobId, n: a.length, diff: mean(a.map((r, i) =>
    Number(r.clearedActs >= act) - Number(b[i].clearedActs >= act))) }
}

function accuracy(s) {
  const wins = s.moves.map(id => s.rows.get(id).filter(r => r.result === 'victory').length)
  const best = Math.max(...wins)
  return wins[0] === best ? 1 / wins.filter(n => n === best).length : 0
}

function table(header, rows) {
  if (!rows.length) return ['該当する対なし。', '']
  return ['| ' + header.join(' | ') + ' |', '|' + '---|'.repeat(header.length),
    ...rows.map(row => '| ' + row.join(' | ') + ' |'), '']
}

const fields = ['採取ラン', '場面', '対', '平均差 (pt)', '95%区間 (pt)']
const stats = c => [c.groups, c.scenes, c.pairs, points(c.avg),
  `${points(c.low)}〜${points(c.high)}${c.wide ? ' 幅が広い' : ''}`]

export function render(manifest, scenes) {
  const p = manifest.branch
  const out = ['# セラの分岐実験', '',
    `方針 ${p.policyId}、種の基準 ${p.seedBase}、採取 ${manifest.jobs.length} ラン、${scenes.length} 場面、各候補 ${p.futures} 回。版 ${manifest.commit}、データ ${manifest.dataSha256}。`, '',
    '主指標は最終層までの累積突破率の差。共通乱数ごとの差を場面内で平均し、場面を等重みで集計。打ち切りは未突破に含む。',
    '95%区間は採取ラン単位のクラスタ頑健標準誤差と t 分布による近似。1ランのみ、または分散を推定できない場合は全幅。20ラン未満または半幅5ポイント超は「幅が広い」とし、強弱の判定には使わない。', '',
    '## 枝分かれの差と順位の的中率', '',
    '1位 − 2位。判定は全標本で平均が正かつ区間下限が正のときに合格。的中は実測同率首位を人数で等分し、偶然は実際に比べた候補数の逆数を平均。', '']
  const summary = [], layers = [], skip = [], cards = new Map()
  for (const kind of p.kinds) {
    const all = scenes.filter(s => s.point.kind === kind)
    for (const stratum of ['全体', 'random', 'close']) {
      const subset = stratum === '全体' ? all : all.filter(s => s.stratum === stratum)
      if (!subset.length || (stratum !== '全体' && subset.length === all.length)) continue
      const c = contrast(subset.map(s => pair(s, s.moves[0], s.moves[1])))
      summary.push([kind, stratum, ...stats(c), pct(mean(subset.map(accuracy))),
        pct(mean(subset.map(s => 1 / s.moves.length))),
        stratum !== '全体' ? '参考' : c.low > 0 ? '合格' : '物差しがまだ無い'])
    }
    for (const act of [1, 2, 3]) {
      const subset = all.filter(s => s.point.act <= act)
      if (!subset.length) continue
      const c = contrast(subset.map(s => pair(s, s.moves[0], s.moves[1], act)))
      for (const i of [0, 1]) {
        const rows = subset.flatMap(s => s.rows.get(s.moves[i]))
        const reached = rows.filter(r => r.reachedAct >= act)
        const wins = reached.filter(r => r.clearedActs >= act).length
        const work = reached.map(r => r.acts.find(a => a.act === act).deckWork)
        layers.push([kind, act, i + 1, ratio(wins, rows.length), ratio(wins, reached.length),
          work.length ? mean(work).toFixed(2) : '—', ...(i === 0 ? stats(c).slice(-2) : ['—', '—'])])
      }
    }
  }
  for (const s of scenes.filter(s => s.point.kind === 'card-reward')) {
    const moves = s.moves.map(id => s.options.find(o => o.id === id))
    const takes = moves.filter(m => m.kind === 'take-card')
    const skipped = s.decision.moveId === 'skip'
    if (s.rows.has('skip') && takes.length && (skipped || moves[0].kind === 'take-card'))
      skip.push({ ...pair(s, 'skip', takes[0].id), skipped })
    const seen = new Set()
    for (const m of takes) {
      const other = moves.find(o => o.kind === 'skip') ?? takes.find(o => o.cardId !== m.cardId)
      if (!other || seen.has(m.cardId)) continue
      seen.add(m.cardId)
      const key = m.cardId + ' / ' + (other.kind === 'skip' ? '見送り' : '別の札')
      if (!cards.has(key)) cards.set(key, [])
      cards.get(key).push(pair(s, m.id, other.id))
    }
  }
  out.push(...table(['種類', '抽出', ...fields, '的中', '偶然', '判定'], summary),
    '## 層別の突破とデッキの働き', '',
    'その層までに分岐した場面を対象に、累積は全継続、条件つきと層末の働きは到達した継続のみ。敗北・打ち切り時は終了時点の働き。差は累積の1位 − 2位。', '',
    ...table(['種類', '層', '順位', '累積', '条件つき', '働き', '差 (pt)', '95%区間 (pt)'], layers),
    '## 見送りの正しさ', '', '見送り − 試した取得手のうち予想最上位。負なら取得の方が良い。両方を試した場面のみ。',
    `対象は報酬 ${scenes.filter(s => s.point.kind === 'card-reward').length} 場面中 ${skip.length} 場面。収納が次点でも取得と比較するには \`--include-skip true\` を指定する。`, '',
    ...table(['元の選択', ...fields], [true, false].map(skipped => {
      const rows = skip.filter(r => r.skipped === skipped)
      return rows.length ? [skipped ? '見送り' : '取得', ...stats(contrast(rows))] : [skipped ? '見送り' : '取得', '0', '0', '0', '—', '未判定']
    })),
    '## カード別のQ値差', '', '報酬でその札を取得 − 見送り。見送り未実測なら、比較した別の札のうち予想最上位との差を別掲。同じ札は1場面1回。収納・引き直しは取得に数えない。', '',
    ...table(['カード / 比較先', ...fields], [...cards].sort(([a], [b]) => a.localeCompare(b))
      .map(([name, pairs]) => [name, ...stats(contrast(pairs))])))
  return out.join('\n')
}

export function report(folder) {
  const read = name => fs.readFileSync(path.join(folder, name), 'utf8')
  const rows = name => read(name + '.jsonl').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
  const manifest = JSON.parse(read('manifest.json'))
  return render(manifest, match(manifest, rows('runs'), rows('scenes'), rows('branches')))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, flag, file] = process.argv.slice(2)
  if (!folder || (flag && (flag !== '--out' || !file))) {
    console.error('使い方: node tools/balance-report/branches.mjs <記録フォルダー> [--out 報告.md]')
    process.exit(2)
  }
  let text
  try { text = report(folder) }
  catch (e) {
    text = '# 分岐実験は未完。採用しない。\n\n' + e.message + '\n'
    process.exitCode = 1
  }
  if (file) fs.writeFileSync(file, text)
  else process.stdout.write(text)
}
