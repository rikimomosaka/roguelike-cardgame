#!/usr/bin/env node
// 集計の動きを見るための、作り物の記録を書く（ゲームは動かさない。数字に意味は無い）。
//   node tools/balance-report/make-sample.mjs <出力先のフォルダー> [ラン数]
// 同じラン数なら、いつも同じ中身になる。形は BalanceRunner の下書き（2027-01-01）と同じ。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const CARDS = ['sample_a', 'sample_b', 'sample_c', 'sample_d']

export function writeSample(folder, count) {
  let seed = 7919
  const random = max => (seed = (seed * 48271) % 2147483647) % max
  const jobs = [], runs = [], battles = [], decisions = []
  for (let i = 0; i < count; i++) {
    const jobId = `job-${String(i).padStart(6, '0')}`
    const info = { jobId, characterId: 'default', policyId: 'sample/1' }
    jobs.push({ ...info, requestedSeed: i, actualSeed: i, attempts: 1, error: null })
    const deck = Array.from({ length: 10 }, (_, k) => ({ instanceKey: `c${k + 1}`, card: { id: 'sample_start', upgraded: false } }))
    const relics = [], checkpoints = [], steps = []
    let order = 0, hp = 70, gold = 1000, act = 1, cleared = 0, result = 'victory'
    const state = () => ({ act, nodeId: 1, hp, maxHp: 70, gold, deck: [...deck], relics: [...relics] })
    const mark = kind => checkpoints.push({ order: ++order, kind, state: state() })
    const step = (reason, flow) => steps.push({ order: ++order, act, nodeId: 1,
      delta: { reason, hp: { damage: 0, healing: 0, overheal: null, maxHpAdjustment: 0, other: 0, ...flow } } })

    for (; act <= 3; act++) {
      hp = 70
      mark('act-entry')
      relics.push(`relic-${act}`)
      for (const tier of ['Early', 'Elite', 'Boss']) {
        if (tier === 'Boss') mark('boss-before')
        const before = hp
        const damage = Math.min(hp, random(tier === 'Boss' ? 45 + act * 15 : 20))
        hp -= damage
        step('battle', { damage })
        const won = hp > 0
        battles.push({ jobId, battle: { order, act, nodeId: 1, encounterId: `sample-${tier}`, tier, turns: 4,
          result: won ? 'victory' : 'defeat', hpBefore: before, hpAfter: hp } })
        if (!won) { result = 'defeat'; break }
        if (tier === 'Boss') mark('boss-after')

        const offers = CARDS.filter(() => random(4) > 0)
        const options = [...offers.map((id, k) => ({ id: `take:${k}`, kind: 'take-card', label: id, cardId: id })),
          { id: 'skip', kind: 'skip', label: '見送り' }]
        const picked = options[random(options.length)]
        decisions.push({ jobId, policyId: info.policyId, choice: { order: ++order,
          point: { kind: 'card-reward', sequence: order, act, nodeId: '1' }, options, moveId: picked.id, reasonCode: 'sample',
          forecasts: options.map(o => ({ moveId: o.id, deckWork: 1, hpChange: 0, goldChange: 0,
            clearThisAct: o.kind === 'skip' ? 0.5 : 0.52, clearNextAct: 0.5, uncertainty: 1 })) } })
        if (picked.cardId) deck.push({ instanceKey: `c${deck.length + 1}`, card: { id: picked.cardId, upgraded: false } })
        gold += random(500)
      }
      if (result === 'defeat') break
      if (act < 3) {
        const healing = Math.min(21, 70 - hp)
        hp += healing
        step('rest/heal', { healing })
      }
      cleared = act
      mark('act-exit')
      if (act === 3) break
      steps.push({ order: ++order, act: act + 1, nodeId: 1, delta: { reason: 'act-transition', hp: { damage: 0, healing: 70 - hp } } })
    }
    runs.push({ ...info, actualSeed: i, result, error: null, reachedAct: act, clearedActs: cleared, final: state(), checkpoints, steps })
  }

  fs.mkdirSync(folder, { recursive: true })
  const write = (name, rows) => fs.writeFileSync(path.join(folder, name), rows.map(r => JSON.stringify(r) + '\n').join(''))
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ schema: 1, commit: 'sample', dataSha256: 'sample', jobs }))
  write('runs.jsonl', runs)
  write('battles.jsonl', battles)
  write('decisions.jsonl', decisions)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, count = '40'] = process.argv.slice(2)
  if (!folder || !(Number(count) > 0)) {
    console.error('使い方: node tools/balance-report/make-sample.mjs <出力先のフォルダー> [ラン数]')
    process.exit(2)
  }
  writeSample(folder, Number(count))
}
