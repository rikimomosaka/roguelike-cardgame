// 数値の案を、シミュレーション用の上書きフォルダーとして書き出す（組込データは書き換えない）。
// 使い方（リポジトリの一番上で）: node docs/agent-log/2026-12-13-balance-prep/make-variants.mjs
// 出力: tmp/sim-variants/<案の名前>/cards/<カード ID>.json（形は data-local/dev-overrides と同じ）。
// 流す時は RCG_SIM_OVERRIDES=<data-local/dev-overrides>;<tmp/sim-variants/案> を付ける（run-batch.mjs）。
// 強化後の数値は、効果の数を合わせる時のほかは触っていない（シミュレーションは強化なしのカードで戦う）。
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const cardsDir = path.resolve('src/Core/Data/Cards')
const outRoot = path.resolve('tmp/sim-variants')

const attack = (amount, extra = {}) => ({ action: 'attack', scope: 'single', side: 'enemy', amount, ...extra })
/** 数の決まっているアタック（除外の数で伸びる分などは除く）を、並び順に書き換える。 */
const setFixedAttacks = (...amounts) => spec => {
  const fixed = spec.effects.filter(effect => effect.action === 'attack' && !effect.amountSource)
  if (fixed.length !== amounts.length) throw new Error(`fixed attacks: ${fixed.length} != ${amounts.length}`)
  fixed.forEach((effect, index) => { effect.amount = amounts[index] })
}
const setFirst = (action, amount) => spec => {
  const effect = spec.effects.find(candidate => candidate.action === action)
  if (!effect) throw new Error(`no ${action} effect`)
  effect.amount = amount
}
/** 決着斬りの効果を丸ごと入れ替える（強化後は効果の数だけ合わせる）。 */
const finishingSlash = (effects, upgradedEffects) => spec => {
  spec.effects = effects
  spec.upgradedEffects = upgradedEffects
}

const variants = {
  // --- 2026-12-13 に上げる前の数値（前後を比べるため） ---
  'old-finishers': {
    striker_basic_finishing_slash: finishingSlash([attack(7), attack(7, { maxComboMin: 4 })], [attack(10), attack(10, { maxComboMin: 4 })]),
    striker_basic_twin_palm: setFixedAttacks(6, 6),
    striker_basic_beheading: setFixedAttacks(10),
  },
  'old-reward-finishers': {
    striker_sera_ext_blade_gale: spec => { spec.effects.find(effect => effect.action === 'attack').amount = 7 },
    striker_cain_ext_funeral_march: setFixedAttacks(6),
    striker_cain_condemnation: setFixedAttacks(20),
  },
  // --- 決着斬り（今: 単体9・乗勢4 で単体9） ---
  // 乗勢の分が一度も乗らない時（下の端）と、必ず乗る時（上の端）。今の数値がこの間のどこにいるかを見る。
  'fs-nobonus': { striker_basic_finishing_slash: finishingSlash([attack(9)], [attack(13)]) },
  'fs-always': { striker_basic_finishing_slash: finishingSlash([attack(9), attack(9)], [attack(13), attack(13)]) },
  // 案 A: 合計は同じ 18 のまま、乗勢なしの分を厚くする（単体12・乗勢4 で単体6）。
  'fs-a': { striker_basic_finishing_slash: finishingSlash([attack(12), attack(6, { maxComboMin: 4 })], [attack(16), attack(10, { maxComboMin: 4 })]) },
  // 案 B: 数値は同じで、条件を乗勢 3 に下げる。
  'fs-b': { striker_basic_finishing_slash: finishingSlash([attack(9), attack(9, { maxComboMin: 3 })], [attack(13), attack(13, { maxComboMin: 3 })]) },
  // 案 C: 乗勢をやめて、いつでも単体16（予算 21 の −24%）。
  'fs-c': { striker_basic_finishing_slash: finishingSlash([attack(16)], [attack(22)]) },
  // --- 突出しているカードを予算へ寄せた時 ---
  'guilt-8': { striker_basic_blade_of_guilt: setFixedAttacks(8) },
  'sacrifice-trim': {
    striker_cain_curse_ward: setFirst('block', 7),
    striker_cain_joint_guilt: setFixedAttacks(5, 5),
  },
  'battle-breath-draw2': { striker_epic_battle_breath: setFirst('draw', 2) },
}

rmSync(outRoot, { recursive: true, force: true })
for (const [name, cards] of Object.entries(variants)) {
  const dir = path.join(outRoot, name, 'cards')
  mkdirSync(dir, { recursive: true })
  for (const [id, patch] of Object.entries(cards)) {
    const card = JSON.parse(readFileSync(path.join(cardsDir, `${id}.json`), 'utf8'))
    const version = card.versions.find(candidate => candidate.version === card.activeVersion)
    if (!version) throw new Error(`${id}: active version not found`)
    patch(version.spec)
    writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(card, null, 2) + '\n')
    const summary = version.spec.effects.map(effect =>
      `${effect.action}${effect.scope === 'all' ? '(all)' : ''} ${effect.amountSource ?? effect.amount}${effect.maxComboMin ? `@乗勢${effect.maxComboMin}` : ''}`).join(' / ')
    console.log(`${name}: ${id}: ${summary}`)
  }
}
