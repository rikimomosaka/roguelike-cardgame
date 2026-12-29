import { parseSummonCardId, type SummonCardCatalog } from '../api/summonCards'
import type { MotionLevel } from '../presentation/presentationSettings'

/** 運のよさ。0 = ふつう、3 = 最高。判明した時の演出の派手さを決める。 */
export type RevealLuck = 0 | 1 | 2 | 3

export type SummonRevealStep =
  | {
      kind: 'source'
      luck: RevealLuck
      name: string
      imageId: string
      isEnemy: boolean
      /** 敵の強さの段階の名前（召喚キャラは空）。 */
      tierLabel: string
    }
  | { kind: 'rarity'; luck: RevealLuck; rarity: number; label: string }
  | { kind: 'cost'; luck: RevealLuck; cost: number; baseCost: number }
  | { kind: 'bonus'; luck: RevealLuck; id: string; text: string }
  | { kind: 'noBonus'; luck: 0 }

const TIER_LABELS: Record<string, string> = {
  Normal: '通常',
  Elite: '強敵',
  Boss: 'ボス',
}
const TIER_LUCK: Record<string, RevealLuck> = { Normal: 0, Elite: 2, Boss: 3 }

/** Core の CardRarity（Common=1 … Legendary=4）。 */
export const REVEAL_RARITY_LABELS: Record<number, string> = {
  1: 'コモン',
  2: 'レア',
  3: 'エピック',
  4: 'レジェンダリー',
}

function clampLuck(value: number): RevealLuck {
  return Math.min(3, Math.max(0, Math.trunc(value))) as RevealLuck
}

/**
 * 落ちたサモンカードを、判明する順（誰が落としたか → レアリティ → コスト → 追加効果を上から）に分ける。
 * 落ちにくい強い敵・高いレアリティ・基本より下がったコスト・追加効果の数が、それぞれ運のよさになる。
 */
export function buildSummonReveal(id: string | null | undefined, meta: SummonCardCatalog): SummonRevealStep[] | null {
  const spec = parseSummonCardId(id)
  if (!spec) return null
  const source = meta.sources[spec.sourceId]
  if (!source) return null
  const tier = source.tier ?? ''
  // 基本コストが確率丸めのときは、減額前の最大値を演出の比較元にする。
  const baseCost = Math.ceil(source.baseCost ?? spec.cost)
  const steps: SummonRevealStep[] = [
    {
      kind: 'source',
      luck: TIER_LUCK[tier] ?? 0,
      name: source.name,
      imageId: source.imageId,
      isEnemy: source.isEnemy,
      tierLabel: TIER_LABELS[tier] ?? '',
    },
    {
      kind: 'rarity',
      luck: clampLuck(spec.rarity - 1),
      rarity: spec.rarity,
      label: REVEAL_RARITY_LABELS[spec.rarity] ?? 'コモン',
    },
    { kind: 'cost', luck: clampLuck(baseCost - spec.cost), cost: Math.max(0, spec.cost), baseCost },
  ]
  let count = 0
  for (const bonusId of spec.bonusIds) {
    const text = meta.bonuses[bonusId]
    if (!text) continue
    count++
    steps.push({ kind: 'bonus', luck: clampLuck(count), id: bonusId, text })
  }
  if (count === 0) steps.push({ kind: 'noBonus', luck: 0 })
  return steps
}

/**
 * 演出の 1 拍。row の行を回して step に決める。promotion は「昇格」（一度出した結果を、もっとよい本当の結果へ書き換える拍）。
 */
export type RevealBeat = { row: number; step: SummonRevealStep; promotion: boolean }

/** 昇格の演出（いったん低い結果を見せてから、本当の結果へ書き換える）が出る確率。 */
export const PROMOTION_CHANCE = 0.3

/**
 * 演出の拍の並び。30% で昇格の演出になる: まず本当より低いレアリティを見せ、全部が出た後に本当の結果へ書き換える。
 * 昇格は必ずレアリティが上がる（これ以上低く見せられないカード = コモンと、その敵が落とせる一番下のレアリティは昇格しない）。
 * レアリティだけが上がってほかが何も変わらない昇格は出さない（コストが基本のままで追加効果も無いカードは昇格しない）。
 * レアリティに合わせて、下がっているコストは基本コストで見せ、追加効果は 1 つ以上隠す（見せているレアリティで付かない物は必ず隠す）。
 * 見せる結果は、その抽選であり得る物だけ。追加効果の中身は偽らない（後ろの物を隠すだけ）。
 * 書き換えは レアリティ → コスト → 追加効果 の順。
 */
export function buildRevealBeats(
  id: string | null | undefined,
  meta: SummonCardCatalog,
  rng: () => number = Math.random,
): RevealBeat[] | null {
  const truth = buildSummonReveal(id, meta)
  const spec = parseSummonCardId(id)
  if (!truth || !spec) return null
  const [sourceStep, rarityStep, costStep] = truth
  const bonusSteps = truth.filter(step => step.kind === 'bonus')
  if (rarityStep.kind !== 'rarity' || costStep.kind !== 'cost') return null

  const pick = (count: number) => Math.min(count - 1, Math.floor(rng() * count))
  const minRarity = Math.max(1, meta.sources[spec.sourceId]?.minRarity ?? 1)
  // レアリティのほかに良くなる所（下がったコスト・追加効果）が無いカードは昇格しない（色が変わるだけの昇格は出さない）。
  const hasMoreToGain = costStep.cost < costStep.baseCost || bonusSteps.length > 0
  const promote = rng() < PROMOTION_CHANCE && rarityStep.rarity > minRarity && hasMoreToGain

  let shownRarity = rarityStep.rarity
  let shownCost = costStep.cost
  let shownBonuses = bonusSteps.length
  if (promote) {
    shownRarity = minRarity + pick(rarityStep.rarity - minRarity)
    shownCost = Math.max(costStep.cost, costStep.baseCost)
    // 見せているレアリティで付き得る追加効果だけ（上から続く分）。全部付き得る時も、1 つは隠しておく。
    const maxCount = meta.maxBonusCountByRarity?.[shownRarity] ?? bonusSteps.length
    let allowed = 0
    while (
      allowed < bonusSteps.length && allowed < maxCount
      && (meta.bonusMinRarity?.[bonusSteps[allowed].id] ?? 1) <= shownRarity
    ) allowed++
    shownBonuses = allowed === bonusSteps.length && allowed > 0 ? pick(allowed) : allowed
  }

  const beats: RevealBeat[] = [
    { row: 0, step: sourceStep, promotion: false },
    {
      row: 1,
      step: shownRarity === rarityStep.rarity ? rarityStep : {
        kind: 'rarity', luck: clampLuck(shownRarity - 1), rarity: shownRarity, label: REVEAL_RARITY_LABELS[shownRarity] ?? 'コモン',
      },
      promotion: false,
    },
    {
      row: 2,
      step: shownCost === costStep.cost ? costStep : { ...costStep, cost: shownCost, luck: clampLuck(costStep.baseCost - shownCost) },
      promotion: false,
    },
  ]
  for (let i = 0; i < shownBonuses; i++) beats.push({ row: 3 + i, step: bonusSteps[i], promotion: false })
  if (shownBonuses === 0) beats.push({ row: 3, step: { kind: 'noBonus', luck: 0 }, promotion: false })
  // 昇格: 嘘をついた項目を、本当の結果へ。
  if (shownRarity !== rarityStep.rarity) beats.push({ row: 1, step: rarityStep, promotion: true })
  if (shownCost !== costStep.cost) beats.push({ row: 2, step: costStep, promotion: true })
  for (let i = shownBonuses; i < bonusSteps.length; i++) beats.push({ row: 3 + i, step: bonusSteps[i], promotion: true })
  return beats
}

/** 先頭から count 拍が済んだ時に、並んでいる行（昇格で書き換わった行は新しい方）。 */
export function revealRowsAfter(beats: readonly RevealBeat[], count: number): SummonRevealStep[] {
  const rows: SummonRevealStep[] = []
  for (let i = 0; i < Math.min(count, beats.length); i++) rows[beats[i].row] = beats[i].step
  return rows
}

/** 昇格の合図（カードが光って「まだ終わっていない」と分かる）を見せる長さ。 */
export function promotionCueMs(motion: MotionLevel): number {
  if (motion === 'off') return 0
  if (motion === 'reduced') return 200
  return 940
}

/** 全部が出そろったように見せてから、昇格の合図が入るまでの間。 */
export function promotionPauseMs(motion: MotionLevel): number {
  if (motion === 'off') return 0
  if (motion === 'reduced') return 150
  return 460
}

/**
 * 行からカードへ飛ぶ物。ふつうは決まった字がそのまま飛ぶ。
 * レアリティだけは字ではなく色の玉が名前へ飛び、着いた時に名前がその色になる（コモンは白 → 白で変わらない）。
 */
export type RevealFlyToken = { kind: 'text' } | { kind: 'orb'; rarity: number }
export function flyTokenOf(step: SummonRevealStep): RevealFlyToken {
  return step.kind === 'rarity' ? { kind: 'orb', rarity: step.rarity } : { kind: 'text' }
}

/** ここまでに判明した分の、運のよさの合計（場の熱さ）。 */
export function revealHeat(steps: readonly SummonRevealStep[], shown: number): number {
  let total = 0
  for (let i = 0; i < Math.min(shown, steps.length); i++) total += steps[i].luck
  return total
}

/** 1 つの項目が決まるまでの長さ。運がよい結果ほど長くためる。動きを切っている時は待たない。 */
export function rollDurationMs(luck: RevealLuck, motion: MotionLevel): number {
  if (motion === 'off') return 0
  if (motion === 'reduced') return 300
  return 880 + luck * 280
}

/** 決まった結果が、行からカードのその部分へ飛んで入るまでの長さ。 */
export function applyDelayMs(motion: MotionLevel): number {
  if (motion === 'off') return 0
  if (motion === 'reduced') return 150
  return 650
}

/** カードに入った部分を光らせて見せてから、次の項目を回し始めるまでの間。 */
export function holdAfterApplyMs(motion: MotionLevel): number {
  if (motion === 'off') return 0
  if (motion === 'reduced') return 150
  return 260
}

/** 既に公開した拍と進行中の項目だけを使う。昇格前に最終レアリティや追加効果の数を明かさない。 */
export const REVEAL_STAGES = ['source', 'rarity', 'cost', 'bonus'] as const

export function revealStage(kind: SummonRevealStep['kind']): number {
  return REVEAL_STAGES.indexOf(kind === 'noBonus' ? 'bonus' : kind)
}

/** 次の表示までの長さ。行の進行表示と自動送りは同じ時刻に合わせる。 */
export function revealWaitMs(
  motion: MotionLevel, rolling: RevealBeat | null, first: boolean, promotionCue: boolean, flying: boolean,
): number {
  if (flying) return applyDelayMs(motion)
  if (!rolling) return holdAfterApplyMs(motion) + promotionPauseMs(motion)
  const lead = first ? (motion === 'full' ? 340 : 0)
    : promotionCue ? promotionCueMs(motion) : holdAfterApplyMs(motion)
  return lead + rollDurationMs(rolling.step.luck, motion)
}

/** カードのどの部分が決まったか（光らせる所。先頭が、結果が飛んで行く先）。 */
export type RevealCardPart = 'art' | 'name' | 'cost' | 'desc'
export const REVEAL_CARD_PARTS: Record<SummonRevealStep['kind'], readonly RevealCardPart[]> = {
  // 落とした敵 = 絵・白い名前・文の 1 行目／レアリティ = 名前の色と絵の背景／コスト = 数字／追加効果 = 文の続きの行。
  source: ['art', 'name', 'desc'],
  rarity: ['name', 'art'],
  cost: ['cost'],
  bonus: ['desc'],
  noBonus: ['desc'],
}
