// node --test tools/balance-report/make-overrides.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildOverrides, change, readArguments, writeOverrides } from './make-overrides.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const embedded = (folder, id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/Core/Data', folder, `${id}.json`), 'utf8'))
const build = (...steps) => buildOverrides(ROOT, steps).files

test('項目の書き換え: 倍率は四捨五入、= は JSON か文字、無い項目と数でない項目は止める', () => {
  const data = { hp: 62, trait: { trigger: 'OnTurnStart', clauses: [1] }, skills: [{ cost: 3 }] }
  assert.deepEqual(change(data, 'hp*1.15'), { before: 62, after: 71 })
  assert.deepEqual(change(data, 'skills.0.cost-1'), { before: 3, after: 2 })
  change(data, 'trait.trigger=OnBattleStart')
  change(data, 'trait.clauses=[]')
  assert.deepEqual(data, { hp: 71, trait: { trigger: 'OnBattleStart', clauses: [] }, skills: [{ cost: 2 }] })
  assert.throws(() => change(data, 'maxHp*2'), /項目がありません/)
  assert.throws(() => change(data, 'trait.trigger+1'), /数ではありません/)
  assert.throws(() => change(data, 'hp'), /書き方/)
})

test('キャラは定義全体を書き、変えた所だけが違う。同じキャラの変更は重なる', () => {
  const now = embedded('Characters', 'tactician_yuno')
  const files = build(['--set', 'characters/tactician_yuno', 'maxHp+9'], ['--set', 'characters/tactician_yuno', 'attack+1'])
  assert.deepEqual([...files.keys()], ['characters/tactician_yuno'])
  assert.deepEqual(files.get('characters/tactician_yuno'), { ...now, maxHp: now.maxHp + 9, attack: now.attack + 1 })
})

test('敵は層と種類でまとめて変えられる', () => {
  const files = build(['--set', 'enemies/act:3:Boss', 'hp*0.85'])
  const boss = embedded('Enemies', 'act3_boss')
  assert.deepEqual(files.get('enemies/act3_boss'), { ...boss, hp: Math.round(boss.hp * 0.85) })
  assert.ok([...files.values()].every(e => e.act === 3 && e.tier === 'Boss'))
  const act = build(['--set', 'enemies/act:3', 'hp*0.85'])
  assert.ok(act.size > files.size && [...act.values()].every(e => e.act === 3))
  assert.throws(() => build(['--set', 'enemies/act:9', 'hp*2']), /当てはまる敵/)
})

test('初期デッキは、同じ札を全部替える', () => {
  const from = 'guardian_basic_shoulder_ram', to = 'universal_basic_attack'
  const now = embedded('Characters', 'guardian_baldo').deck
  const { deck } = build(['--deck', 'guardian_baldo', from, to]).get('characters/guardian_baldo')
  assert.deepEqual(deck, now.map(id => id === from ? to : id))
  assert.throws(() => build(['--deck', 'guardian_baldo', 'no_such_card', to]), /替える札がありません/)
  assert.throws(() => build(['--deck', 'guardian_baldo', from, 'no_such_card']), /組込データにありません/)
})

test('カードは、選んだ版だけを書く。コストの変更は止める', () => {
  const id = 'guardian_basic_shoulder_ram', card = embedded('Cards', id)
  const version = name => card.versions.find(v => v.version === name)
  assert.deepEqual(build(['--card', id, 'v1']).get(`cards/${id}`), { id, activeVersion: 'v1', versions: [version('v1')] })
  const edited = build(['--set', `cards/${id}`, 'effects.0.amount+2']).get(`cards/${id}`)
  assert.equal(edited.activeVersion, card.activeVersion)
  assert.equal(edited.versions[0].spec.effects[0].amount, version(card.activeVersion).spec.effects[0].amount + 2)
  assert.throws(() => build(['--card', id, card.activeVersion]), /もう版/)
  assert.throws(() => build(['--card', id, 'v99']), /版 v99 がありません/)
  assert.throws(() => build(['--set', `cards/${id}`, 'cost+1']), /コストの変更/)
})

test('git の版へ戻した上に、変更を重ねられる。順番が逆なら止める', () => {
  const target = 'characters/guardian_sylvie'
  const files = build(['--git', 'HEAD', target], ['--set', target, 'maxHp=123'])
  assert.deepEqual([files.get(target).id, files.get(target).maxHp], ['guardian_sylvie', 123])
  assert.throws(() => build(['--set', target, 'maxHp=123'], ['--git', 'HEAD', target]), /先に書いて/)
})

test('効いていない変更・知らない対象・書き方の誤りは止める', () => {
  const now = embedded('Characters', 'tactician_yuno').maxHp
  assert.throws(() => build(['--set', 'characters/tactician_yuno', `maxHp=${now}`]), /何も変わりません/)
  assert.throws(() => build(['--set', 'characters/nobody', 'maxHp+1']), /組込データにありません/)
  assert.throws(() => build(['--set', 'relics/x', 'a+1']), /対象の書き方/)
  assert.throws(() => readArguments(['--out', 'x']), /使い方/)
  assert.throws(() => readArguments(['--out', 'x', '--set', 'characters/a']), /足りない/)
  assert.deepEqual(readArguments(['--card', 'a', 'v1', '--out', 'x']), { out: 'x', steps: [['--card', 'a', 'v1']] })
})

test('書き出しの形は --overrides と同じ。もうあるフォルダーには足さない', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'make-overrides-'))
  try {
    const out = path.join(folder, 'a'), files = build(['--set', 'characters/tactician_yuno', 'maxHp+9'])
    writeOverrides(out, files)
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'characters/tactician_yuno.json'), 'utf8')), files.get('characters/tactician_yuno'))
    assert.throws(() => writeOverrides(out, files), /もうあります/)
  } finally { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) }
})
