// node --test tools/balance-report/report.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCardValues, dataFingerprint } from './card-values.mjs'
import { writeSample } from './make-sample.mjs'
import { readRecords, render, wilson } from './report.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

async function inFolder(action) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-report-'))
  try { return await action(folder) } finally { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) }
}

const run = (jobId, result, reachedAct, clearedActs, more = {}) => ({ jobId, result, reachedAct, clearedActs, ...more })

function write(folder, { runs, battles = [], decisions = [], jobs = runs.map(r => r.jobId) }) {
  const jsonl = rows => rows.map(r => JSON.stringify(r)).join('\n')
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({
    schema: 1, jobs: jobs.map(jobId => ({ jobId, characterId: 'default', policyId: 'p/1' })),
  }))
  fs.writeFileSync(path.join(folder, 'runs.jsonl'), jsonl(runs))
  fs.writeFileSync(path.join(folder, 'battles.jsonl'), jsonl(battles))
  fs.writeFileSync(path.join(folder, 'decisions.jsonl'), jsonl(decisions))
}

test('Wilson の区間は 0%・100% でも幅を持ち、400 ランで片側が約 5 ポイント', () => {
  assert.equal(wilson(0, 0), null)
  assert.ok(wilson(0, 10).high > 0.2)
  assert.ok(wilson(10, 10).low < 0.8)
  assert.ok(Math.abs(wilson(200, 400).half - 0.0488) < 0.001)
})

test('突破率は、全出発と到達者の 2 つの分母で出す。打ち切りは分母に残す', () => inFolder(async folder => {
  write(folder, { runs: [
    run('a', 'victory', 3, 3), run('b', 'defeat', 2, 1), run('c', 'defeat', 1, 0), run('d', 'capped', 1, 0),
  ] })
  const text = render(await readRecords(folder))
  assert.match(text, /\| 1 \| 2\/4 = 50\.0%.*\| 2\/4 = 50\.0%/)
  assert.match(text, /\| 2 \| 1\/4 = 25\.0%.*\| 1\/2 = 50\.0%/)
  assert.match(text, /幅が広い/)
  assert.ok(!text.includes('この束は未完'))
}))

test('失敗したランは別に出し、その中の選択は数えない', () => inFolder(async folder => {
  const options = [{ id: 'x', kind: 'take-card', cardId: 'card_x' }, { id: 'skip', kind: 'skip' }]
  write(folder, {
    jobs: ['a', 'b', 'c'],
    runs: [run('a', 'defeat', 1, 0), run('b', 'error', 1, 0, { error: 'boom\n  at x' })],
    decisions: [{ jobId: 'b', choice: { point: { kind: 'card-reward', act: 1, nodeId: '1' }, options, moveId: 'x' } }],
  })
  const text = render(await readRecords(folder))
  assert.match(text, /出発 3・集計 1・失敗 1・記録なし 1/)
  assert.match(text, /この束は未完/)
  assert.match(text, /- b: error boom/)
  assert.ok(!text.includes('card_x'))
}))

test('提示・取得・見送り・購入・強化・削除を分けて数える', () => inFolder(async folder => {
  const point = (kind, nodeId) => ({ kind, act: 1, nodeId })
  const reward = [{ id: 'x', kind: 'take-card', cardId: 'X' }, { id: 'y', kind: 'take-card', cardId: 'Y' }, { id: 'skip', kind: 'skip' }]
  const shop = [{ id: 's', kind: 'buy-card', cardId: 'X', price: 1 }, { id: 'r', kind: 'remove-card', cardId: 'Y', price: 1 }, { id: 'leave', kind: 'leave' }]
  const forecasts = [['x', 0.6], ['y', 0.4], ['skip', 0.5]].map(([moveId, p]) => ({ moveId, clearThisAct: p, clearNextAct: 1 }))
  const pick = (where, options, moveId, more) => ({ jobId: 'a', choice: { point: where, options, moveId, ...more } })
  write(folder, { runs: [run('a', 'defeat', 1, 0)], decisions: [
    pick(point('card-reward', '1'), reward, 'x', { forecasts }),
    pick(point('card-reward', '2'), reward, 'skip', { forecasts }),
    pick(point('merchant', '3'), shop, 'r'),
    pick(point('merchant', '3'), shop, 's'),
    pick(point('rest', '4'), [{ id: '0', kind: 'upgrade', cardId: 'X' }], '0'),
    pick(point('event-cards', '5'), [{ id: '0', kind: 'event-upgrade', cardId: 'X' }], '0'),
    pick(point('event-cards', '6'), [{ id: '1', kind: 'event-remove', cardId: 'Y' }], '1'),
  ] })
  const { groups } = await readRecords(folder)
  const x = groups[0].cards.get('X'), y = groups[0].cards.get('Y')
  assert.deepEqual([x.offered, x.taken, x.other, x.skipped, x.shopOffered, x.bought, x.upgraded, x.removed], [2, 1, 0, 1, 1, 1, 2, 0])
  assert.deepEqual([y.offered, y.taken, y.other, y.skipped, y.removed], [2, 0, 1, 1, 2])
  assert.ok(x.gaps.every(g => Math.abs(g - 0.1) < 1e-9))
}))

test('層の移動での全回復は回復に数えず、第 1 層の終わりを第 2 層の結果と並べる', () => inFolder(async folder => {
  const state = (act, hp, cards) => ({ act, hp, maxHp: 70, gold: 1500, deck: Array(cards).fill({}), relics: ['r'] })
  const step = (act, reason, hp) => ({ act, delta: { reason, hp } })
  const make = (jobId, cleared, cards) => run(jobId, 'defeat', cleared + 1, cleared, {
    checkpoints: [{ kind: 'act-entry', state: state(1, 70, 10) }, { kind: 'act-exit', state: state(1, 30, cards) }],
    steps: [step(1, 'battle', { damage: 40, healing: 0 }), step(1, 'rest/heal', { damage: 0, healing: 21 }),
      step(2, 'act-transition', { damage: 0, healing: 40 })],
  })
  write(folder, { runs: [make('a', 2, 15), make('b', 1, 25)] })
  const text = render(await readRecords(folder))
  assert.match(text, /\| 1 \| 2 \| 70\.0 \| 40\.0 \| 0\.0 \| 0\.0 \| 21\.0 \| 記録なし/)
  assert.match(text, /\| 2 \| 2 \| 記録なし \| 0\.0 \| 0\.0 \| 0\.0 \| 0\.0 /)
  assert.match(text, /\| デッキの枚数 \| 15\.0 \| 25\.0 \| 20\.0 \| 1\/1 = 100\.0%.*\| 0\/1 = 0\.0%/)
}))

test('突破率の一覧と、負けた・止まった戦闘を相手ごとに出す', () => inFolder(async folder => {
  const battle = (jobId, result, turns, more) => ({ jobId, battle: {
    act: 3, tier: 'Boss', encounterId: 'enc_x', hpBefore: 50, hpAfter: 0, result, turns, ...more } })
  write(folder, { runs: [run('a', 'defeat', 3, 2), run('b', 'defeat', 3, 2), run('c', 'capped', 3, 2), run('d', 'victory', 3, 3)], battles: [
    battle('a', 'defeat', 10, { hp: { damage: 60 } }), battle('b', 'defeat', 7, { hp: { damage: 40 } }),
    battle('c', 'capped', 40, { hp: { damage: 0 }, enemyTurns: 40, enemyHeldTurns: 30 }), battle('d', 'victory', 6),
  ] })
  const text = render(await readRecords(folder))
  assert.match(text, /\| default × p\/1 \| 4 \| 100\.0% \| 100\.0% \| 25\.0% \| 1 \|/)
  assert.match(text, /\| 3 層 enc_x（敗北） \| 2 \| 8\.5 \| 1 \| 50\.0 \| 記録なし \|/)
  assert.match(text, /\| 3 層 enc_x（打ち切り） \| 1 \| 40\.0 \| 1 \| 0\.0 \| 75\.0% \|/)
}))

test('項目が足りない・候補に無い手の記録は、行を示して止まる', () => inFolder(async folder => {
  write(folder, { runs: [{ jobId: 'a', result: 'defeat' }] })
  await assert.rejects(readRecords(folder), /runs\.jsonl:1: 「reachedAct」/)
  write(folder, { runs: [run('a', 'defeat', 1, 0)], decisions: [{ jobId: 'a', choice: { point: {}, options: [], moveId: 'z' } }] })
  await assert.rejects(readRecords(folder), /decisions\.jsonl:1: 選んだ手 z/)
}))

test('作り物の記録から、全部の表ができる', () => inFolder(async folder => {
  writeSample(folder, 40)
  const text = render(await readRecords(folder))
  for (const title of ['突破率', 'HP の推移', '戦闘ごとの HP の減り', '第 1 層の終わりの状態', 'カードの選択'])
    assert.ok(text.includes(`### ${title}`), title)
  assert.ok(!text.includes('NaN') && !text.includes('undefined'))
  assert.match(text, /\| sample_a \|/)
}))

test('査定 JSON の指紋は、データの中身で変わり、改行の違いでは変わらない', () => inFolder(async folder => {
  for (const name of ['Cards', 'Potions', 'Relics']) fs.mkdirSync(path.join(folder, name))
  const file = path.join(folder, 'Cards/a.json')
  fs.writeFileSync(file, '{\n}\n')
  const first = dataFingerprint(folder)
  fs.writeFileSync(file, '{\r\n}\r\n')
  assert.equal(dataFingerprint(folder), first)
  fs.writeFileSync(file, '{ }\n')
  assert.notEqual(dataFingerprint(folder), first)
}))

test('今のデータから査定 JSON を作れる（内訳の合計は、公式の査定と合わなければ例外になる）', () => {
  const values = buildCardValues(ROOT)
  assert.equal(values.schema, 1)
  assert.ok(Object.keys(values.cards).length > 100)
  assert.ok(values.cards.universal_basic_attack.normal.attackUnits > 0)
  assert.ok(values.cards.universal_basic_defense.normal.blockUnits > 0)
})

test('査定 JSON は 12 人分を出し、1 人にも絞れる。素点は変わらない', () => {
  const all = buildCardValues(ROOT)
  assert.equal(Object.keys(all.characters).length, 12)
  assert.ok(!('tutorial_tsukasa' in all.characters))
  const one = buildCardValues(ROOT, 'guardian_baldo')
  assert.deepEqual(one.characters, { guardian_baldo: all.characters.guardian_baldo })
  assert.deepEqual(one.cards, all.cards)
  assert.throws(() => buildCardValues(ROOT, 'nobody'), /nobody/)
  // 味方全体へのバフだけに、人数の上乗せがある。
  assert.ok(all.cards.striker_epic_dance_finale.normal.partyExtra > 0)
  assert.equal(all.cards.universal_basic_defense.normal.partyExtra, 0)
  assert.ok(all.statusPoints['buff:steadfast'] > 0)
})
