import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summary } from './history-summary.mjs'

test('旧履歴を分母に混ぜず、見送りと敗北を集計する', () => {
  const table = summary([
    { schemaVersion: 2, characterId: 'default', outcome: 'Returned' },
    { schemaVersion: 4, characterId: 'default', outcome: 'GameOver',
      rewardLog: [{ candidates: ['a', 'b'], selected: 'a' }, { candidates: ['a'], selected: null }],
      battleLog: [
        { encounterId: 'gate', hpBefore: 30, hpAfter: 40, turns: 1, defeated: false },
        { encounterId: 'gate', hpBefore: 12, hpAfter: 0, turns: 3, defeated: true }
      ] }
  ])
  assert.ok(table.includes('|a|2|1|50.0%|'))
  assert.ok(table.includes('|b|1|0|0.0%|'))
  assert.ok(table.includes('|gate|2|6.0|1|2.0|'))
  assert.ok(table.includes('|default|2|0|1|1|0|'))
})
