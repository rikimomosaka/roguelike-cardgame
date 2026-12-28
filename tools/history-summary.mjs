// node tools/history-summary.mjs <history>。ローカルで完結し、アカウント名やランIDは出力しない。
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

function* histories(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* histories(path)
    else if (entry.isFile() && entry.name.endsWith('.json')) {
      let record
      try { record = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) }
      catch { console.error('読めない履歴を1件除外しました。'); continue }
      if (record?.characterId && [1, 2, 3, 4].includes(record.schemaVersion ?? 1)) yield record
    }
  }
}

export function summary(records) {
  const cards = new Map(), fights = new Map(), heroes = new Map()
  function counters(table, key, length) {
    if (!table.has(key)) table.set(key, Array(length).fill(0))
    return table.get(key)
  }
  for (const record of records) {
    const hero = counters(heroes, record.characterId, 5)
    hero[0]++
    const outcome = ['Cleared', 'Returned', 'GameOver', 'Abandoned'].indexOf(record.outcome)
    if (outcome >= 0) hero[outcome + 1]++
    for (const reward of record.rewardLog ?? []) {
      for (const card of new Set(reward.candidates)) {
        const values = counters(cards, card, 2)
        values[0]++
        if (card === reward.selected) values[1]++
      }
    }
    for (const battle of record.battleLog ?? []) {
      const values = counters(fights, battle.encounterId, 4)
      values[0]++
      values[1] += Math.max(0, battle.hpBefore - battle.hpAfter)
      values[2] += Number(battle.defeated)
      values[3] += battle.turns
    }
  }
  function table(header, data, format) {
    return [header, header.replace(/[^|]+/g, '---'),
      ...[...data.keys()].sort().map(id => '|' + id + '|' + format(data.get(id)).join('|') + '|')].join('\n')
  }
  return [
    table('|カード|提示|選択|選択率|', cards, ([n, taken]) => [n, taken, (100 * taken / n).toFixed(1) + '%']),
    table('|遭遇|延べ人数|平均損失HP|敗北数|平均ターン|', fights,
      ([n, loss, defeats, turns]) => [n, (loss / n).toFixed(1), defeats, (turns / n).toFixed(1)]),
    table('|キャラ|ラン|クリア|途中帰還|敗北|放棄|', heroes, counts => counts)
  ].join('\n\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('node tools/history-summary.mjs <履歴フォルダー>')
  console.log(summary(histories(process.argv[2])))
}
