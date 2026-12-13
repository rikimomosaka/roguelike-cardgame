// 調整準備のシミュレーションを、順番に 1 回ずつ流す（2026-12-13）。
// 先に: node docs/agent-log/2026-12-13-balance-prep/make-variants.mjs と dotnet build tests/Core.Tests -c Release
// 使い方（リポジトリの一番上で）: node docs/agent-log/2026-12-13-balance-prep/run-batch.mjs
// 結果: docs/agent-log/2026-12-13-balance-prep/results/<名前>.md（隣に探索の計測 .stats.txt）。進み具合は results/progress.log。
// どの回も、管理画面で保存した正式な変更（data-local/dev-overrides）を入れて測る。
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const here = path.resolve('docs/agent-log/2026-12-13-balance-prep')
const results = path.join(here, 'results')
const official = path.resolve('data-local/dev-overrides')
const variant = name => path.resolve('tmp/sim-variants', name)
mkdirSync(results, { recursive: true })

const SERA = 'default'
const CAIN = 'striker_cain'
/** kind: table = 初期デッキ（最初の層の全戦闘 × 200 回）／cards = カード寄与（ボス以外 × 40 回）。 */
const runs = [
  { name: 'base', kind: 'table' },
  { name: 'fs-nobonus', kind: 'table', variant: 'fs-nobonus', characters: SERA },
  { name: 'fs-always', kind: 'table', variant: 'fs-always', characters: SERA },
  { name: 'fs-a', kind: 'table', variant: 'fs-a', characters: SERA },
  { name: 'fs-b', kind: 'table', variant: 'fs-b', characters: SERA },
  { name: 'fs-c', kind: 'table', variant: 'fs-c', characters: SERA },
  { name: 'old-finishers', kind: 'table', variant: 'old-finishers' },
  { name: 'guilt-8', kind: 'table', variant: 'guilt-8', characters: CAIN },
  { name: 'cards-cain', kind: 'cards', characters: CAIN },
  {
    name: 'cards-old-reward-finishers', kind: 'cards', variant: 'old-reward-finishers',
    only: 'striker_sera_ext_blade_gale,striker_cain_ext_funeral_march,striker_cain_condemnation',
  },
  { name: 'cards-sacrifice-trim', kind: 'cards', variant: 'sacrifice-trim', characters: CAIN, only: 'striker_cain_curse_ward,striker_cain_joint_guilt' },
  { name: 'cards-battle-breath-draw2', kind: 'cards', variant: 'battle-breath-draw2', only: 'striker_epic_battle_breath' },
]

const log = line => appendFileSync(path.join(results, 'progress.log'), `${new Date().toISOString()} ${line}\n`)
const requested = process.argv.slice(2)
for (const run of runs) {
  if (requested.length > 0 && !requested.includes(run.name)) continue
  const out = path.join(results, `${run.name}.md`)
  if (existsSync(out)) { log(`skip ${run.name}（結果がある）`); continue }
  const env = {
    ...process.env,
    DOTNET_gcServer: '1',
    RCG_SIM_OVERRIDES: [official, run.variant ? variant(run.variant) : null].filter(Boolean).join(';'),
    [run.kind === 'table' ? 'RCG_SIM_OUT' : 'RCG_SIM_CARDS_OUT']: out,
  }
  if (run.characters) env.RCG_SIM_CHARACTERS = run.characters
  if (run.only) env.RCG_SIM_CARDS_ONLY = run.only
  const filter = run.kind === 'table' ? 'Writes_the_comparison_table_when_requested' : 'Writes_the_per_card_table_when_requested'
  log(`start ${run.name}`)
  const started = Date.now()
  const child = spawnSync('dotnet', [
    'test', 'tests/Core.Tests', '-c', 'Release', '--no-build', '--filter', `FullyQualifiedName~${filter}`,
  ], { env, encoding: 'utf8' })
  const seconds = Math.round((Date.now() - started) / 1000)
  if (child.status !== 0 || !existsSync(out)) {
    log(`FAILED ${run.name} (${seconds}s) exit=${child.status}\n${(child.stdout ?? '').slice(-3000)}\n${(child.stderr ?? '').slice(-1000)}`)
    continue
  }
  log(`done ${run.name} (${seconds}s)`)
}
log('batch finished')
