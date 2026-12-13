// ゲームデータ管理画面: カードの査定（点数 / 予算・ずれ・内訳）。
// 計算は監査ツール（tools/card-value-audit.mjs）と同じ `cardValue/cardValue.ts` を使う。
// 編集中の文書をそのまま査定するので、数値を変えた時・保存した時にすぐ追随する。
import type { DevContentSummary } from '../../api/devContent'
import {
  ATK_PER_COST, RARITY_NAME, RARITY_RATE, UPGRADE_RATIO_BASELINE, ZERO_COST_BUDGET,
  deviationMark, formatDeviation, formatPart, formatPoints, upgradeRatio, valueCard,
  type CardValuation, type CardValueLookup, type CardValueSpec,
} from '../../cardValue/cardValue.ts'

type Props = {
  /** 使用中のバージョンの中身（`versions[].spec`）。 */
  spec: Record<string, unknown>
  /** カードの用途（`poolKinds`）。空のカード（敵・カースなど）は査定しない。 */
  poolKinds: unknown
  /** カードの一覧（カースを加える効果の査定に、種別と名前を使う）。 */
  cards: DevContentSummary[] | undefined
}

/** CardDefinition.IsUpgradable と同じ見方。 */
const UPGRADE_FIELDS = ['upgradedCost', 'upgradedEffects', 'upgradedKeywords', 'upgradedUsesPerTurn', 'upgradedAbilities']

export function CardValuePanel({ spec, poolKinds, cards }: Props) {
  if (!Array.isArray(poolKinds) || poolKinds.length === 0) {
    return (
      <section className="card-value" aria-label="査定">
        <h4>査定</h4>
        <p className="card-value__note">入手プールの外のカード（敵の行動・カースなど）は査定の対象外です。</p>
      </section>
    )
  }

  const lookup: CardValueLookup = {
    isCurse: id => cards?.find(card => card.id === id)?.cardType === 'Curse',
    cardName: id => cards?.find(card => card.id === id)?.name ?? id,
  }
  const upgradable = UPGRADE_FIELDS.some(field => spec[field] !== null && spec[field] !== undefined)
  const normal = tryValue(spec, false, lookup)
  const upgraded = upgradable ? tryValue(spec, true, lookup) : null
  const ratio = normal && upgraded ? upgradeRatio(normal, upgraded) : null

  return (
    <section className="card-value" aria-label="査定">
      <h4>査定 <small>1 エナジー = アタック 7 = ブロック 6</small></h4>
      <ValueBlock testId="card-value-normal" label="通常" value={normal} rarity={number(spec.rarity)} />
      {upgradable && (
        <ValueBlock testId="card-value-upgraded" label="強化後" value={upgraded} rarity={number(spec.rarity)} ratio={ratio} upgraded />
      )}
    </section>
  )
}

function ValueBlock({ testId, label, value, rarity, ratio, upgraded = false }: {
  testId: string
  label: string
  value: CardValuation | null
  rarity: number
  ratio?: number | null
  /** 強化後の査定。予算は強化前と同じ出し方なので超えるのが普通で、ずれに印を付けない（強化率で見る）。 */
  upgraded?: boolean
}) {
  if (!value) {
    return (
      <div className="card-value__block" data-testid={testId}>
        <strong>{label}</strong>
        <p className="card-value__note">入力の途中なので、まだ査定できません。</p>
      </div>
    )
  }
  const priced = value.parts.filter(part => !part.judge)
  const mark = upgraded ? '' : deviationMark(value.deviation)
  const tone = upgraded ? 'plain' : mark === '' ? 'ok' : (value.deviation ?? 0) > 0 ? 'over' : 'under'
  return (
    <div className="card-value__block" data-testid={testId}>
      <strong>{label}</strong>
      <p className="card-value__total">
        <b>{`${formatPoints(value.points)} / ${value.budget == null ? '—' : formatPoints(value.budget)}点`}</b>
        {value.deviation != null && (
          <span
            className={`card-value__deviation card-value__deviation--${tone}`}
            title={upgraded ? '点数 ÷ 予算 − 1。強化後は強化率で見ます' : '点数 ÷ 予算 − 1。±10% 以内は印なし、±25% 以内は △、それ以上は ▲'}
          >
            <span>{formatDeviation(value.deviation)}</span>{mark && <i>{mark}</i>}
          </span>
        )}
        {value.extras.length > 0 && <em>数えられた分だけ</em>}
      </p>
      {value.isArts && <p className="card-value__note">アーツは別査定（ずれは出しません）</p>}
      <p className="card-value__budget">{budgetText(value, rarity)}</p>
      <p className="card-value__parts">{`内訳: ${priced.length > 0 ? priced.map(formatPart).join(' + ') : '点数の付く効果なし'}`}</p>
      {value.extras.length > 0 && (
        <p className="card-value__judge">
          <span>{`要判断: ${value.extras.join('、')}`}</span>
          <small>査定表に無い効果なので、点数に入れていません。上の点数とずれは、数えられた分だけの値です。</small>
        </p>
      )}
      {ratio != null && (
        <p className="card-value__ratio">
          <span>{`強化率 ×${ratio.toFixed(2)}（基準 ×${UPGRADE_RATIO_BASELINE}）`}</span>
          <small>強化後は予算を超えるのが普通なので、ずれではなく強化率（強化後の点数÷予算 が通常の何倍か）で見ます。</small>
        </p>
      )}
    </div>
  )
}

/** 予算の出し方（コスト×7、0 コストは 4。それにレア度の倍率）。 */
function budgetText(value: CardValuation, rarity: number): string {
  if (value.cost == null || value.budget == null) return '予算: コストが無いカードなので、予算はありません。'
  const base = value.cost === 0 ? ZERO_COST_BUDGET : ATK_PER_COST * value.cost
  return `予算: コスト${value.cost}（${base}）× ${RARITY_NAME[rarity] ?? `レア度${rarity}`}（×${RARITY_RATE[rarity] ?? 1}）`
}

/** 編集の途中（数が入っていない等）は null。 */
function tryValue(spec: Record<string, unknown>, upgraded: boolean, lookup: CardValueLookup): CardValuation | null {
  try {
    const value = valueCard(spec as CardValueSpec, upgraded, lookup)
    const numbers = [value.points, ...value.parts.map(part => part.points), ...(value.budget == null ? [] : [value.budget])]
    return numbers.every(Number.isFinite) ? value : null
  } catch {
    return null
  }
}

function number(value: unknown): number { return typeof value === 'number' ? value : Number(value ?? 0) }
