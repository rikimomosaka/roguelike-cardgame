#!/usr/bin/env node
// カードの数値を基準（docs/current-card-value-baseline.md）で査定し、ずれ度と追加効果を一覧にする。
//   node tools/card-value-audit.mjs > docs/card-value-audit.md
// 開発用の上書き（data-local/dev-overrides/cards）を合成した「今ゲームで使われている版」で査定する。
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
const BASE = path.join(ROOT, 'src/Core/Data/Cards')
const OVR = path.join(ROOT, 'data-local/dev-overrides/cards')

// ---- 基準 ----
const ATK_PER_COST = 7          // 固定アタック 7×コスト
const BLOCK_TO_POINTS = 7 / 6   // ブロック 6 = 7 点
const ZERO_COST_BUDGET = 4      // 0 コストの基準（固定アタック 4）
const RARITY = { 1: 1.0, 2: 1.25, 3: 1.5, 4: 1.75 }
const RARITY_NAME = { 0: '基本', 1: 'コモン', 2: 'レア', 3: 'エピック', 4: 'レジェンダリー' }
const ALL_RATE = 0.75, RANDOM_RATE = 0.9
const MULTI_RATE = n => (n <= 1 ? 1 : n === 2 ? 0.9 : n === 3 ? 0.85 : 0.8)
const POINTS = { draw: 3, energy: 7, vulnerable: 2, weak: 2, wild: 2, exhaust: -2, momentumRate: 0.5 }
const CLASS_NAME = { Striker: 'ストライカー', Guardian: 'ガーディアン', Tactician: 'タクティシャン', Enhancer: 'エンハンサー', Universal: 'ユニバーサル' }
const TYPE_NAME = { Attack: 'アタック', Skill: 'スキル', Power: 'アーツ' }
const STATUS_NAME = {
  strength: '攻勢', dexterity: '守勢', vigor: '元気', afterimage: '残光', vulnerable: '手薄', weak: '萎縮',
  poison: '毒', barrier: 'バリア', regen: '再生', thorns: '棘', fortify: '堅牢', cover: '護衛', steadfast: '堅持',
  defensiveStance: '堅陣', omnistrike: '拡散', lifesteal: '吸血', reflect: '反射',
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

// ---- 査定 ----
function assess(spec, upgraded) {
  const effects = (upgraded ? spec.upgradedEffects : null) ?? spec.effects ?? []
  const keywords = (upgraded ? spec.upgradedKeywords : null) ?? spec.keywords ?? []
  const parts = []   // { text, points }
  const extras = []  // 査定表にない効果（要判断）
  // 連続攻撃: 同じ対象範囲・同じ種類（固定/可変）・乗勢なしのアタックはまとめる。
  const groups = new Map()
  for (const e of effects) {
    if (e.action !== 'attack' || e.maxComboMin || e.comboMin) continue
    const variable = e.amountSource === 'selfAttack'
    const key = `${e.scope}|${variable}|${variable ? e.amountScalePercent ?? 100 : e.amount}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  const counted = new Set()
  for (const list of groups.values()) {
    const e = list[0], n = list.length
    list.forEach(x => counted.add(x))
    parts.push(attackPart(e, n))
  }
  for (const e of effects) {
    if (counted.has(e)) continue
    const momentum = e.maxComboMin ?? e.comboMin
    let part = null
    switch (e.action) {
      case 'attack': part = attackPart(e, 1); break
      case 'block': {
        if (e.amountSource === 'selfDefense') {
          const m = (e.amountScalePercent ?? 100) / 100
          part = { text: `ブロック 守備力×${m}`, points: ATK_PER_COST * m }
        } else if (!e.amountSource) {
          part = { text: `ブロック${e.amount}`, points: e.amount * BLOCK_TO_POINTS }
        } else part = { text: `ブロック（${e.amountSource} 参照）`, points: 0, judge: true }
        break
      }
      case 'draw': part = { text: `${e.amount}枚引く`, points: POINTS.draw * e.amount }; break
      case 'gainEnergy': part = { text: `エナジー+${e.amount}`, points: POINTS.energy * e.amount }; break
      case 'buff':
      case 'debuff': {
        // 状態変化は name/amount か、まとめた statusChanges のどちらか。
        const changes = e.statusChanges ?? [{ name: e.name, amount: e.amount }]
        const sub = changes.map(c => statusPart(e, c))
        part = { text: sub.map(x => x.text).join('・'), points: sub.reduce((t, x) => t + x.points, 0), judge: sub.some(x => x.judge) }
        break
      }
      case 'debuffOld':
        if (e.name === 'vulnerable' || e.name === 'weak')
          part = { text: `${e.scope === 'all' ? '敵全体に' : ''}${STATUS_NAME[e.name]}${e.amount}`, points: POINTS[e.name] * e.amount * (e.scope === 'all' ? 2 : 1) }
        else part = { text: `${STATUS_NAME[e.name] ?? e.name}${e.amount}（デバフ）`, points: 0, judge: true }
        break
      default:
        part = { text: describeOther(e), points: 0, judge: true }
    }
    if (momentum) { part.text = `乗勢${momentum}: ${part.text}`; part.points *= POINTS.momentumRate }
    if (e.trigger && e.trigger !== 'OnPlayCard') { part.text = `[${e.trigger}] ${part.text}`; part.judge = true }
    parts.push(part)
  }
  for (const k of keywords) {
    if (k === 'wild') parts.push({ text: 'ワイルド', points: POINTS.wild })
    else if (k === 'exhaust') parts.push({ text: '喪失', points: POINTS.exhaust })
    else parts.push({ text: `キーワード ${k}`, points: 0, judge: true })
  }
  for (const a of spec.abilities ?? []) parts.push({ text: { finisher: '終撃', reprise: '再演', contingency: '伏策' }[a.type] ?? a.type, points: 0, judge: true })
  for (const p of parts) if (p.judge) extras.push(p.text)
  const points = parts.reduce((s, p) => s + p.points, 0)
  return { points, parts, extras }
}

function statusPart(e, c) {
  const target = e.action === 'buff' ? '自身に' : e.scope === 'all' ? '敵全体に' : ''
  const text = target + (STATUS_NAME[c.name] ?? c.name) + c.amount
  if (e.action === 'debuff' && (c.name === 'vulnerable' || c.name === 'weak'))
    return { text, points: POINTS[c.name] * c.amount * (e.scope === 'all' ? 2 : 1) }
  return { text, points: 0, judge: true }
}

function attackPart(e, n) {
  const scopeRate = e.scope === 'all' ? ALL_RATE : e.scope === 'random' ? RANDOM_RATE : 1
  const scopeText = e.scope === 'all' ? '全体' : e.scope === 'random' ? 'ランダム' : '単体'
  const hits = n > 1 ? `×${n}` : ''
  if (e.amountSource === 'selfAttack') {
    const m = (e.amountScalePercent ?? 100) / 100
    return { text: `${scopeText} 攻撃力×${m}${hits}`, points: ATK_PER_COST * m * n / scopeRate / MULTI_RATE(n) }
  }
  if (e.amountSource) return { text: `${scopeText}（${e.amountSource} 参照）${hits}`, points: 0, judge: true }
  return { text: `${scopeText}${e.amount}${hits}`, points: e.amount * n / scopeRate / MULTI_RATE(n) }
}

function describeOther(e) {
  const map = {
    buff: () => `自身に${STATUS_NAME[e.name] ?? e.name}${e.amount}`,
    setPhase: () => `位相を${{ calm: '静', motion: '動', none: '解除' }[e.name] ?? e.name}に`,
    invertPhase: () => '位相を反転',
    augmentCards: () => `手札の${e.cardTypeFilter ?? ''}${e.cardCount ?? 1}枚に${e.name === 'bipolar' ? '双究' : e.name}`,
    addCard: () => `カード追加（${e.cardRefId ?? ''}）`,
    upgrade: () => `カード強化`,
    discard: () => `${e.amount}枚捨てる`,
    exhaustCard: () => `${e.amount}枚除外`,
    modifyCardCost: () => `コスト変更${e.amount}`,
    heal: () => `HP${e.amount}回復`,
    selfDamage: () => `自傷${e.amount}`,
    gainComboGauge: () => `コンボゲージ+${e.amount}`,
    summon: () => `召喚（${e.unitId}）`,
    recoverFromDiscard: () => `捨札から回収`,
    recoverFromExhaust: () => `除外から回収`,
    saveComboAttacks: () => `コンボ中のアタックを保存`,
    resetCombo: () => `現在コンボを0に`,
  }
  return (map[e.action] ?? (() => e.action))()
}

// ---- 一覧 ----
const ids = fs.readdirSync(BASE).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''))
const rows = []
for (const id of ids) {
  const { card, overridden } = load(id)
  const kinds = card.poolKinds ?? []
  if (kinds.length === 0) continue // 入手プール外（敵・カース・旧カード・生成カード）は対象外
  const spec = activeSpec(card)
  const rarity = spec.rarity
  const cost = spec.cost
  const type = spec.cardType
  const normal = assess(spec, false)
  const upg = spec.upgradedEffects ? assess(spec, true) : null
  const budget = cost == null ? null : (cost === 0 ? ZERO_COST_BUDGET : ATK_PER_COST * cost) * (RARITY[rarity] ?? 1)
  const deviation = budget && type !== 'Power' ? normal.points / budget - 1 : null
  const upgradeCost = spec.upgradedCost ?? cost
  const upgradeBudget = upgradeCost == null ? null : (upgradeCost === 0 ? ZERO_COST_BUDGET : ATK_PER_COST * upgradeCost) * (RARITY[rarity] ?? 1)
  const upgradeRatio = upg && budget && upgradeBudget && normal.points > 0
    ? (upg.points / upgradeBudget) / (normal.points / budget) : null
  rows.push({
    id: card.id ?? id, name: card.displayName ?? card.name, overridden,
    pool: kinds.includes('Basic') ? '初期' : '報酬',
    cls: card.poolClass ?? '—', eligible: card.eligibleCharacterIds ?? [],
    rarity, type, cost, budget, normal, upg, deviation, upgradeRatio, effects: spec.effects ?? [],
  })
}

const pct = v => v == null ? '—' : `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`
const fmt = n => Number.isInteger(n) ? String(n) : n.toFixed(1)
const mark = v => v == null ? '' : Math.abs(v) <= 0.1 ? '' : Math.abs(v) <= 0.25 ? ' △' : ' ▲'

const out = []
out.push('# カードの数値査定（基準とのずれ）', '')
out.push(`> 生成: ${new Date().toISOString().slice(0, 10)}（\`node tools/card-value-audit.mjs > docs/card-value-audit.md\`）`)
out.push('> 基準: [current-card-value-baseline.md](current-card-value-baseline.md)。開発用の上書きを合成した「今ゲームで使われている版」で査定。', '')
out.push('## 見方', '')
out.push('- **点数**: アタック換算（1 エナジー = アタック 7 = ブロック 6）。可変は標準キャラ（攻撃力 5・守備力 4）でちょうど基準になるよう、倍率×7 点で数える。')
out.push('- **予算**: コスト×7（0 コストは 4）× レア度（コモン・基本 1.0／レア 1.25／エピック 1.5）。')
out.push('- **ずれ**: 点数 ÷ 予算 − 1。±10% 以内は空欄、±25% 以内は △、それ以上は ▲。')
out.push('- **要判断**: 査定表にない効果（バフ・位相・終撃・再演など）。点数に入れていないので、要判断がある行は「ずれ」がマイナスに出やすい。調整はユーザーの判断で。')
out.push('- **強化率**: 強化後の点数÷予算 を通常の点数÷予算 で割った値（基準 ×1.25）。効果を足す強化は数値を上げない方針なので、要判断が増える強化は 1.0 付近でよい。')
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
    out.push(`| ${r.name}${r.overridden ? '†' : ''} <br><small>${r.id}</small> | ${r.pool}・${RARITY_NAME[r.rarity] ?? r.rarity}${eligible} | ${TYPE_NAME[r.type] ?? r.type} | ${r.cost ?? 'X'} | ${numeric} | ${fmt(r.normal.points)} / ${r.budget == null ? '—' : fmt(r.budget)} | ${r.type === 'Power' ? '（アーツ）' : pct(r.deviation) + mark(r.deviation)} | ${r.normal.extras.join('、') || ''} | ${r.upgradeRatio == null ? '—' : '×' + r.upgradeRatio.toFixed(2)} |`)
  }
  out.push('')
}

// ---- 要注意の一覧 ----
const off = rows.filter(r => r.deviation != null && Math.abs(r.deviation) > 0.25 && r.normal.extras.length === 0)
  .sort((a, b) => b.deviation - a.deviation)
out.push('## 大きくずれているカード（要判断の効果なし・±25% 超）', '')
out.push('要判断の効果が無いので、数値だけで基準と比べられるカード。調整候補。', '')
out.push('| カード | クラス | レア度 | コスト | 数値効果 | ずれ |', '|---|---|---|---|---|---|')
for (const r of off) out.push(`| ${r.name} | ${CLASS_NAME[r.cls] ?? r.cls} | ${RARITY_NAME[r.rarity]} | ${r.cost} | ${r.normal.parts.map(p => p.text).join('、')} | ${pct(r.deviation)} |`)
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
