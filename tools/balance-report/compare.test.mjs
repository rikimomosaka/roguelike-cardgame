// node --test tools/balance-report/compare.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { compare, compareIndependent, exactPValue, independentDifference, pairedDifference, readRuns, render, renderIndependent } from './compare.mjs'

/** acts = 出発ごとの突破した層の数。 */
const side = (acts, characterId = 'default') => ({
  manifest: {},
  runs: new Map(acts.map((clearedActs, i) => [`${characterId}|${i}`,
    { characterId, seed: i, clearedActs, result: clearedActs === 3 ? 'victory' : 'defeat' }])),
})

test('正確な検定は、食い違いの片寄りだけを見る', () => {
  assert.equal(exactPValue(0, 0), 1)
  assert.equal(exactPValue(5, 5), 1)
  assert.ok(Math.abs(exactPValue(0, 5) - 2 / 32) < 1e-9)
  assert.ok(Math.abs(exactPValue(1, 9) - 2 * 11 / 1024) < 1e-9)
})

test('差の区間は、食い違いが無くても幅を持ち、食い違いが多いほど広い', () => {
  const none = pairedDifference(0, 0, 100), many = pairedDifference(20, 20, 100)
  assert.equal(none.difference, 0)
  assert.ok(none.low < 0 && none.high > 0)
  assert.ok(many.high - many.low > none.high - none.low)
})

test('同じ種どうしを組にして、層ごとに数える', () => {
  const [group, all] = compare(side([0, 1, 2, 3]), side([1, 1, 3, 2]))
  assert.equal(group.name, 'default')
  assert.equal(all.name, '全体')
  assert.deepEqual(group.acts.map(a => [a.base, a.changed, a.lost, a.won]),
    [[3, 4, 0, 1], [2, 2, 0, 0], [1, 1, 1, 1]])
  assert.match(render(side([0]), side([1])), /\| default \| 1 \| 1 \| 0\.0% \| 100\.0% \| \+100\.0/)
})

test('組にしない差は、ラン数が違っても出せ、率が同じなら 0 をまたぐ', () => {
  const same = independentDifference(40, 100, 80, 200), far = independentDifference(20, 100, 120, 200)
  assert.ok(same.difference === 0 && same.z === 0 && same.low < 0 && same.high > 0)
  // Newcombe の区間: 20% と 60% の差 40pt は、およそ +28.7〜+49.3。
  assert.ok(Math.abs(far.difference - 0.4) < 1e-9 && far.low > 0.28 && far.low < 0.30 && far.high > 0.48 && far.high < 0.50)
  assert.ok(far.z > 6)
  assert.equal(independentDifference(0, 100, 0, 200).z, 0)
})

test('組にしない比較は、同じ種の出発・片方だけのキャラ・ラン数の不ぞろいを断る', () => {
  const later = (acts, id, from = 1000) => {
    const made = side(acts, id)
    for (const run of made.runs.values()) run.seed += from
    return made
  }
  const join = (...sides) => ({ manifest: {}, runs: new Map(sides.flatMap(s => [...s.runs])) })
  const [one, all] = compareIndependent(side([0, 1]), later([1, 2, 3, 3]))
  assert.deepEqual([one.name, all.name, one.runs], ['default', '全体', [2, 4]])
  assert.deepEqual(one.acts.map(a => [a.base, a.changed]), [[1, 4], [0, 3], [0, 2]])
  assert.match(renderIndependent(side([0, 1]), later([1, 2, 3, 3])), /\| default \| 1 \| 2→4 \| 50\.0% \| 100\.0% \| \+50\.0/)

  assert.throws(() => compareIndependent(side([1, 1]), side([1])), /同じ種の出発が 1 件/)
  assert.throws(() => compareIndependent(side([1]), later([1], 'striker_cain')), /片方にしかいません/)
  assert.throws(() => compareIndependent(join(side([1]), side([1, 1], 'striker_cain')),
    join(later([1]), later([1], 'striker_cain'))), /ラン数がそろっていません/)
})

test('出発がそろわない・失敗したランがある時は止まる', () => {
  assert.throws(() => compare(side([1, 1]), side([1])), /片方にしか無い/)
  const other = side([1])
  other.runs.get('default|0').seed = 9
  assert.throws(() => compare(side([1]), other), /実際の種が違います/)

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-compare-'))
  try {
    const job = { jobId: 'a', characterId: 'default', requestedSeed: 1, actualSeed: 1 }
    fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ jobs: [job] }))
    fs.writeFileSync(path.join(folder, 'runs.jsonl'), JSON.stringify({ jobId: 'a', result: 'error', clearedActs: 0 }))
    assert.throws(() => readRuns(folder), /a は error/)
    fs.writeFileSync(path.join(folder, 'runs.jsonl'), JSON.stringify({ jobId: 'a', result: 'defeat', clearedActs: 1 }))
    assert.equal(readRuns(folder).runs.get('default|1').clearedActs, 1)

    // 12 人の基準から、1 人だけを取り出す。ほかのキャラの失敗は見ない。いないキャラは止める。
    const other = { ...job, jobId: 'b', characterId: 'striker_cain', policyId: 'roster-standard/3' }
    fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ jobs: [job, other] }))
    assert.throws(() => readRuns(folder), /b は 記録なし/)
    const only = readRuns(folder, ['default'])
    assert.deepEqual([...only.runs.keys()], ['default|1'])
    assert.match(render(only, only), /方針 .*roster-standard\/3.*次ターン比較 なし/)
    assert.throws(() => readRuns(folder, ['tactician_yuno']), /tactician_yuno の記録がありません/)
  } finally { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) }
})
