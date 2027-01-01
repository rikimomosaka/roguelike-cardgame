import test from 'node:test'
import assert from 'node:assert/strict'
import { contrast, match, render } from './branches.mjs'

function sample() {
  const job = { jobId: 'job', policyId: 'sera-standard/1', actualSeed: 777001 }
  const manifest = { branchSchema: 1, dataSha256: 'test', jobs: [job],
    branch: { kinds: ['card-reward'], scenes: 1, candidates: 2, includeSkip: true,
      seedBase: 777001, policyId: job.policyId, futures: 2 } }
  const options = [{ id: 'a', kind: 'take-card', cardId: 'A' }, { id: 'b', kind: 'take-card', cardId: 'B' },
    { id: 'skip', kind: 'skip' }]
  const moves = ['a', 'b', 'skip']
  const scene = { ...job, sceneId: 'job-1', point: { kind: 'card-reward', act: 2 }, options,
    ranking: moves, decision: { moveId: 'a' }, moves, stratum: 'random' }
  const branches = moves.flatMap(moveId => [0, 1].map(future => {
    const won = moveId !== 'b' && future === 0
    return { sceneId: scene.sceneId, moveId, future, futureSeed: future + 100, result: won ? 'victory' : 'capped',
      reachedAct: won ? 3 : 2, clearedActs: won ? 3 : 1, acts: won
        ? [{ act: 2, cleared: true, deckWork: 20 }, { act: 3, cleared: true, deckWork: 30 }]
        : [{ act: 2, cleared: false, deckWork: 12 }] }
  }))
  return [manifest, [{ ...job, result: 'victory' }], [scene], branches.reverse()]
}

test('pairs independent of row order, ties share credit, extra skip is not rank 2', () => {
  const args = sample()
  const text = render(args[0], match(...args))
  assert.match(text, /全体 \| 1 \| 1 \| 2 \| 50\.00 .*幅が広い.*50\.0% \| 33\.3% \| 物差しがまだ無い/)
  assert.match(text, /取得 \| 1 \| 1 \| 2 \| 0\.00/)
  assert.match(text, /B \/ 見送り \| 1 \| 1 \| 2 \| -50\.00/)
  assert.match(text, /card-reward \| 3 \| 1 \| 1\/2 .*1\/1 .*30\.00/)
  assert.doesNotMatch(text, /card-reward \| 1 \| 1 \| 1\/2/)
})

test('skipped offers and card vs another card have distinct signs and references', () => {
  const args = sample()
  const s = args[2][0]
  args[0].branch.candidates = 3
  s.decision.moveId = 'skip'
  s.moves = s.ranking = ['skip', 'b', 'a']
  const text = render(args[0], match(...args))
  assert.match(text, /見送り \| 1 \| 1 \| 2 \| 50\.00/)
  const other = sample()
  other[0].branch.includeSkip = false
  other[2][0].moves = ['a', 'b']
  other[3] = other[3].filter(r => r.moveId !== 'skip')
  assert.match(render(other[0], match(...other)), /A \/ 別の札 \| 1 \| 1 \| 2 \| 50\.00/)
})

test('no result from failed departures, short samples, missing, duplicate, mismatched or failed continuations', () => {
  for (const mutate of [
    (m, r) => { r[0].result = 'stalled' },
    m => { m.branch.scenes++ },
    (m, r, s, b) => b.pop(),
    (m, r, s, b) => b.push(b[0]),
    (m, r, s, b) => { b[0].futureSeed = 321 },
    (m, r, s, b) => { b[0].error = 'broken' },
    (m, r, s, b) => { b[0].acts = [] },
    (m, r, s, b) => { for (const row of b) row.futureSeed = 10 },
  ]) {
    const args = sample()
    mutate(...args)
    assert.throws(() => match(...args))
  }
})

test('cluster by source, not by future count, zero empirical variance cannot pass', () => {
  const data = Array.from({ length: 100 }, (_, i) => ({ jobId: 'j' + (i >> 1), diff: i % 4 < 2 ? 0.1 : 0.2, n: 16 }))
  const c = contrast(data)
  assert.equal(c.groups, 50)
  assert.equal(c.pairs, 1600)
  assert.ok(Math.abs(c.avg - 0.15) < 1e-10)
  assert.ok(c.low > 0.13 && c.high < 0.17)
  assert.equal(contrast(data.map(r => ({ ...r, n: 999 }))).low, c.low)
  assert.equal(contrast(data.map(r => ({ ...r, diff: 1 }))).low, -1)
})
