#!/usr/bin/env node
// 2026-11-30: カードの数値を基準（docs/current-card-value-baseline.md）に合わせる調整。
// 上書きのあるカードは上書きの使用中バージョン、無いカードは標準データの使用中バージョンを書き換える。
import { editCard, findCardFile, effective } from './card-effective.mjs'

const atk = (amount, extra = {}) => ({ action: 'attack', scope: 'single', side: 'enemy', amount, ...extra })
const atks = (amount, n, extra = {}) => Array.from({ length: n }, () => atk(amount, extra))
const rnd = (amount) => ({ action: 'attack', scope: 'random', side: 'enemy', amount })
const all = (amount) => ({ action: 'attack', scope: 'all', side: 'enemy', amount })
const block = (amount) => ({ action: 'block', scope: 'self', amount })
const draw = (amount, extra = {}) => ({ action: 'draw', scope: 'self', amount, ...extra })
const energy = (amount) => ({ action: 'gainEnergy', scope: 'self', amount })
const weak = (amount) => ({ action: 'debuff', scope: 'single', side: 'enemy', statusChanges: [{ name: 'weak', amount }] })
const vuln = (amount) => ({ action: 'debuff', scope: 'single', side: 'enemy', name: 'vulnerable', amount })
const invert = () => ({ action: 'invertPhase', scope: 'self', amount: 0 })

const edits = {
  // ---- ストライカー ----
  '寸勁': { effects: [atk(2)], upgradedEffects: [atk(2)] },          // 0コスト4 + ワイルド → 2 + ワイルド（強化はスーパーワイルド）
  '抜き打ち': { effects: [atk(2)], upgradedEffects: [atk(2)] },
  '崩拳': { effects: [atk(13)], upgradedEffects: [atk(16)] },
  '袈裟斬り': { effects: [atk(13)], upgradedEffects: [atk(16)] },
  '踏み込み': { effects: [block(6), energy(1)], upgradedEffects: [block(9), energy(1)] },
  '先駆け': { effects: [atk(4)], upgradedEffects: [atk(5)] },
  '攻めの呼吸': { effects: [draw(2)], upgradedEffects: [draw(2)], keywords: ['exhaust'], upgradedKeywords: [] }, // 強化で喪失が外れる
  '連牙': { effects: atks(3, 2), upgradedEffects: atks(4, 2) },
  '昇破': { effects: [block(6)], upgradedEffects: [block(8)] },
  '鎮めの一喝': { effects: [weak(1), block(4)], upgradedEffects: [weak(1), block(5)] },
  '断ち割り': { effects: [block(8)], upgradedEffects: [block(10)] },
  '残心': { effects: [...atks(2, 3), block(2)], upgradedEffects: [...atks(2, 3), block(4)] },
  '刻み上げ': { effects: [atk(17)], upgradedEffects: [atk(21)] },
  '型写し': { effects: [rnd(5), rnd(5), rnd(5)], upgradedEffects: [rnd(6), rnd(6), rnd(6)] },
  '燕返し': { effects: [...atks(3, 2), atk(3, { maxComboMin: 4 })], upgradedEffects: [...atks(4, 2), atk(4, { maxComboMin: 4 })] },
  '紅蓮抜刀': { effects: [atk(3), draw(1, { maxComboMin: 2 })], upgradedEffects: [atk(4), draw(1, { maxComboMin: 2 })], keywords: [], upgradedKeywords: undefined },
  '鞘鳴り': { effects: [block(2)], upgradedEffects: [block(3)], usesPerTurn: undefined, upgradedUsesPerTurn: undefined },
  '双気掌': { effects: [...atks(3, 2), invert()], upgradedEffects: [...atks(4, 2), invert()] },
  // ---- ガーディアン ----
  '受け流し': { effects: [rnd(13)], upgradedEffects: [rnd(16)] },
  '横陣': { effects: [atk(6), draw(1)], upgradedEffects: [atk(8), draw(1)] },
  '反攻': { effects: [block(3), draw(1)], upgradedEffects: [block(4), draw(1)] },
  '持ち堪え': { effects: [energy(1), block(2)], upgradedEffects: [energy(1), block(4)] },
  '守護圏': { effects: [block(9)], upgradedEffects: [block(11)] },
  '不落': { effects: [energy(3)] },                                   // 強化はスーパーワイルド（数値は上げない）
  // ---- ユニバーサル ----
  '即応': { effects: [block(2)], upgradedEffects: [block(3)] },
  '正確な一撃': { effects: [atk(7)], upgradedEffects: [atk(9)] },
  '構え直し': { effects: [block(6)], upgradedEffects: [block(8)] },
  '露払い': { effects: [all(13)], upgradedEffects: [all(16)] },
  '突破口': { effects: [atk(15), vuln(3)], upgradedEffects: [atk(19), vuln(4)] },
}

for (const [name, patch] of Object.entries(edits)) {
  console.log(name.padEnd(8), '->', editCard(name, patch))
}

// 4 クラスの「攻撃の基本」「防御の基本」: 強化を ×1.5 → ×1.25 に。
for (const id of ['striker', 'guardian', 'tactician', 'enhancer'].flatMap(c => [`${c}_basic_attack`, `${c}_basic_defense`])) {
  const eff = effective(findCardFile(id))
  const upgraded = (eff.version.spec.effects ?? []).map(e => ({ ...e, amountScalePercent: 125 }))
  console.log(id.padEnd(26), '->', editCard(id, { upgradedEffects: upgraded }))
}
