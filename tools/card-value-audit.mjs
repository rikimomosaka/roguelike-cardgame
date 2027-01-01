#!/usr/bin/env node
// カードの数値を基準（docs/current-card-value-baseline.md）で査定し、ずれ度と追加効果を一覧にする。
//   node tools/card-value-audit.mjs > docs/card-value-audit.md
//   node tools/card-value-audit.mjs --json .artifacts/balance/card-values.json   （ランCPU 用。計測の直前に作り直す）
// 開発用の上書き（data-local/dev-overrides/cards）を合成した「今ゲームで使われている版」で査定する。
//
// 査定の計算（点数の表・率・予算）はここに持たない。ゲームデータ管理画面と同じ
// src/Client/src/cardValue/cardValue.ts を読む（基準を変える時はそのファイルを直す）。
// TypeScript をそのまま読むので、Node 22.18 以降が要る。
import fs from 'node:fs'
import path from 'node:path'
import {
  CLASS_NAME, RARITY_NAME, TYPE_NAME,
  deviationMark, formatDeviation as pct, formatPoints as fmt, upgradeRatio, valueCard,
} from '../src/Client/src/cardValue/cardValue.ts'
import { buildCardValues } from './balance-report/card-values.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')

// --json <出力先>: ランCPU が読む査定 JSON だけを書いて終わる（組込データだけで査定する）。
const jsonFlag = process.argv.indexOf('--json')
if (jsonFlag >= 0) {
  const target = process.argv[jsonFlag + 1]
  // --character <ID>: そのキャラの方針だけが使える JSON にする（省略すると 12 人分）。
  const characterFlag = process.argv.indexOf('--character')
  const character = characterFlag >= 0 ? process.argv[characterFlag + 1] : null
  if (!target || (characterFlag >= 0 && !character)) {
    console.error('使い方: node tools/card-value-audit.mjs --json <出力先> [--character <キャラのID>]')
    process.exit(2)
  }
  fs.mkdirSync(path.dirname(path.resolve(target)), { recursive: true })
  fs.writeFileSync(target, JSON.stringify(buildCardValues(ROOT, character), null, 1) + '\n')
  process.exit(0)
}
const BASE = path.join(ROOT, 'src/Core/Data/Cards')
const OVR = path.join(ROOT, 'data-local/dev-overrides/cards')

// 追加するカードがカースか（カースの生成はデメリット／素材として査定する）。
const curseCache = new Map()
const lookup = {
  isCurse(cardId) {
    if (!cardId) return false
    if (!curseCache.has(cardId)) {
      const file = path.join(BASE, cardId + '.json')
      curseCache.set(cardId, fs.existsSync(file) && activeSpec(load(cardId).card).cardType === 'Curse')
    }
    return curseCache.get(cardId)
  },
  cardName(cardId) { const c = load(cardId).card; return c.displayName ?? c.name },
}

// ---- 読み込み（上書きの合成: 同じバージョンは上書き側、使用中バージョンも上書き側） ----
function load(id) {
  const base = JSON.parse(fs.readFileSync(path.join(BASE, id + '.json'), 'utf8'))
  const ovrPath = path.join(OVR, id + '.json')
  if (!fs.existsSync(ovrPath)) return { card: base, overridden: false }
  const ovr = JSON.parse(fs.readFileSync(ovrPath, 'utf8'))
  const ovrIds = new Set((ovr.versions ?? []).map(v => v.version))
  const versions = [...(base.versions ?? []).filter(v => !ovrIds.has(v.version)), ...(ovr.versions ?? [])]
  const merged = { ...base, versions, activeVersion: ovr.activeVersion ?? base.activeVersion }
  for (const k of ['poolKinds', 'poolClass', 'eligibleCharacterIds', 'name', 'displayName']) if (k in ovr) merged[k] = ovr[k]
  return { card: merged, overridden: true }
}
const activeSpec = c => (c.versions.find(v => v.version === c.activeVersion) ?? c.versions[0]).spec

// ---- 一覧 ----
const ids = fs.readdirSync(BASE).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''))
const rows = []
for (const id of ids) {
  const { card, overridden } = load(id)
  const kinds = card.poolKinds ?? []
  if (kinds.length === 0) continue // 入手プール外（敵・カース・旧カード・生成カード）は対象外
  const spec = activeSpec(card)
  const normal = valueCard(spec, false, lookup)
  const upg = spec.upgradedEffects ? valueCard(spec, true, lookup) : null
  // 強化で要判断の効果が増えるカードは、強化率が低く出る（その効果を数えていないため）。
  const upgradeJudge = !!upg && upg.extras.some(x => !normal.extras.includes(x))
  rows.push({
    id: card.id ?? id, name: card.displayName ?? card.name, overridden,
    pool: kinds.includes('Basic') ? '初期' : '報酬',
    cls: card.poolClass ?? '—', eligible: card.eligibleCharacterIds ?? [],
    rarity: spec.rarity, type: spec.cardType, cost: spec.cost, budget: normal.budget, normal, upg,
    deviation: normal.deviation, upgradeRatio: upg ? upgradeRatio(normal, upg) : null, upgradeJudge,
    effects: spec.effects ?? [],
  })
}

const mark = v => { const m = deviationMark(v); return m ? ' ' + m : '' }

const out = []
out.push('# カードの数値査定（基準とのずれ）', '')
out.push(`> 生成: ${new Date().toISOString().slice(0, 10)}（\`node tools/card-value-audit.mjs > docs/card-value-audit.md\`）`)
out.push('> 基準: [current-card-value-baseline.md](current-card-value-baseline.md)。開発用の上書きを合成した「今ゲームで使われている版」で査定。', '')
out.push('## 見方', '')
out.push('- **点数**: アタック換算（1 エナジー = アタック 7 = ブロック 6）。可変は標準キャラ（攻撃力 5・守備力 4）でちょうど基準になるよう、倍率×7 点で数える。')
out.push('- **予算**: コスト×7（0 コストは 4）× レア度（コモン・基本 1.0／レア 1.25／エピック 1.5／レジェンダリー 1.75）。')
out.push('- **ずれ**: 点数 ÷ 予算 − 1。±10% 以内は空欄、±25% 以内は △、それ以上は ▲。')
out.push('- **数値効果**: 査定表（基準書 §6）で点数が決まっている効果。終撃・伏策・位相の反転は 0 点、喪失・代償・カースを山札や捨札へ加える効果はマイナス。')
out.push('- **要判断**: 査定表にない効果（除外の枚数を参照する値・復活・堅陣・執行・節制・継続・「全て」に掛かる効果・毎ターン起きる効果など）。点数に入れていないので、要判断がある行は「ずれ」がマイナスに出やすい。調整はユーザーの判断で。')
out.push('- **強化率**: 強化後の点数÷予算 を通常の点数÷予算 で割った値（基準 ×1.25）。効果を足す強化は数値を上げない方針。※は強化で要判断の効果が増えるカード（その効果を数えていないので、率は低く出る）。')
out.push('- アーツは別査定（ずれは出さない）。†はローカル上書きで調整済みのカード。', '')

const classOrder = ['Striker', 'Guardian', 'Tactician', 'Enhancer', 'Universal']
for (const cls of classOrder) {
  const list = rows.filter(r => r.cls === cls).sort((a, b) =>
    (a.pool === b.pool ? 0 : a.pool === '初期' ? -1 : 1) || a.rarity - b.rarity || (a.cost ?? 9) - (b.cost ?? 9) || a.id.localeCompare(b.id))
  if (!list.length) continue
  out.push(`## ${CLASS_NAME[cls] ?? cls}（${list.length} 枚）`, '')
  out.push('| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |')
  out.push('|---|---|---|---|---|---|---|---|---|')
  for (const r of list) {
    const numeric = r.normal.parts.filter(p => !p.judge).map(p => p.text).join('、') || '—'
    const eligible = r.eligible.length ? `（${r.eligible.join('・')}専用）` : ''
    out.push(`| ${r.name}${r.overridden ? '†' : ''} <br><small>${r.id}</small> | ${r.pool}・${RARITY_NAME[r.rarity] ?? r.rarity}${eligible} | ${TYPE_NAME[r.type] ?? r.type} | ${r.cost ?? 'X'} | ${numeric} | ${fmt(r.normal.points)} / ${r.budget == null ? '—' : fmt(r.budget)} | ${r.type === 'Power' ? '（アーツ）' : pct(r.deviation) + mark(r.deviation)} | ${r.normal.extras.join('、') || ''} | ${r.upgradeRatio == null ? '—' : '×' + r.upgradeRatio.toFixed(2) + (r.upgradeJudge ? '※' : '')} |`)
  }
  out.push('')
}

// ---- 要注意の一覧 ----
const offAll = rows.filter(r => r.deviation != null && Math.abs(r.deviation) > 0.25).sort((a, b) => b.deviation - a.deviation)
const off = offAll.filter(r => r.normal.extras.length === 0)
const offJudge = offAll.filter(r => r.normal.extras.length > 0)
const judged = rows.filter(r => r.normal.extras.length > 0).length
out.push('## 大きくずれているカード（±25% 超）', '')
out.push(`査定の対象は ${rows.length} 枚（うちアーツ ${rows.filter(r => r.type === 'Power').length} 枚は別査定）。要判断の効果が残るカードは ${judged} 枚。`, '')
out.push(`### 要判断の効果なし（${off.length} 枚）`, '')
out.push('全部の効果に点数が付いているので、基準とそのまま比べられるカード。調整候補。', '')
out.push('| カード | クラス | レア度 | コスト | 数値効果 | 点数 / 予算 | ずれ |', '|---|---|---|---|---|---|---|')
for (const r of off) out.push(`| ${r.name} | ${CLASS_NAME[r.cls] ?? r.cls} | ${RARITY_NAME[r.rarity]} | ${r.cost} | ${r.normal.parts.map(p => p.text).join('、')} | ${fmt(r.normal.points)} / ${fmt(r.budget)} | ${pct(r.deviation)} |`)
out.push('')
out.push(`### 要判断の効果あり（${offJudge.length} 枚・参考）`, '')
out.push('点数に入っていない効果があるので、ずれは「数えられた分だけ」の値。マイナスは、要判断の効果がその分の値を持つ、という読み方をする。', '')
out.push('| カード | クラス | レア度 | コスト | 数値効果 | 要判断の効果 | 点数 / 予算 | ずれ |', '|---|---|---|---|---|---|---|---|')
for (const r of offJudge) out.push(`| ${r.name} | ${CLASS_NAME[r.cls] ?? r.cls} | ${RARITY_NAME[r.rarity]} | ${r.cost} | ${r.normal.parts.filter(p => !p.judge).map(p => p.text).join('、') || '—'} | ${r.normal.extras.join('、')} | ${fmt(r.normal.points)} / ${fmt(r.budget)} | ${pct(r.deviation)} |`)
out.push('')

// ---- コスト帯の傾向 ----
out.push('## コスト帯の傾向（アタック・ブロックのカード数）', '')
out.push('「アタック」はダメージを与える効果を持つカード、「ブロック」はブロックを得る効果を持つカード（両方持つカードは両方に数える）。初期デッキ用（Basic）と報酬（Reward）を合わせて数える。', '')
const costs = [0, 1, 2, 3]
const hasAction = (r, action) => (r.effects ?? []).some(e => e.action === action)
for (const kind of ['attack', 'block']) {
  out.push(`### ${kind === 'attack' ? 'アタック' : 'ブロック'}`, '')
  out.push(`| クラス | ${costs.map(c => `${c} コスト`).join(' | ')} | 4 以上 |`, `|---|${costs.map(() => '---').join('|')}|---|`)
  for (const cls of classOrder) {
    const list = rows.filter(r => r.cls === cls && r.type !== 'Power' && hasAction(r, kind))
    const cells = costs.map(c => list.filter(r => r.cost === c).length)
    const over = list.filter(r => (r.cost ?? 0) >= 4).length
    out.push(`| ${CLASS_NAME[cls]} | ${cells.join(' | ')} | ${over} |`)
  }
  out.push('')
}
process.stdout.write(out.join('\n') + '\n')
