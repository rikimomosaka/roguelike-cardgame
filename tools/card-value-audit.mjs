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
const RARITY = { 1: 1.0, 2: 1.25, 3: 1.5, 4: 1.75 } // 基本（0）はコモンと同じ
const RARITY_NAME = { 0: '基本', 1: 'コモン', 2: 'レア', 3: 'エピック', 4: 'レジェンダリー' }
const ALL_RATE = 0.75, RANDOM_RATE = 0.9
// 味方全体・敵全体へのバフ・デバフ・回復は単体の 2 倍（最大 4 人 + サモンで 8 体まで膨らむ前提）。
const ALL_EFFECT_RATE = 2
const MULTI_RATE = n => (n <= 1 ? 1 : n === 2 ? 0.9 : n === 3 ? 0.85 : 0.8)
// 効果の点数（基準書 §6。2026-12-12 改訂）。ここに無い効果は「要判断」で、点数に入れない。
const POINTS = {
  draw: 3, energy: 7,
  keyword: { wild: 2, superwild: 3, exhaust: -2, wait: 3, bipolar: 3 },
  sacrifice: -3,                 // 代償 1 つ（キーワードを N 個並べると代償 N）
  ability: { finisher: 0, contingency: 0, reprise: 5 },
  // 自身・味方に付けるバフ（1 つあたり）。堅牢は 6 で 7 点。
  buff: {
    strength: 10, dexterity: 10, vigor: 4, steadfast: 3, fortify: 7 / 6,
    afterimage: 8, afterglow: 3, resonance: 4, insight: 2, cover: 2, resistance: 3, barrier: 5,
    comboCarryover: 3, regeneration: 4,
  },
  // 敵に付けるデバフ（1 つあたり）。
  debuff: { vulnerable: 2, weak: 2, disruption: 3, poison: 1.5, virulentPoison: 3 },
  phase: { calm: 1, motion: 2 }, invertPhase: 0,
  heal: 1,                       // HP 1 あたり
  curseToHand: 1, curseToPile: -2,
  exhaustChosen: -2, discardRandom: -1,
  engrave: 3, effectEngraveRate: 0.7,
  recoverFromDiscard: 4, recoverFromExhaust: 7, costDown: 5, upgradeOne: 3,
}
// 乗勢 X の追加効果に掛ける率（X が大きいほど満たしにくい）。
const MOMENTUM_RATE = x => (x <= 2 ? 0.7 : x === 3 ? 0.5 : x === 4 ? 0.35 : 0.25)
const CLASS_NAME = { Striker: 'ストライカー', Guardian: 'ガーディアン', Tactician: 'タクティシャン', Enhancer: 'エンハンサー', Universal: 'ユニバーサル' }
const TYPE_NAME = { Attack: 'アタック', Skill: 'スキル', Power: 'アーツ' }
const STATUS_NAME = {
  strength: '攻勢', dexterity: '守勢', vigor: '元気', afterimage: '残光', vulnerable: '手薄', weak: '萎縮',
  poison: '毒', virulentPoison: '猛毒', barrier: 'バリア', regeneration: '再生', thorns: '棘', fortify: '堅牢',
  cover: '護衛', steadfast: '堅持', defensiveStance: '堅陣', omnistrike: '拡散', lifesteal: '吸血', reflect: '反射',
  afterglow: '余韻', resonance: '共鳴', insight: '洞察', resistance: '耐性', comboCarryover: '連環',
  disruption: '攪乱', revive: '復活', execution: '執行', handCostReduction: '節制', continuity: '継続',
}
const KEYWORD_NAME = { wild: 'ワイルド', superwild: 'スーパーワイルド', exhaust: '喪失', wait: '待機', bipolar: '双究', innate: '初動', ethereal: '霧散' }
const ABILITY_NAME = { finisher: '終撃', reprise: '再演', contingency: '伏策' }
const PHASE_NAME = { calm: '静', motion: '動', none: '解除' }
const PILE_NAME = { hand: '手札', draw: '山札', discard: '捨札', exhaust: '除外' }

// 追加するカードがカースか（カースの生成はデメリット／素材として査定する）。
const curseCache = new Map()
function isCurse(cardId) {
  if (!cardId) return false
  if (!curseCache.has(cardId)) {
    const file = path.join(BASE, cardId + '.json')
    curseCache.set(cardId, fs.existsSync(file) && activeSpec(load(cardId).card).cardType === 'Curse')
  }
  return curseCache.get(cardId)
}
const cardName = id => { const c = load(id).card; return c.displayName ?? c.name }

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
  // 強化版のキーワード・能力は通常版と独立（書いていなければ「なし」。CardDefinition と同じ）。
  const keywords = (upgraded ? spec.upgradedKeywords : spec.keywords) ?? []
  const abilities = (upgraded ? spec.upgradedAbilities : spec.abilities) ?? []
  const parts = []   // { text, points, judge }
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
    for (const part of effectParts(e)) {
      if (momentum) { part.text = `乗勢${momentum}: ${part.text}`; part.points *= MOMENTUM_RATE(momentum) }
      // 使った時以外に起きる効果（毎ターン開始時など）は、何回起きるかで値が変わるので数えない。
      if (e.trigger && e.trigger !== 'OnPlayCard') { part.text = `[${e.trigger}] ${part.text}`; part.judge = true }
      parts.push(part)
    }
  }
  const sacrifice = keywords.filter(k => k === 'sacrifice').length
  if (sacrifice) parts.push({ text: `代償${sacrifice}`, points: POINTS.sacrifice * sacrifice })
  for (const k of keywords) {
    if (k === 'sacrifice') continue
    if (k in POINTS.keyword) parts.push({ text: KEYWORD_NAME[k], points: POINTS.keyword[k] })
    else parts.push({ text: `キーワード ${KEYWORD_NAME[k] ?? k}`, points: 0, judge: true })
  }
  for (const a of abilities) {
    const name = ABILITY_NAME[a.type] ?? a.type
    if (a.type in POINTS.ability) parts.push({ text: name, points: POINTS.ability[a.type] })
    else parts.push({ text: name, points: 0, judge: true })
  }
  // 要判断の効果は点数に入れない。
  for (const p of parts) if (p.judge) { p.points = 0; extras.push(p.text) }
  const points = parts.reduce((s, p) => s + p.points, 0)
  return { points, parts, extras }
}

const judge = text => ({ text, points: 0, judge: true })

// 効果 1 つを査定の部品にする（乗勢・発動タイミングの補正は呼ぶ側で掛ける）。刻印する効果の査定にも使う。
function effectParts(e) {
  // 何枚に効くか。カードを選ぶ効果は amount が枚数。刻印とコスト変更だけ cardCount（無ければ 1 枚）で、
  // 刻印の amount は付ける数（双究は上限 1 なので何を書いても 1 つ）。エンジンと同じ読み方にする。
  const count = e.action === 'augmentCards' || e.action === 'modifyCardCost' ? e.cardCount ?? 1 : e.amount ?? 1
  switch (e.action) {
    case 'attack': return [attackPart(e, 1)]
    case 'block': {
      const to = e.scope === 'all' ? '味方全体に' : e.scope === 'single' ? '味方単体に' : ''
      if (e.amountSource === 'selfDefense') {
        const m = (e.amountScalePercent ?? 100) / 100
        return [{ text: `${to}ブロック 守備力×${m}`, points: ATK_PER_COST * m }]
      }
      if (!e.amountSource) return [{ text: `${to}ブロック${e.amount}`, points: e.amount * BLOCK_TO_POINTS }]
      return [judge(`${to}ブロック（${e.amountSource} 参照）`)]
    }
    case 'draw': return [{ text: `${e.amount}枚引く`, points: POINTS.draw * e.amount }]
    case 'gainEnergy': return [{ text: `エナジー+${e.amount}`, points: POINTS.energy * e.amount }]
    case 'buff':
    case 'debuff':
      // 状態変化は name/amount か、まとめた statusChanges のどちらか。1 つずつ別の部品にする。
      return (e.statusChanges ?? [{ name: e.name, amount: e.amount }]).map(c => statusPart(e, c))
    case 'setPhase': {
      const text = `位相を${PHASE_NAME[e.name] ?? e.name}に`
      return [e.name in POINTS.phase ? { text, points: POINTS.phase[e.name] } : judge(text)]
    }
    case 'invertPhase': return [{ text: '位相を反転', points: POINTS.invertPhase }]
    case 'heal': {
      const all = e.scope === 'all'
      return [{ text: `${all ? '味方全体の' : ''}HP${e.amount}回復`, points: POINTS.heal * e.amount * (all ? ALL_EFFECT_RATE : 1) }]
    }
    case 'addCard': {
      const n = e.amount ?? 1
      const pile = PILE_NAME[e.pile] ?? e.pile ?? ''
      if (!isCurse(e.cardRefId)) return [judge(`カード追加（${e.cardRefId ?? ''} を${pile}へ）`)]
      const text = `カース「${cardName(e.cardRefId)}」${n}枚を${pile}へ`
      return [{ text, points: (e.pile === 'hand' ? POINTS.curseToHand : POINTS.curseToPile) * n }]
    }
    case 'exhaustCard': {
      // 選んで除外だけ決まっている（ランダムは代償に近いが未決、全部は枚数が決まらない）。
      if (e.select === 'choose') return [{ text: `手札を選んで${e.amount}枚除外`, points: POINTS.exhaustChosen * e.amount }]
      return [judge(e.select === 'all' ? '手札を全て除外' : `手札をランダムに${e.amount}枚除外`)]
    }
    case 'discard':
      if (e.select === 'random') return [{ text: `ランダムに${e.amount}枚捨てる`, points: POINTS.discardRandom * e.amount }]
      return [judge(`選んで${e.amount}枚捨てる`)]
    case 'augmentCards': {
      const pile = PILE_NAME[e.pile] ?? e.pile ?? ''
      const filter = e.cardTypeFilter ? TYPE_NAME[e.cardTypeFilter] ?? e.cardTypeFilter : ''
      const which = e.select === 'all' ? `${pile}の${filter}全て` : `${pile}の${filter}${count}枚`
      if (e.effect) {
        // 効果刻印: 刻印する効果の点数 × 0.7（1 枚あたり）。amount が 2 以上なら、その回数ぶん刻印する。
        const inner = effectParts(e.effect)
        const times = Math.max(e.amount ?? 1, 1)
        const text = `${which}に効果刻印（${inner.map(p => p.text).join('・')}）${times > 1 ? '×' + times : ''}`
        if (e.select === 'all' || inner.some(p => p.judge)) return [judge(text)]
        return [{ text, points: inner.reduce((t, p) => t + p.points, 0) * POINTS.effectEngraveRate * count * times }]
      }
      const text = `${which}に${KEYWORD_NAME[e.name] ?? e.name}を刻印`
      // 「全て」は枚数が決まらないので数えない。
      if (e.select === 'all') return [judge(text)]
      return [{ text, points: POINTS.engrave * count }]
    }
    case 'recoverFromDiscard':
    case 'recoverFromExhaust': {
      const from = e.action === 'recoverFromDiscard' ? '捨札' : '除外'
      if (e.select !== 'choose') return [judge(`${from}から回収`)]
      return [{ text: `${from}から選んで${e.amount}枚回収`, points: POINTS[e.action] * e.amount }]
    }
    case 'modifyCardCost': {
      // 決まっているのは「手札 1 枚のコスト −1」。増やす・全部は数えない。
      if (e.amount < 0 && e.pile === 'hand' && e.select !== 'all')
        return [{ text: `手札${count}枚のコスト${e.amount}`, points: POINTS.costDown * -e.amount * count }]
      return [judge(`コスト変更${e.amount}`)]
    }
    case 'upgrade':
      // 手札全強化はレジェンダリー級として別扱い。
      if (e.select === 'all') return [judge('手札を全て強化')]
      return [{ text: `手札${count}枚を強化`, points: POINTS.upgradeOne * count }]
    default:
      return [judge(describeOther(e))]
  }
}

function statusPart(e, c) {
  const all = e.scope === 'all'
  if (e.action === 'buff') {
    // 味方 1 人に付ける時は、自身に付ける時と同じ点で数える。
    const target = all ? '味方全体に' : e.scope === 'single' ? '味方単体に' : '自身に'
    const text = target + (STATUS_NAME[c.name] ?? c.name) + c.amount
    return c.name in POINTS.buff ? { text, points: POINTS.buff[c.name] * c.amount * (all ? ALL_EFFECT_RATE : 1) } : judge(text)
  }
  const text = (all ? '敵全体に' : '') + (STATUS_NAME[c.name] ?? c.name) + c.amount
  if (!(c.name in POINTS.debuff)) return judge(text)
  return { text, points: POINTS.debuff[c.name] * c.amount * (all ? ALL_EFFECT_RATE : 1) }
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
    selfDamage: () => `自傷${e.amount}`,
    gainComboGauge: () => `ゲージ+${e.amount}`,
    summon: () => `召喚（${e.unitId}）`,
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
  // 強化で要判断の効果が増えるカードは、強化率が低く出る（その効果を数えていないため）。
  const upgradeJudge = !!upg && upg.extras.some(x => !normal.extras.includes(x))
  rows.push({
    id: card.id ?? id, name: card.displayName ?? card.name, overridden,
    pool: kinds.includes('Basic') ? '初期' : '報酬',
    cls: card.poolClass ?? '—', eligible: card.eligibleCharacterIds ?? [],
    rarity, type, cost, budget, normal, upg, deviation, upgradeRatio, upgradeJudge, effects: spec.effects ?? [],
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
