import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cell, summary } from './feedback-summary.mjs'

const records = [
  { runId: 'r1', accountId: 'Aki', characterId: 'striker_sera', actReached: 2, defeatedEncounterId: 'enc_w_jaw_worm' },
  { runId: 'r1', accountId: 'Other', characterId: 'striker_cain', actReached: 2 },
]
const encounters = new Map([['enc_w_jaw_worm', 'ジョウワーム']])

test('感想は新しい順で、旅の番号で記録とつなぐ（同じ旅は本人の記録）。記録が無ければ旅の途中', () => {
  const md = summary({
    accepted: [
      { at: '2026-12-29T01:00:00Z', accountId: 'aki', text: '古い', build: '12-29 a', screen: 'result', runId: 'r1' },
      { at: '2026-12-30T01:00:00Z', accountId: 'aki', text: '新しい', build: '12-30 b', screen: 'map', runId: 'r9' },
      { at: '2026-12-30T00:00:00Z', accountId: 'aki', text: 'メニュー', build: '12-30 b', screen: 'menu', runId: null },
    ],
    rejected: [], records, encounters,
  })
  const rows = md.split('\n').filter(l => l.startsWith('|2026'))
  assert.deepEqual(rows.map(r => r.split('|').at(-2)), ['新しい', 'メニュー', '古い'])
  assert.ok(rows[0].includes('|旅の途中|'))
  assert.ok(rows[2].includes('|striker&#95;sera|2|ジョウワーム|'))
  assert.ok(md.includes('受け取った感想: 3 件'))
})

test('落ちた知らせは版と頭ごとにまとめ、断った試行は種類と訳ごとに数える', () => {
  const crash = (at, text, build = '12-30 b') => ({ at, accountId: 'a', text, build, screen: 'battle', kind: 'crash' })
  const md = summary({
    accepted: [crash('1', 'TypeError: x'), crash('2', 'TypeError: x'), crash('3', 'TypeError: x', '12-29 a'), crash('4', 'Error: y')],
    rejected: [{ reason: 'url', kind: 'crash' }, { reason: 'url', kind: 'crash' }, { reason: 'account_rate' }],
    records: [],
  })
  assert.ok(md.includes('|2|12-30 b|TypeError: x|battle|2|'))
  assert.ok(md.includes('|1|12-29 a|TypeError: x|'))
  assert.ok(md.includes('crash:url 2'))
  assert.ok(md.includes('note:account&#95;rate 1'))
  assert.ok(md.includes('受け取った落ちた知らせ: 4 件'))
})

test('本文の表の区切り・HTML・改行・リンクの記法は、文字として無害にする', () => {
  const hostile = 'a|b\n|---|\n<script>x</script> [l](u) `c`'
  const value = cell(hostile)
  assert.ok(!/[|<>\n`[\]]/.test(value))
  const md = summary({ accepted: [{ at: '1', accountId: 'a', text: hostile, screen: 'map' }], rejected: [], records: [] })
  const row = md.split('\n').find(l => l.startsWith('|1|'))
  assert.equal(row.split('|').length, 9)
})
