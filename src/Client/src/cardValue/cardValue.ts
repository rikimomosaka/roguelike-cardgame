// カードの査定（基準: docs/current-card-value-baseline.md）。
//
// ここが査定の計算の 1 か所だけの置き場。次の 2 つが同じ物を使う:
//   - 監査ツール `tools/card-value-audit.mjs`（一覧 docs/card-value-audit.md を作る）
//   - ゲームデータ管理画面のカードのプレビュー（`screens/dev/CardValuePanel.tsx`）
// 基準書の点数を変えたら、このファイルの表を直す（監査ツールと管理画面は自動でそろう）。
//
// 監査ツールは Node がこのファイルを直接読む（型を消すだけで動く書き方に限る）。
// だから、ここでは他のファイルを import しない・enum や namespace を使わない。

/** 査定する効果（カードの JSON のまま。編集途中の値も来るので、どの項目も無いことがある）。 */
export type CardValueEffect = {
  action?: string
  scope?: string
  side?: string
  amount?: number
  name?: string
  amountSource?: string | null
  amountScalePercent?: number | null
  maxComboMin?: number | null
  comboMin?: number | null
  trigger?: string | null
  condition?: { type?: string; name?: string; value?: number } | null
  statusChanges?: { name: string; amount: number }[] | null
  cardRefId?: string | null
  pile?: string | null
  select?: string | null
  cardCount?: number | null
  cardTypeFilter?: string | null
  unitId?: string | null
  effect?: CardValueEffect | null
}

/** カードの 1 つの版（`versions[].spec`）。 */
export type CardValueSpec = {
  rarity?: number
  cardType?: string
  cost?: number | null
  upgradedCost?: number | null
  effects?: CardValueEffect[] | null
  upgradedEffects?: CardValueEffect[] | null
  keywords?: string[] | null
  upgradedKeywords?: string[] | null
  abilities?: { type: string }[] | null
  upgradedAbilities?: { type: string }[] | null
}

/** ほかのカードを調べる口（カースを加える効果の査定に使う）。 */
export type CardValueLookup = {
  isCurse(cardId: string): boolean
  cardName(cardId: string): string
}

/** 査定の部品 1 つ。 */
export type CardValuePart = {
  /** 効果の名前と数値（例: 「ブロック3」「乗勢3: 自身に残光1」）。 */
  text: string
  /** 点数（要判断の部品は 0）。 */
  points: number
  /** 率が掛かる時の計算の途中（例: 「8×0.5」）。掛からない時は無い。 */
  formula?: string
  /** 査定表に無い効果（点数に入れない）。 */
  judge?: boolean
}

export type CardValueAssessment = {
  points: number
  parts: CardValuePart[]
  /** 要判断の効果の名前。 */
  extras: string[]
}

/** 1 枚（通常か強化後のどちらか）の査定。 */
export type CardValuation = CardValueAssessment & {
  cost: number | null
  /** 予算。コストの無いカードは null。 */
  budget: number | null
  /** 点数 ÷ 予算 − 1。予算が無い・アーツ（別査定）は null。 */
  deviation: number | null
  isArts: boolean
}

// ---- 基準 ----
export const ATK_PER_COST = 7          // 固定アタック 7×コスト
const BLOCK_TO_POINTS = 7 / 6          // ブロック 6 = 7 点
export const ZERO_COST_BUDGET = 4      // 0 コストの基準（固定アタック 4）
/** レア度の倍率。基本（0）はコモンと同じ。 */
export const RARITY_RATE: Record<number, number> = { 1: 1.0, 2: 1.25, 3: 1.5, 4: 1.75 }
export const RARITY_NAME: Record<number, string> = { 0: '基本', 1: 'コモン', 2: 'レア', 3: 'エピック', 4: 'レジェンダリー' }
/** 強化率の基準（強化後の点数÷予算 が通常の何倍か）。 */
export const UPGRADE_RATIO_BASELINE = 1.25
const ALL_RATE = 0.75, RANDOM_RATE = 0.9
// 味方全体・敵全体へのバフ・デバフ・回復は単体の 2 倍（最大 4 人 + サモンで 8 体まで膨らむ前提）。
const ALL_EFFECT_RATE = 2
const MULTI_RATE = (n: number) => (n <= 1 ? 1 : n === 2 ? 0.9 : n === 3 ? 0.85 : 0.8)
// 効果の点数（基準書 §6。2026-12-13 改訂: 除外・喪失・ドロー）。ここに無い効果は「要判断」で、点数に入れない。
const POINTS = {
  energy: 7,
  // 喪失は 1 回きりになる損と、デッキが薄くなる得の差し引き。
  keyword: { wild: 2, superwild: 3, exhaust: -1, wait: 3, bipolar: 3 } as Record<string, number>,
  ability: { finisher: 0, contingency: 0, reprise: 5 } as Record<string, number>,
  // 自身・味方に付けるバフ（1 つあたり）。堅牢は 6 で 7 点。
  buff: {
    strength: 10, dexterity: 10, vigor: 4, steadfast: 3, fortify: 7 / 6,
    afterimage: 8, afterglow: 3, resonance: 4, insight: 2, cover: 2, resistance: 3, barrier: 5,
    comboCarryover: 3, regeneration: 4, healingLight: 17,
  } as Record<string, number>,
  // 敵に付けるデバフ（1 つあたり）。
  debuff: { marked: 4, vulnerable: 2, weak: 2, disruption: 3, poison: 1.5, virulentPoison: 3 } as Record<string, number>,
  phase: { calm: 1, motion: 2 } as Record<string, number>, invertPhase: 0,
  heal: 1,                       // HP 1 あたり
  curseToHand: 1, curseToPile: -2,
  sacrifice: -2,                 // 代償 N は −2×N。カースがないときに次の手を失うリスクを反映。
  // 除外はデッキを薄くする得がある（選べるなら得、全部は枚数によらず決まった点）。捨てるのは純粋な損。
  exhaustChosen: 1, exhaustAll: 2, discardRandom: -1, discardChosen: -0.5,
  engrave: 3, effectEngraveRate: 0.7,
  recoverFromDiscard: 4, recoverFromExhaust: 7, costDown: 5, upgradeOne: 3,
}
/** ドロー: 手札が増えること自体が強いので、枚数が増えるほど 1 枚が重い（1 枚 3・2 枚 7・3 枚 12、4 枚目からは 1 枚ごとに +5）。 */
const drawPoints = (count: number): number =>
  count <= 0 ? 0 : count === 1 ? 3 : count === 2 ? 7 : 12 + 5 * (count - 3)
/**
 * 代償ではない「手札をランダムに除外」の効果: 1 枚は大事なカードを失うおそれの分だけ −1、
 * 2 枚以上はデッキが薄くなる得と打ち消し合うと見て、1 枚あたり 0。
 */
const randomExhaustPoints = (count: number): number => (count === 1 ? -1 : 0)
// 乗勢 X の追加効果に掛ける率（X が大きいほど満たしにくい）。
const MOMENTUM_RATE = (x: number) => (x <= 2 ? 0.7 : x === 3 ? 0.5 : x === 4 ? 0.35 : 0.25)

export const CLASS_NAME: Record<string, string> = {
  Striker: 'ストライカー', Guardian: 'ガーディアン', Tactician: 'タクティシャン', Enhancer: 'エンハンサー', Universal: 'ユニバーサル',
}
export const TYPE_NAME: Record<string, string> = { Attack: 'アタック', Skill: 'スキル', Power: 'アーツ' }
const STATUS_NAME: Record<string, string> = {
  strength: '攻勢', dexterity: '守勢', vigor: '元気', afterimage: '残光', marked: '標的', vulnerable: '手薄', weak: '萎縮',
  poison: '毒', virulentPoison: '猛毒', barrier: 'バリア', regeneration: '再生', healingLight: '癒光', thorns: '棘', fortify: '堅牢',
  cover: '護衛', steadfast: '堅持', defensiveStance: '堅陣', omnistrike: '拡散', lifesteal: '吸血', reflect: '反射',
  afterglow: '余韻', resonance: '共鳴', insight: '洞察', resistance: '耐性', buffLock: '強化封じ', debuffWard: '弱体無効', comboCarryover: '連環',
  growth: '成長', haste: '加速', disruption: '攪乱', revive: '復活', execution: '執行', handCostReduction: '節制', continuity: '継続',
}
const KEYWORD_NAME: Record<string, string> = {
  keigyo: '軽業', wild: 'ワイルド', superwild: 'スーパーワイルド', exhaust: '喪失', wait: '待機', bipolar: '双究', innate: '初動', ethereal: '霧散',
}
const ABILITY_NAME: Record<string, string> = { finisher: '終撃', reprise: '再演', contingency: '伏策' }
const PHASE_NAME: Record<string, string> = { calm: '静', motion: '動', none: '解除' }
const PILE_NAME: Record<string, string> = { hand: '手札', draw: '山札', discard: '捨札', exhaust: '除外' }

// ---- 表示 ----
/** 点数の書き方（整数はそのまま、それ以外は小数 1 桁）。 */
export const formatPoints = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1))
/** ずれの書き方（+25% など。無ければ「—」）。 */
export const formatDeviation = (v: number | null): string =>
  v == null ? '—' : `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`
/** ずれの印: ±10% 以内は無し、±25% 以内は △、それ以上は ▲。 */
export const deviationMark = (v: number | null): '' | '△' | '▲' =>
  v == null ? '' : Math.abs(v) <= 0.1 ? '' : Math.abs(v) <= 0.25 ? '△' : '▲'
/** 部品 1 つを「効果名と数値 (点数)」にする。率が掛かる時は計算の途中も出す（例: 「… (8×0.5 = 4)」）。 */
export const formatPart = (part: CardValuePart): string =>
  `${part.text} (${part.formula ? `${part.formula} = ` : ''}${formatPoints(part.points)})`

// ---- 査定 ----
const list = <T,>(value: T[] | null | undefined): T[] => (Array.isArray(value) ? value : [])
const effectList = (value: CardValueEffect[] | null | undefined): CardValueEffect[] =>
  list(value).filter(effect => typeof effect === 'object' && effect !== null)

/** 予算: コスト×7（0 コストは 4）× レア度。コストの無いカードは null。 */
export function cardBudget(cost: number | null | undefined, rarity: number | undefined): number | null {
  if (cost == null) return null
  return (cost === 0 ? ZERO_COST_BUDGET : ATK_PER_COST * cost) * (RARITY_RATE[rarity ?? 1] ?? 1)
}

/** カードの 1 つの版を、通常か強化後のどちらかで査定する（点数・内訳・予算・ずれ）。 */
export function valueCard(spec: CardValueSpec, upgraded: boolean, lookup: CardValueLookup): CardValuation {
  const assessment = assessCardSpec(spec, upgraded, lookup)
  const cost = (upgraded ? spec.upgradedCost : null) ?? spec.cost ?? null
  const budget = cardBudget(cost, spec.rarity)
  const isArts = spec.cardType === 'Power'
  const deviation = budget && !isArts ? assessment.points / budget - 1 : null
  return { ...assessment, cost, budget, deviation, isArts }
}

/**
 * 強化率: 強化後の点数÷予算 を通常の点数÷予算 で割った値（基準は UPGRADE_RATIO_BASELINE）。
 * 予算が無い・通常の点数が 0 以下の時は null。
 */
export function upgradeRatio(normal: CardValuation, upgraded: CardValuation): number | null {
  if (!normal.budget || !upgraded.budget || !(normal.points > 0)) return null
  return (upgraded.points / upgraded.budget) / (normal.points / normal.budget)
}

/** 効果・キーワード・固有能力を部品に分けて点数を付ける。 */
export function assessCardSpec(spec: CardValueSpec, upgraded: boolean, lookup: CardValueLookup): CardValueAssessment {
  const effects = effectList((upgraded ? spec.upgradedEffects : null) ?? spec.effects)
  // 強化版のキーワード・能力は通常版と独立（書いていなければ「なし」。CardDefinition と同じ）。
  const keywords = list(upgraded ? spec.upgradedKeywords : spec.keywords)
  const abilities = list(upgraded ? spec.upgradedAbilities : spec.abilities)
  const parts: CardValuePart[] = []
  // 連続攻撃: 同じ対象範囲・同じ種類（固定/可変）・乗勢なしのアタックはまとめる。
  const groups = new Map<string, CardValueEffect[]>()
  for (const e of effects) {
    if (e.action !== 'attack' || e.maxComboMin || e.comboMin || e.condition || e.trigger) continue
    const variable = e.amountSource || 'fixed'
    const key = `${e.scope}|${variable}|${e.amountSource ? e.amountScalePercent ?? 100 : e.amount}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  const counted = new Set<CardValueEffect>()
  for (const group of groups.values()) {
    group.forEach(x => counted.add(x))
    parts.push(attackPart(group[0], group.length))
  }
  for (const e of effects) {
    if (counted.has(e)) continue
    const momentum = e.maxComboMin ?? e.comboMin
    for (const part of effectParts(e, lookup)) {
      if (momentum) {
        const rate = MOMENTUM_RATE(momentum)
        if (!part.judge) part.formula = `${part.formula ? `(${part.formula})` : formatPoints(part.points)}×${rate}`
        part.text = `乗勢${momentum}: ${part.text}`
        part.points *= rate
      }
      if (e.condition) part.text = '条件付き ' + part.text
      // 使った時以外に起きる効果（毎ターン開始時など）は、何回起きるかで値が変わるので数えない。
      if (e.trigger && e.trigger !== 'OnPlayCard') { part.text = `[${e.trigger}] ${part.text}`; part.judge = true }
      parts.push(part)
    }
  }
  const sacrifice = keywords.filter(k => k === 'sacrifice').length
  if (sacrifice) parts.push({ text: `代償${sacrifice}`, points: POINTS.sacrifice * sacrifice })
  // 1ドロー3点に、使用後の+1を差し引いた軽減の見込みを足す。0コストでも再使用時の加算を相殺できる。
  if (keywords.includes('keigyo')) {
    const cost = (upgraded ? spec.upgradedCost : null) ?? spec.cost
    parts.push({ text: '軽業', points: cost === 0 ? 5 : 7 })
  }
  for (const k of keywords) {
    if (k === 'sacrifice' || k === 'keigyo') continue
    if (k in POINTS.keyword) parts.push({ text: KEYWORD_NAME[k], points: POINTS.keyword[k] })
    else parts.push({ text: `キーワード ${KEYWORD_NAME[k] ?? k}`, points: 0, judge: true })
  }
  for (const a of abilities) {
    const name = ABILITY_NAME[a.type] ?? a.type
    if (a.type in POINTS.ability) parts.push({ text: name, points: POINTS.ability[a.type] })
    else parts.push({ text: name, points: 0, judge: true })
  }
  // 要判断の効果は点数に入れない。
  const extras: string[] = []
  for (const p of parts) if (p.judge) { p.points = 0; delete p.formula; extras.push(p.text) }
  const points = parts.reduce((s, p) => s + p.points, 0)
  return { points, parts, extras }
}

function reference(e: CardValueEffect): string {
  const sources: Record<string, string> = {
    backpackPotionCount: '薬の本数', backpackOccupiedCells: '占有マス数', backpackFreeCells: '空きマス数',
    comboCount: '現在コンボ', selfBlock: '自身のブロック', selfHpLost: '自身の失ったHP',
  }
  const source = e.amountSource ?? ''
  return source in sources ? sources[source] + '×' + (e.amountScalePercent ?? 100) / 100 : source + ' 参照'
}

const judge = (text: string): CardValuePart => ({ text, points: 0, judge: true })

// 効果 1 つを査定の部品にする（乗勢・発動タイミングの補正は呼ぶ側で掛ける）。刻印する効果の査定にも使う。
function effectParts(e: CardValueEffect, lookup: CardValueLookup): CardValuePart[] {
  const amount = e.amount as number
  // 何枚に効くか。カードを選ぶ効果は amount が枚数。刻印とコスト変更だけ cardCount（無ければ 1 枚）で、
  // 刻印の amount は付ける数（双究は上限 1 なので何を書いても 1 つ）。エンジンと同じ読み方にする。
  const count = e.action === 'augmentCards' || e.action === 'modifyCardCost' ? e.cardCount ?? 1 : e.amount ?? 1
  switch (e.action) {
    case 'attack': return [attackPart(e, 1)]
    case 'block': {
      const to = e.scope === 'all' ? '味方全体に' : e.scope === 'single' ? '味方単体に' : ''
      if (e.amountSource === 'selfDefense') {
        const m = (e.amountScalePercent ?? 100) / 100
        return [{ text: `${to}ブロック 守備力×${m}`, points: ATK_PER_COST * m, formula: `${ATK_PER_COST}×${m}` }]
      }
      if (!e.amountSource) return [{ text: `${to}ブロック${e.amount}`, points: amount * BLOCK_TO_POINTS }]
      return [judge(`${to}ブロック（${reference(e)}）`)]
    }
    case 'draw': return [{ text: `${e.amount}枚引く`, points: drawPoints(amount) }]
    case 'gainEnergy': return [{ text: `エナジー+${e.amount}`, points: POINTS.energy * amount }]
    case 'buff':
    case 'debuff':
      // 状態変化は name/amount か、まとめた statusChanges のどちらか。1 つずつ別の部品にする。
      return (e.statusChanges ?? [{ name: e.name as string, amount }]).map(c => statusPart(e, c))
    case 'setPhase': {
      const name = e.name as string
      const text = `位相を${PHASE_NAME[name] ?? name}に`
      return [name in POINTS.phase ? { text, points: POINTS.phase[name] } : judge(text)]
    }
    case 'invertPhase': return [{ text: '位相を反転', points: POINTS.invertPhase }]
    case 'heal': {
      const all = e.scope === 'all'
      const part: CardValuePart = { text: `${all ? '味方全体の' : ''}HP${e.amount}回復`, points: POINTS.heal * amount * (all ? ALL_EFFECT_RATE : 1) }
      if (all) part.formula = `${formatPoints(POINTS.heal * amount)}×${ALL_EFFECT_RATE}`
      return [part]
    }
    case 'addCard': {
      const n = e.amount ?? 1
      const pile = PILE_NAME[e.pile ?? ''] ?? e.pile ?? ''
      if (!e.cardRefId || !lookup.isCurse(e.cardRefId)) return [judge(`カード追加（${e.cardRefId ?? ''} を${pile}へ）`)]
      const text = `カース「${lookup.cardName(e.cardRefId)}」${n}枚を${pile}へ`
      return [{ text, points: (e.pile === 'hand' ? POINTS.curseToHand : POINTS.curseToPile) * n }]
    }
    case 'exhaustCard': {
      if (e.select === 'choose') return [{ text: `手札を選んで${e.amount}枚除外`, points: POINTS.exhaustChosen * amount }]
      // 全部は、手札の枚数がその時々で変わるので、効果そのものに決まった点を付ける。
      if (e.select === 'all') return [{ text: '手札を全て除外', points: POINTS.exhaustAll }]
      return [{ text: `手札をランダムに${e.amount}枚除外`, points: randomExhaustPoints(amount) }]
    }
    case 'discard':
      if (e.select === 'random') return [{ text: `ランダムに${e.amount}枚捨てる`, points: POINTS.discardRandom * amount }]
      return [{ text: `選んで${e.amount}枚捨てる`, points: POINTS.discardChosen * amount }]
    case 'augmentCards': {
      const pile = PILE_NAME[e.pile ?? ''] ?? e.pile ?? ''
      const filter = e.cardTypeFilter ? TYPE_NAME[e.cardTypeFilter] ?? e.cardTypeFilter : ''
      const which = e.select === 'all' ? `${pile}の${filter}全て` : `${pile}の${filter}${count}枚`
      if (e.effect) {
        // 効果刻印: 刻印する効果の点数 × 0.7（1 枚あたり）。amount が 2 以上なら、その回数ぶん刻印する。
        const inner = effectParts(e.effect, lookup)
        const times = Math.max(e.amount ?? 1, 1)
        const text = `${which}に効果刻印（${inner.map(p => p.text).join('・')}）${times > 1 ? '×' + times : ''}`
        if (e.select === 'all' || inner.some(p => p.judge)) return [judge(text)]
        const innerPoints = inner.reduce((t, p) => t + p.points, 0)
        return [{
          text,
          points: innerPoints * POINTS.effectEngraveRate * count * times,
          formula: `${formatPoints(innerPoints)}×${POINTS.effectEngraveRate}${count > 1 ? `×${count}` : ''}${times > 1 ? `×${times}` : ''}`,
        }]
      }
      const keyword = e.name as string
      const text = `${which}に${KEYWORD_NAME[keyword] ?? keyword}を刻印`
      // 「全て」は枚数が決まらないので数えない。
      if (e.select === 'all') return [judge(text)]
      return [{ text, points: POINTS.engrave * count }]
    }
    case 'recoverFromDiscard':
    case 'recoverFromExhaust': {
      const from = e.action === 'recoverFromDiscard' ? '捨札' : '除外'
      if (e.select !== 'choose') return [judge(`${from}から回収`)]
      return [{ text: `${from}から選んで${e.amount}枚回収`, points: POINTS[e.action] * amount }]
    }
    case 'modifyCardCost': {
      // 決まっているのは「手札 1 枚のコスト −1」。増やす・全部は数えない。
      if (amount < 0 && e.pile === 'hand' && e.select !== 'all')
        return [{ text: `手札${count}枚のコスト${e.amount}`, points: POINTS.costDown * -amount * count }]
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

function statusPart(e: CardValueEffect, c: { name: string; amount: number }): CardValuePart {
  const all = e.scope === 'all'
  const table = e.action === 'buff' ? POINTS.buff : POINTS.debuff
  // 味方 1 人に付ける時は、自身に付ける時と同じ点で数える。
  const target = e.action === 'buff'
    ? (all ? '味方全体に' : e.scope === 'single' ? '味方単体に' : '自身に')
    : (all ? '敵全体に' : '')
  const text = target + (STATUS_NAME[c.name] ?? c.name) + c.amount
  if (!(c.name in table)) return judge(text)
  const single = table[c.name] * c.amount
  if (!all) return { text, points: single }
  return { text, points: single * ALL_EFFECT_RATE, formula: `${formatPoints(single)}×${ALL_EFFECT_RATE}` }
}

function attackPart(e: CardValueEffect, n: number): CardValuePart {
  const scopeRate = e.scope === 'all' ? ALL_RATE : e.scope === 'random' ? RANDOM_RATE : 1
  const scopeText = e.scope === 'all' ? '全体' : e.scope === 'random' ? 'ランダム' : '単体'
  const hits = n > 1 ? `×${n}` : ''
  // 率が掛かる所（対象範囲・連続攻撃）を計算の途中として残す。
  const rates = `${hits}${scopeRate !== 1 ? `÷${scopeRate}` : ''}${n > 1 ? `÷${MULTI_RATE(n)}` : ''}`
  if (e.amountSource === 'selfAttack') {
    const m = (e.amountScalePercent ?? 100) / 100
    return {
      text: `${scopeText} 攻撃力×${m}${hits}`,
      points: ATK_PER_COST * m * n / scopeRate / MULTI_RATE(n),
      formula: `${ATK_PER_COST}×${m}${rates}`,
    }
  }
  if (e.amountSource) return { text: `${scopeText}（${reference(e)}）${hits}`, points: 0, judge: true }
  const part: CardValuePart = { text: `${scopeText}${e.amount}${hits}`, points: (e.amount as number) * n / scopeRate / MULTI_RATE(n) }
  if (rates) part.formula = `${e.amount}${rates}`
  return part
}

function describeOther(e: CardValueEffect): string {
  switch (e.action) {
    case 'nextAttackBlock': return '次のアタックへの備え' + e.amount
    case 'brewItem': return '調合 ' + e.cardRefId + '×' + e.amount
    case 'searchContingency': return '山札から伏策を1枚手札へ'
    case 'dispelDebuff': return 'デバフ全解除'
    case 'gatherMarks': return '標的を集める'
    case 'selfDamage': return `自傷${e.amount}`
    case 'gainComboGauge': return `ゲージ+${e.amount}`
    case 'summon': return `召喚（${e.unitId}）`
    case 'saveComboAttacks': return 'コンボ中のアタックを保存'
    case 'resetCombo': return '現在コンボを0に'
    default: return String(e.action)
  }
}
