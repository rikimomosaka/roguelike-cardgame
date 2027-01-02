// node --test tools/balance-report/roster-calibration.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCardValues, withCalibration } from './card-values.mjs'
import { MIN, VERSION, calibrate, calibrateAct, fitLoss } from './roster-calibration.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const near = (actual, expected, width) =>
  assert.ok(Math.abs(actual - expected) <= width, `${actual} が ${expected} ± ${width} の外です`)

/** 平均 loss のロジスティック分布から、偏りなく並べた戦闘。everyNth 戦に 1 戦は、HP と関係なく負ける。 */
function battles(count, loss, everyNth = 0) {
  const spread = Math.max(0.035, 0.4 * loss), items = 0.1
  return Array.from({ length: count }, (_, i) => {
    const hp = [0.5, 0.7, 0.9][i % 3], q = (i + 0.5) / count
    const taken = loss + spread * Math.log(q / (1 - q)) - items
    const defeat = (everyNth && i % everyNth === 0) || taken >= hp
    return { hp, items, scale: 1, result: defeat ? 'defeat' : 'victory', lost: defeat ? hp : Math.max(0, taken) }
  })
}

test('失う HP の目安は、HP と関係なく負ける戦闘が混ざっていても、元の値に戻る', () => {
  near(fitLoss(battles(1200, 0.3)), 0.3, 0.01)
  near(fitLoss(battles(1200, 0.3, 4)), 0.3, 0.02)
})

test('通常戦は平均をそのまま使い、強さの倍率は割り戻す', () => {
  const fight = (scale, lost) => ({ hp: 1, items: 0, scale, lost, result: 'victory' })
  const fights = Array.from({ length: 40 }, (_, i) => i % 2 ? fight(1, 0.1) : fight(2, 0.2))
  near(fitLoss(fights, true), 0.1, 1e-6)
  assert.equal(fitLoss(fights.slice(0, MIN - 1), true), null)
})

test('40 ターンで止まった戦闘は、失う HP には入れず、負けの割合には入れる。足りない所は空にする', () => {
  const routes = [0, 15].flatMap(row => Array.from({ length: 30 }, () => ({ row, work: row ? 55 : 40 })))
  const fight = (kind, result) => ({ kind, result, row: 0, work: 40, maxHp: 80, hp: 1, items: 0, lost: 0 })
  const many = (count, kind, result) => Array.from({ length: count }, () => fight(kind, result))
  const fights = [...many(20, 'elite', 'victory'), ...many(20, 'elite', 'capped'), ...many(MIN - 1, 'boss', 'victory')]
  const { act, counts } = calibrateAct(routes, fights, 80)
  assert.deepEqual([act.workStart, act.workEnd], [40, 56])
  near(act.eliteLoss, 0, 1e-3)
  near(act.eliteRisk, 0.5, 1e-3)
  assert.deepEqual([act.bossLoss, act.bossRisk, act.earlyLoss, act.fightRisk], [null, null, null, null])
  assert.equal(counts.capped, 20)
  // 層の終わりまで来たデッキが足りなければ、層ごと仮の値のまま。
  assert.ok(Object.values(calibrateAct(routes.slice(0, 30), fights, 80).act).every(value => value === null))
})

async function withRecord(more, action, manifest = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'roster-calibration-'))
  const ids = Array.from({ length: 25 }, (_, i) => `job-${i}`)
  const route = (jobId, row, to, work) => ({ jobId, choice: {
    point: { kind: 'route', act: 1, nodeId: String(to - 1) }, options: [{ id: String(to), kind: 'route' }], moveId: String(to),
    forecasts: [{ moveId: String(to), deckWork: work }], before: { maxHp: 80, backpack: { items: [] } }, row,
  } })
  const battle = (jobId, nodeId, tier, hpAfter) =>
    ({ jobId, battle: { act: 1, nodeId, tier, result: 'victory', hpBefore: 80, hpAfter } })
  const files = {
    'manifest.json': [{ schema: 1, commit: 'abc', cpu: { enemyUsesHeroWeights: false }, ...manifest, jobs: ids.map((jobId, i) => ({
      jobId, characterId: 'striker_shion', policyId: 'roster-standard/1', requestedSeed: 7919 + 104729 * i, ...more,
    })) }],
    'runs.jsonl': ids.map((jobId, i) => ({ jobId, result: i ? 'defeat' : 'error' })),
    'decisions.jsonl': ids.flatMap(id => [route(id, 0, 1, 40), route(id, 15, 40, 55)]),
    'battles.jsonl': ids.flatMap(id => [battle(id, 1, 'Early', 72), battle(id, 40, 'Boss', 40)]),
  }
  try {
    for (const [name, rows] of Object.entries(files))
      fs.writeFileSync(path.join(folder, name), rows.map(r => JSON.stringify(r)).join('\n'))
    return await action(folder)
  } finally { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) }
}

test('記録から較正を作り、査定 JSON のキャラの項目に入る', () => withRecord({}, async folder => {
  const values = buildCardValues(ROOT)
  const characters = await calibrate(folder, values, ROOT)
  const shion = characters.striker_shion
  assert.deepEqual([shion.seed, shion.policyId, shion.runs, shion.unmatched], [7919, 'shion-standard/1', 24, 0])
  assert.equal(shion.characterFingerprint, values.characters.striker_shion.fingerprint)
  assert.equal(shion.basis, values.calibrationBasis)
  near(shion.acts[0].earlyLoss, 0.1, 1e-3)
  assert.ok(shion.acts[0].bossLoss > 0.4 && shion.acts[0].bossLoss < 0.6)
  assert.equal(shion.acts[1].workStart, null)

  const entries = withCalibration(values.characters, { characters })
  assert.equal(entries.striker_shion.calibration, shion)
  assert.deepEqual(entries.default, values.characters.default)
  assert.equal(shion.version, VERSION)
  assert.deepEqual(shion.source, { commit: 'abc', cpu: { enemyUsesHeroWeights: false } })
}))

test('セラも実測を持つ。記録を歩いた方針は sera-standard/2', () => withRecord({ characterId: 'default' }, async folder => {
  const { default: sera } = await calibrate(folder, buildCardValues(ROOT), ROOT)
  assert.deepEqual([sera.version, sera.policyId, sera.runs], [VERSION, 'sera-standard/2', 24])
  assert.ok(sera.acts[0].bossLoss > 0)
}))

test('再設計した戦術の記録には採取時の方針の版を付ける', () => withRecord({ characterId: 'tactician_arle' }, async folder => {
  const { tactician_arle: arle } = await calibrate(folder, buildCardValues(ROOT), ROOT)
  assert.equal(arle.policyId, 'arle-standard/1.1')
}))

test('差し替えつきの記録は受け付けない', () => withRecord({}, folder =>
  assert.rejects(calibrate(folder, buildCardValues(ROOT), ROOT), /--overrides/), { overridesSha256: 'AB' }))

test('評価用・分岐用の種、別の方針、古いデータの記録は受け付けない', async () => {
  const values = buildCardValues(ROOT)
  for (const requestedSeed of [20270102, 20270102 + 104729, 777001])
    await withRecord({ requestedSeed }, folder => assert.rejects(calibrate(folder, values, ROOT), /較正に使えない種/))
  await withRecord({ policyId: 'roster-standard/2' }, folder => assert.rejects(calibrate(folder, values, ROOT), /方針/))
  await withRecord({}, async folder => {
    await assert.rejects(calibrate(folder, { ...values, calibrationBasis: 'old' }, ROOT), /データが違います/)
    const changed = { ...values, characters: { ...values.characters, striker_shion: { fingerprint: 'old' } } }
    await assert.rejects(calibrate(folder, changed, ROOT), /定義が違います/)
  })
})
