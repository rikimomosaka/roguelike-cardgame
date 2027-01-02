import { UpgradeBadge } from './UpgradeBadge'
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { statusIcon } from '../presentation/assets'
import { readStatRef, useCardStats, type CardStatValues } from './CardStatRefs'
import { REAGENT_TOKEN, REAGENT_WORD } from './reagents'
import { useCardConditions } from './cardConditions'
import { faceLines, lineLooks, shortText, type LineLook } from './cardLines'
import './CardDesc.css'

// Why: キーワード ID → 日本語表示名 + 説明文。Core 側 CardKeywords 辞書と同期。
//   tooltip の二段目で定義 popup を出すために description も保持。
// Shared immutable description data is intentionally colocated with its renderer.
// eslint-disable-next-line react-refresh/only-export-components
export const KEYWORD_DEFS: Record<string, { name: string; desc: string }> = {
  battleOnly: { name: '戦闘中', desc: '戦闘中のみ使用できる。' },
  // 表示名は「調合品」（2026-12-27 に 調合 から改名）。ID は brewed のまま。「調合する」は、効果で薬を手に入れる動作の方を指す。
  brewed: { name: '調合品', desc: '戦闘終了後に消滅する。' },
  backpackPotionCount: { name: '薬の本数', desc: '自分のバックパックに置いた薬の数。持ち込んだ薬と調合品を数え、収納カード・1マス品・廃棄欄の品は数えない。' },
  backpackOccupiedCells: { name: '占有マス数', desc: '自分のバックパックで品が覆うマスの合計。薬以外の品も数える。' },
  backpackFreeCells: { name: '空きマス数', desc: '自分のバックパックの全マスから占有マス数を引いた数。拡張した分も含む。' },
  nextAttackBlock: { name: '次のアタックへの備え', desc: 'このターン、次に直接受けるアタックに足りない分だけブロックを補う。上限は加算し、一撃で消える。かばう・護衛では使わない。' },
  consumable: { name: '消耗', desc: 'バトル終了時に消滅する。' },
  bipolar: {
    name: '双究',
    // X は表示する双究の数に置き換える（keywordDesc）。
    desc: '位相が[P:calm]の時、手札にある限り、次のターンに持ち越される。\n位相が[P:motion]の時、発動時にエナジーを+[N:X]する。',
  },
  // 表示名は「刻印」（2026-11-28 に エンハンス から改名）。ID は enhance のまま。
  keigyo: { name: '軽業', desc: 'このカードのコスト−X（Xはこの戦闘中、自身がジャストガードした回数）。1枚引く。この戦闘中、このカードのコスト+1。' },
  storeCharge: { name: '蓄電', desc: 'このカードが手札に加わるたび、自身の[K:electricity]+1。' },
  enhance: {
    name: '刻印',
    // 2026-12-31: 「発動後に」から変更。蓄電は引いた時に働くので、引いただけでは消えない事が分かる文にした（動きは前から同じ）。
    desc: '【 】内の効果をカードに付与する。刻印した効果は、そのカードを使用すると消滅する。',
  },
  // 登場時行動として使ったカードの説明の一行目に付く（サーバーが付ける）。
  opening: {
    name: '登場時行動',
    desc: '山札に含まれず、バトル開始時にコストを支払わず自動的に実行される。使用後は消滅する。',
  },
  permanent: {
    name: '固着',
    desc: 'ランの間、デッキから削除・変化されない。',
  },
  invert: {
    name: '反転',
    desc: '位相を持つ場合、対となる位相に変更する。',
  },
  wild: {
    name: 'ワイルド',
    desc: 'このカード及び次に使うカードではコンボが途切れない。このコンボ中、以降のワイルドを無効にする。',
  },
  superwild: {
    name: 'スーパーワイルド',
    desc: 'このカード及び次に使うカードではコンボが途切れない。',
  },
  wait: {
    name: '待機',
    desc: '手札にある限り、次のターンに持ち越される。',
  },
  exhaust: {
    name: '喪失',
    desc: 'このカードを除外する。',
  },
  // 2026-12-08〜。
  innate: {
    name: '初動',
    desc: '戦闘開始時、最初の手札に加わる。',
  },
  ethereal: {
    name: '霧散',
    desc: 'ターン終了時に手札にあると除外される。',
  },
  contingency: {
    name: '伏策',
    desc: '使用時は効果が実行されず、発動待ちとして除外する。伏策条件を満たした時に効果を実行し、捨札へ移動する。',
  },
  momentum: {
    name: '乗勢',
    desc: '効果の実行時、自身のこのターンの最大コンボがX以上であれば適用される。',
  },
  finisher: {
    name: '終撃',
    desc: '効果の適用後、ゲージ+1し、現在コンボを0にする。',
  },
  sacrifice: {
    name: '代償',
    // X は代償の数（代償2 なら 2）。数が無ければ 1。
    desc: '手札のカードをランダムに[N:X]枚除外する。カースがあればカースから除外する。',
  },
  reprise: {
    name: '再演',
    desc: '再演条件を満たし、この戦闘中に最後に効果の解決を完了した自身のカード1枚の効果を再実行する。',
  },
  // M6.7: summon action から keyword 化。色は status と同じオレンジ系 (CSS 上書き)。
  summon: {
    name: '召喚',
    desc: '指定されたユニットを味方として呼び出す。',
  },
  // 2026-12-31〜（虚飾の廃都）。
  condition: {
    name: '条件',
    desc: '満たしていない時、このカードは使用できない。条件そのものは何も消費しない。',
  },
  discharge: {
    name: '放電',
    desc: '自身の[K:electricity]がX以上なら発動する効果。効果を実行後、[K:electricity]をX減少する。',
  },
  // 帯電はバフでもデバフでもない数。状態（STATUS_DEFS）には入れない（状態の印の列・状態の一覧に出さない）。
  electricity: {
    name: '帯電',
    desc: electricityDescription(1),
  },
  purge: {
    name: '全解除',
    desc: 'バフ全解除はバフを、デバフ全解除はデバフを、1つではなく全て消滅させる。[K:electricity]・ブロック・位相には効かない。',
  },
}

/** 図鑑など持ち主がいない場面では帯電1を例にする。戦闘中は0もそのまま表示する。 */
// eslint-disable-next-line react-refresh/only-export-components
export function electricityDescription(charge: number): string {
  return `現在の帯電は[N:${charge}]。[K:storeCharge]で増加し、[K:discharge]で減少する。`
}

/** 場の札・用語・記録で共通の説明。 */
// eslint-disable-next-line react-refresh/only-export-components
export const FIELD_DEFS = {
  thunderstorm: {
    name: '雷雨',
    desc: 'ターン開始時、全体に[K:electricity]+1。ターン終了時、全体にXダメージ(Xはそれぞれの[K:electricity]の数)。',
  },
  searchlight: {
    name: 'サーチライト',
    desc: '奇数ターンの開始時、HPが最も多い敵全てに[S:marked]+1。偶数ターンの開始時、HPが最も多い味方全てに[S:marked]+1。',
  },
} as const satisfies Record<string, { name: string; desc: string }>

// Why: status ID → 日本語名 + 効果説明。tooltip 二段目で定義 popup 表示用。
//   Core 側 (CardTextFormatter.JpStatusName / Server meta endpoint) と同期。
// eslint-disable-next-line react-refresh/only-export-components
export const STATUS_DEFS: Record<string, { name: string; desc: string }> = {
  strength: { name: '攻勢', desc: 'アタックで与えるダメージが[N:X]増加する。' },
  dexterity: { name: '守勢', desc: '得るブロックが[N:X]増加する。' },
  marked: { name: '標的', desc: 'アタックによって受けるダメージがX%増加する(Xは[S:marked]×50)。アタックを受けたターン終了時、[S:marked]が全て消滅する。' },
  crack: { name: '亀裂', desc: '得るブロックが、[S:crack]1つにつき10%減少する。付与された時、今のブロックも同じ割合で減少する。最大5。ターン終了時に[S:crack]が1減少する。' },
  weak: { name: '萎縮', desc: 'アタックで与えるダメージが0.75倍になる。ターン終了時に[S:weak]が1減少する。' },
  vulnerable: { name: '手薄', desc: 'アタックで受けるダメージが1.5倍になる。ターン終了時に[S:vulnerable]が1減少する。' },
  poison: { name: '毒', desc: 'ターン開始時に[N:X]ダメージを受け、[S:poison]が1減少する。' },
  omnistrike: { name: '拡散', desc: '全ての攻撃を全体攻撃に変更する。ターン終了時に[S:omnistrike]が1減少する。' },
  barrier: { name: 'バリア', desc: 'アタックや反射でHPが1以上減る場合、そのダメージを無効化し、[S:barrier]が1減少する。' },
  lifesteal: { name: '吸血', desc: 'アタックによって減らしたHPの[N:X]%を回復する。' },
  reflect: {
    name: '反射',
    desc: 'アタックを受けると、1ヒットごとに攻撃元に[N:X]の固定ダメージを返す。攻撃元はブロックで防げる。',
  },
  handCostReduction: {
    name: '節制',
    desc: '手札のカードの使用コストを[N:X]軽減する。カードの使用時に[S:handCostReduction]が1減少する。',
  },
  handCostIncrease: {
    name: '浪費',
    desc: '手札のカードの使用コストを[N:X]増加する。カードの使用時に[S:handCostIncrease]が1減少する。',
  },
  execution: { name: '執行', desc: '自身の除外にあるカードの枚数だけ[S:strength]が上がる。ターン終了時に[S:execution]が1減少する。' },
  sparkRecoil: { name: '攻勢減少', desc: 'ターン終了時に[S:strength]を[N:X]減らし、消滅する。' },
  frostRecoil: { name: '守勢減少', desc: 'ターン終了時に[S:dexterity]を[N:X]減らし、消滅する。' },
  vigor: { name: '元気', desc: 'アタックで与えるダメージが1.5倍になる。ターン終了時に[S:vigor]が1減少する。' },
  pursuit: { name: '追撃', desc: '攻撃直前に、「敵全体に[N:X]アタック。」を得て、[S:pursuit]が1減少する。' },
  healingLight: { name: '癒光', desc: 'HPが回復するたび、[S:strength]・[S:dexterity]・[S:vigor]・[S:resistance]のいずれかをランダムに1得る。これを[N:X]回行う。ターンごとに減少しない。' },
  regeneration: { name: '再生', desc: 'ターン開始時にHPを[N:X]回復し、[S:regeneration]が1減少する。' },
  fortify: { name: '堅牢', desc: 'ブロックを最大[N:X]まで次のターンに持ち越す。' },
  buffLock: { name: '強化封じ', desc: '新たに受けるバフをすべて無効化する。ターン終了時に1減る。' },
  debuffWard: { name: '弱体無効', desc: '新たに受けるデバフを耐性より先にすべて無効化する。ターン終了時に1減る。' },
  resistance: { name: '耐性', desc: 'デバフを無効化し、[S:resistance]が1減少する。' },
  revive: { name: '復活', desc: '死亡時に1度だけHPを[N:X]回復し、[S:revive]が消滅する。' },
  growth: { name: '成長', desc: 'ターン開始時に[S:strength][N:X]を得る。' },
  insight: { name: '洞察', desc: 'ターン開始時に[N:X]枚追加で引き、[S:insight]が消滅する。' },
  haste: { name: '加速', desc: 'ターン開始時のエナジー回復量を+[N:X]し、[S:haste]が消滅する。' },
  continuity: { name: '継続', desc: 'コンボ条件を満たさないカードを使った時、コンボを継続し、[S:continuity]が1減少する。' },
  mastery: { name: '熟練', desc: 'ターン開始時にゲージを[N:X]得て、[S:mastery]が1減少する。' },
  virulentPoison: { name: '猛毒', desc: '[S:poison]によって受けるダメージが[N:X]倍になる。' },
  stagnation: { name: '停滞', desc: 'ゲージが増えなくなる。ターン終了時に[S:stagnation]が1減少する。' },
  burn: { name: '火傷', desc: 'ターン開始時に現在HPの[N:X]%のダメージを受け、[S:burn]が消滅する。' },
  scorch: { name: '灼痕', desc: '[S:burn]が消滅する時、代わりに[S:scorch]が1減少する。' },
  confusion: { name: '混乱', desc: 'カードが手札へ入った時、その使用コストを0～3のランダムな数値に変更する。ターン終了時に[S:confusion]が1減少する。' },
  curse: { name: '呪縛', desc: 'カードを使用した時に[S:curse]が1減少する。[S:curse]が消滅したターンはカードを使用できなくなる。' },
  bind: { name: '束縛', desc: 'アタックカードを使用できない。ターン終了時に[S:bind]が1減少する。' },
  silence: { name: '沈黙', desc: 'アタック以外のカードを使用できない。ターン終了時に[S:silence]が1減少する。' },
  seal: { name: '封印', desc: '戦技・奥義を使用できない。ターン終了時に[S:seal]が1減少する。' },
  exhaustion: { name: '疲労', desc: 'ターン開始時にエナジーを[N:X]失い、[S:exhaustion]が1減少する。' },
  distress: { name: '動揺', desc: 'カードを使用することでコンボが途切れた時、エナジーとゲージを0にする。ターン終了時に[S:distress]が1減少する。' },
  afterimage: { name: '残光', desc: '自身の攻撃後、このターン最後のアタックカードを[N:X]回再実行し、[S:afterimage]が消滅する。' },
  steadfast: { name: '堅持', desc: 'ターン終了時に消滅するブロックの[N:50]%を次のターンに持ち越す。ターン終了時に[S:steadfast]が1減少する。' },
  cover: { name: '護衛', desc: 'アタックによって味方が受けるダメージを、自身のブロックで可能な限り防ぐ。ターン終了時に[S:cover]が1減少する。' },
  defensiveStance: { name: '堅陣', desc: '自身のブロックを使って敵のアタックを完全に防いだ時、ゲージを[N:1]得る。ターン終了時に[S:defensiveStance]が1減少する。' },
  comboCarryover: { name: '連環', desc: 'ターン終了時、現在コンボを次のターンへ持ち越し、[S:comboCarryover]が1減少する。次のターンに最初に使用するカードは条件を問わずコンボを継続するが、コンボによるコスト軽減を受けない。' },
  afterglow: { name: '余韻', desc: 'ターン終了時に減少または消滅する自身の他のバフが[N:1]つ以上ある時、それらを全て維持し、[S:afterglow]が消滅する。' },
  resonance: { name: '共鳴', desc: '自身に[S:resonance]以外のバフが付与された時、自身と全ての味方に再度そのバフを付与し、[S:resonance]が1減少する。' },
  disruption: { name: '攪乱', desc: '自身の全てのアタックをランダム攻撃に変更し、全ての行動がX％の確率で失敗する(Xは攪乱の数×10、最大50％)。ターン終了時に[S:disruption]が1減少する。' },
  sleep: { name: '休眠', desc: 'カード・戦技・奥義を使用できず、アタックを行わない。ダメージを受けた時に1撃につき[S:sleep]が1減少する。ターン終了時に[S:sleep]が1減少する。' },
}

// Why: relic / power カード共通の発火タイミング ID → 日本語表示。
// Phase 10.5.L1.5: relic + power 統合に伴い 18 値の JP ラベル。
const TRIGGER_JP: Record<string, string> = {
  OnPickup: 'レリック取得時',
  OnBattleStart: '戦闘開始時',
  OnBattleEnd: '戦闘終了時',
  OnTurnStart: 'ターン開始時',
  OnTurnEnd: 'ターン終了時',
  OnPlayCard: 'カードプレイ時',
  OnEnemyDeath: '敵撃破時',
  OnDamageReceived: 'ダメージ受け時',
  OnHit: '攻撃命中時',
  OnCombo: 'コンボ達成時',
  OnMapTileResolved: 'マスイベント解決後',
  OnCardDiscarded: 'カード捨て時',
  OnCardExhausted: 'カード除外時',
  // このカード自身が除外された時（カース「断絶」）。
  OnSelfExiled: '除外された時',
  // このカード自身に起きた時（2026-12-08〜）。
  OnSelfDrawn: '引いた時',
  OnSelfDiscarded: '効果で捨てられた時',
  OnSelfTurnEndInHand: 'ターン終了時に手札にあると',
  OnEnterShop: 'ショップ訪問時',
  OnEnterRestSite: '休憩所訪問時',
  OnRest: '休息時',
  OnRewardGenerated: '報酬生成時',
  OnCardAddedToDeck: 'デッキ追加時',
  Passive: '常時',
}

/**
 * description テキストから参照されるキーワード / status / カード ID を抽出する。
 * tooltip の二段目で定義 popup を出すための入力。
 * 重複は除去 (順序は最初の出現順を維持)。
 *
 * Phase 10.5.M6.9: unit ref ([U:wisp] 等) は補足対象外。理由: ユニット名はキーワード
 *   ではないので「召喚」のような効果説明とは性質が違う。将来的にユニットのステータス
 *   や行動説明を出す場合は専用の別 popup を用意する想定。
 */
export type CardDescRef =
  | { kind: 'keyword'; id: string; name: string; desc: string }
  | { kind: 'status'; id: string; name: string; desc: string }
  | { kind: 'card'; id: string; name: string; desc?: string; meta?: string }

/** 本文に出てくるカード（「断絶を手札に加える」など）の中身。補足にそのカードの効果を出すために渡す。 */
export type CardDescCardDetail = { desc: string; meta?: string }

export type CardDescTerm = Extract<CardDescRef, { kind: 'keyword' | 'status' }>

/** 本文に出てくるカード名（[C:id]）。 */
export type CardDescCardRef = { id: string; name: string }

/** 位相（静・動）の名前と効果。カード本文に静・動が出たときの補足説明と、キャラの説明に使う。 */
// eslint-disable-next-line react-refresh/only-export-components
export const PHASE_DEFS: Record<'calm' | 'motion', { name: string; desc: string }> = {
  calm: {
    name: '静',
    // 2026-12-10: アタック 0.5 倍・ブロック 1.5 倍（守りは固いが攻めは弱い）。受けるダメージには掛けない。位相が無くなることは「解除」と書く。
    desc: '自身のアタックが0.5倍、ブロックが1.5倍になる。\nアタックカードを使用した時、この位相を解除する。',
  },
  motion: {
    name: '動',
    // 2026-12-10: アタック 1.5 倍・ブロック 0.5 倍（攻めは強いが守りは薄い）。
    desc: '自身のアタックが1.5倍、ブロックが0.5倍になる。\nアタックカード以外を使用した時、この位相を解除する。',
  },
}

/** キーワードマーカーの付加情報（"+" = 刻印で後から付いた、数字 = 数）。 */
function parseKeywordExtra(extra: string | undefined): { enhanced: boolean; count: number | null } {
  const raw = extra ?? ''
  const enhanced = raw.startsWith('+')
  const digits = enhanced ? raw.slice(1) : raw
  return { enhanced, count: /^\d+$/.test(digits) ? Number(digits) : null }
}

/** キーワードの説明。X はその場の数（双究2 なら 2、数が無ければ 1）に置き換える。 */
function keywordDesc(desc: string, count: number | null): string {
  return desc.replaceAll('[N:X]', `[N:${count ?? 1}]`)
}

// Pure parser used by Tooltip; it has no Fast Refresh state of its own.
// eslint-disable-next-line react-refresh/only-export-components
export function extractCardDescRefs(
  text: string,
  cardNames: Record<string, string> = {},
  cardDetails: Record<string, CardDescCardDetail> = {},
  charge?: number | null,
): CardDescRef[] {
  const seen = new Set<string>()
  const refs: CardDescRef[] = []
  // 補足説明の中に出てくる用語（静の説明の刻印・双究など）も、本文の後ろに続けて補足する。
  // 放電の行頭は数値と一緒に解析するため、本文ではキーワードの印を使わない。
  const pending = [text.replace(/放電(?=\d+：|X\()/g, '[K:discharge]')]
  while (pending.length > 0) {
  const source = pending.shift()!
  const before = refs.length
  for (const m of source.matchAll(MARKER_RE)) {
    const [, kind, value, extra] = m
    const key = `${kind}:${value}`
    if (seen.has(key)) continue
    seen.add(key)
    if (kind === 'K') {
      const def = KEYWORD_DEFS[value]
      if (def) {
        const { count } = parseKeywordExtra(extra)
        const desc = value === 'electricity' && charge != null ? electricityDescription(charge) : keywordDesc(def.desc, count)
        refs.push({ kind: 'keyword', id: value, name: def.name, desc })
      }
    } else if (kind === 'P') {
      const def = value === 'calm' || value === 'motion' ? PHASE_DEFS[value] : undefined
      if (def) refs.push({ kind: 'keyword', id: `phase:${value}`, name: def.name, desc: def.desc })
    } else if (kind === 'S') {
      const def = STATUS_DEFS[value]
      if (def) refs.push({ kind: 'status', id: value, name: def.name, desc: def.desc })
    } else if (kind === 'C') {
      const name = cardNames[value] ?? value
      const detail = cardDetails[value]
      refs.push(detail ? { kind: 'card', id: value, name, desc: detail.desc, meta: detail.meta } : { kind: 'card', id: value, name })
    }
    // Phase 10.5.M6.9: unit ([U:..]) は intentional に補足対象から除外。
  }
  for (const ref of refs.slice(before)) {
    if ('desc' in ref && ref.desc) pending.push(ref.desc)
  }
  }
  // 登場時行動は、そのカードがどう使われるかの説明なので、補足の一番上に出す。
  const openingIndex = refs.findIndex(ref => ref.kind === 'keyword' && ref.id === 'opening')
  if (openingIndex > 0) refs.unshift(...refs.splice(openingIndex, 1))
  return refs
}

type Props = {
  text: string
  /** [C:cardId] のカード id → 表示名マップ。catalog から渡す。 */
  cardNames?: Record<string, string>
  /** [U:unitId] のユニット id → 表示名マップ。unit catalog から渡す。 */
  unitNames?: Record<string, string>
  /** Keyword ids whose visible label is disabled for this card instance. */
  disabledKeywords?: readonly string[]
  /** Optional renderer used by authoring previews to make known terms independently focusable. */
  renderTerm?: (term: CardDescTerm, rendered: ReactNode, key: number) => ReactNode
  /** 本文のカード名（[C:id]）を包む描き方。カーソルを合わせた時にそのカードを見せる所で使う。 */
  renderCardRef?: (card: CardDescCardRef, rendered: ReactNode, key: number) => ReactNode
  /**
   * 本文の「試薬」（戦技・奥義などが作る専用薬の呼び名）を包む描き方。字に重ねた時に、該当する品を見せる所で使う
   * （ReagentWord の reagentPopup を渡す）。渡さなければ、色を付けるだけ。
   */
  renderItemTerm?: (rendered: ReactNode, key: string) => ReactNode
  /**
   * 自動文字幅圧縮の有効/無効。default true。
   * Why: カード本体は固定狭幅枠で 1 行に収めるため圧縮が必要だが、tooltip / dev preview
   *   など max-width が広く折返し許容な場所では Stage 2/3 (font-size 8px/7px) が
   *   発動してしまい異常に小さく見えるため、それらの呼出元では false にする。
   */
  compress?: boolean
}

// [N:5] / [K:wild] / [S:strength] / [T:OnTurnStart] / [V:X|手札の数] / [C:strike] / [U:wisp]
// [V:A130|自身のA×1.3] = 能力値参照（A = 攻撃力・D = 守備力、数字は倍率 %）。能力値が分かる所は「7(自身のA×1.3)」、分からない所は括弧だけ
// [R:6|up:自身のA] = 戦闘中に解決済みの能力値参照（値|上振れ下振れ:参照ラベル）
// [P:calm] / [P:motion] = 位相の名前（静 = 青、動 = 赤）
// [E:+] = 行頭に付く「刻印で付いた効果」の印（行ごと紫のフチ。印そのものは表示しない）
const MARKER_RE = /\[(N|K|S|T|V|C|U|R|P|E|B):([^\]|]+)(?:\|([^\]]+))?\]/g
const ENGRAVED_LINE_PREFIX = '[E:+]'

/**
 * カードの説明文を、カードの上に見えている文字だけにする（印を日本語の名前・数字に置き換える）。検索用。
 */
// eslint-disable-next-line react-refresh/only-export-components
export function cardDescPlainText(
  text: string,
  cardNames: Record<string, string> = {},
  unitNames: Record<string, string> = {},
): string {
  return text.replace(/\\n/g, '\n').replace(MARKER_RE, (_all, kind: string, value: string, extra?: string) => {
    switch (kind) {
      case 'K': {
        const { count } = parseKeywordExtra(extra)
        return (KEYWORD_DEFS[value]?.name ?? value) + (count !== null ? (value === 'storeCharge' ? '×' : '') + String(count) : '')
      }
      case 'S': return STATUS_DEFS[value]?.name ?? value
      case 'T': return TRIGGER_JP[value] ?? value
      case 'C': return cardNames[value] ?? value
      case 'U': return unitNames[value] ?? value
      case 'P': return value === 'calm' ? '静' : value === 'motion' ? '動' : value
      case 'B': return value === 'upgrade' ? '強化済み' : value
      case 'E': return ''
      case 'V': return readStatRef(value, null) ? `(${extra ?? ''})` : value
      default: return value // N / R は値そのもの
    }
  })
}

/**
 * カード description のリッチテキスト描画。
 * formatter 出力の marker syntax を解析し、span に変換して色分け表示する。
 *
 * spec: docs/superpowers/specs/2026-05-01-phase10-5-design.md §1-3 Q9
 * 関連 plan: docs/superpowers/plans/2026-05-01-phase10-5B-formatter-v2.md
 */
export function CardDesc({
  text,
  cardNames = {},
  unitNames = {},
  disabledKeywords = [],
  renderTerm,
  renderCardRef,
  renderItemTerm,
  compress = true,
}: Props) {
  // Why: テスト固定値や JSON 由来の "\n" (2 文字 escape) も実改行として扱う。
  const normalized = text.replace(/\\n/g, '\n')
  const lines = normalized.split('\n')
  const stats = useCardStats()
  const conditions = useCardConditions()
  const looks = lineLooks(lines, conditions)
  if (!compress) {
    // 圧縮ロジックを skip。CSS の white-space: pre-wrap で自然折返し。
    return (
      <span className="card-desc card-desc--no-compress">
        {lines.map((line, lineIdx) => (
          <span
            key={lineIdx}
            className={`card-desc-line-plain${lineClass(looks[lineIdx])}`}
          >
            {looks[lineIdx].tone === 'lit' || looks[lineIdx].tone === 'dim' ? <i className="card-desc-bolt" aria-hidden="true" /> : null}
            {renderLine(line, cardNames, unitNames, disabledKeywords, renderTerm, true, renderCardRef, stats, renderItemTerm)}
            {looks[lineIdx].short > 0 ? <span className="card-desc-short">（{shortText(looks[lineIdx].short)}）</span> : null}
            {lineIdx < lines.length - 1 ? '\n' : null}
          </span>
        ))}
      </span>
    )
  }
  const rows = faceLines(lines, looks)
  return (
    <span
      className="card-desc"
      data-lines={Math.min(rows.length, 5)}
      data-line-overflow={rows.length > 5 ? 'true' : undefined}
    >
      {rows.map(({ line, look }, lineIdx) => (
        <CardDescLine
          key={lineIdx}
          line={line}
          tone={look.tone}
          cardNames={cardNames}
          unitNames={unitNames}
          disabledKeywords={disabledKeywords}
          renderTerm={renderTerm}
        />
      ))}
    </span>
  )
}

/**
 * 表や並びの中身を表す文字列。同じ物（同じ参照）には、前に作った文字列を返す（表は作った後で書き換えない前提）。
 * 毎回作り直される小さな表は、今までどおり、その場で文字列にして中身で比べる。
 */
const CONTENT_KEYS = new WeakMap<object, string>()
function contentKey(value: object): string {
  const kept = CONTENT_KEYS.get(value)
  if (kept !== undefined) return kept
  const made = JSON.stringify(value)
  CONTENT_KEYS.set(value, made)
  return made
}

/**
 * 1 行分の描画 + 自動文字幅圧縮。
 * Phase 10.5.M3 / M4:
 *   - white-space: nowrap で 1 文に保つ
 *   - 短文の 9px 表示は変更せず、長文だけ字間を軽く詰めてから scaleX する
 *   - font-size と formatter が決めた改行は変更しない
 *   - ResizeObserver で wrapper サイズ変更時に再計算
 */
function CardDescLine({
  line,
  tone,
  cardNames,
  unitNames,
  disabledKeywords,
  renderTerm,
}: {
  line: string
  tone: LineLook['tone']
  cardNames: Record<string, string>
  unitNames: Record<string, string>
  disabledKeywords: readonly string[]
  renderTerm?: (term: CardDescTerm, rendered: ReactNode, key: number) => ReactNode
}) {
  const wrapperRef = useRef<HTMLSpanElement>(null)
  const innerRef = useRef<HTMLSpanElement>(null)
  const stats = useCardStats()
  // 幅の測り直しは「中身」が変わった時だけ。名前の表は全カード分あるので、行を描くたびに文字列へ直さず、同じ表なら前の文字列を使う。
  const namesKey = contentKey(cardNames)
  const unitsKey = contentKey(unitNames)
  const disabledKey = contentKey(disabledKeywords)
  const statsKey = JSON.stringify(stats)

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current
    const inner = innerRef.current
    if (!wrapper || !inner) return

    const recompute = () => {
      // リセットして自然幅を取り直す
      wrapper.classList.remove('card-desc-line--scaled')
      inner.style.transform = ''
      inner.style.left = ''
      inner.style.letterSpacing = ''
      delete inner.dataset.fit

      const containerWidth = wrapper.clientWidth
      if (containerWidth <= 0) return  // 未レイアウト
      // The glyph box itself needs two pixels at each side: one for the crisp
      // black text-shadow and one clear pixel before the illustrated rule.
      // DOM width APIs do not include text-shadow's painted area.
      // CSS computed width keeps sub-pixel precision and, unlike a visual
      // bounding rect, is not multiplied by transforms on ancestor cards.
      const paintSafeInset = 2
      const safeWidth = Math.max(1, containerWidth - paintSafeInset * 2)
      const measure = (): number => {
        void inner.offsetHeight
        const computedWidth = Number.parseFloat(getComputedStyle(inner).width)
        return Number.isFinite(computedWidth) ? computedWidth : inner.scrollWidth
      }

      const initialNatural = measure()
      if (initialNatural <= safeWidth) return  // 黒フチを含めて収まる

      // Preserve the normal short-line rhythm. Only an overflowing line gets
      // progressively tighter tracking, and the glyph height never changes.
      const lsSteps = [-0.2, -0.4, -0.6]
      for (const ls of lsSteps) {
        inner.style.letterSpacing = `${ls}px`
        if (measure() <= safeWidth) {
          inner.dataset.fit = 'tracking'
          return
        }
      }

      // Keep the paint-safe left inset and scale the final tracked width into
      // the remaining safe area. transform-origin is the inner span's left edge.
      const naturalWidth = measure()
      const ratio = Math.min(1, safeWidth / naturalWidth)
      wrapper.classList.add('card-desc-line--scaled')
      inner.style.left = `${paintSafeInset}px`
      inner.style.transform = `scaleX(${ratio})`
      inner.dataset.fit = 'scaled'
    }

    recompute()

    // wrapper サイズ変動 (initial layout 確定後 / 親リサイズ等) でも再計算。
    //  inner は観察しない: recompute が字間を変えると inner サイズも
    //  変わるため observe(inner) は循環 loop の原因になる。
    //  catalog 後ロードで marker → JP 名置換され文字数が変わるケースは
    //  effect の dep (line / cardNames / unitNames) の変化で検出する。
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => recompute())
      ro.observe(wrapper)
      return () => ro.disconnect()
    }
    return undefined
    // 表示文、catalog 解決名、無効化表示のいずれが変わっても再計算する。
  }, [line, tone, namesKey, unitsKey, disabledKey, statsKey])

  return (
    <span
      ref={wrapperRef}
      className={`card-desc-line${lineClass({ tone })}`}
    >
      <span ref={innerRef} className="card-desc-line-inner">
        {tone === 'lit' || tone === 'dim' ? <i className="card-desc-bolt" aria-hidden="true" /> : null}
        {renderLine(line, cardNames, unitNames, disabledKeywords, renderTerm, false, undefined, stats)}
      </span>
    </span>
  )
}

/** 行の見え方（使い切った制限・満たしていない条件・放電の足りる／足りない）のクラス名。 */
const lineClass = ({ tone }: Pick<LineLook, 'tone'>): string =>
  tone === null ? '' : ` card-desc-line--${tone === 'reached' ? 'usage-limit-reached' : tone}`

function renderLine(
  line: string,
  cardNames: Record<string, string>,
  unitNames: Record<string, string>,
  disabledKeywords: readonly string[],
  renderTerm?: (term: CardDescTerm, rendered: ReactNode, key: number) => ReactNode,
  revealStatRefs = false,
  renderCardRef?: (card: CardDescCardRef, rendered: ReactNode, key: number) => ReactNode,
  stats: CardStatValues | null = null,
  renderItemTerm?: (rendered: ReactNode, key: string) => ReactNode,
): ReactNode[] {
  // 刻印で付いた効果の行: 印を外して、行ごと刻印の色（紫のフチ）で描く。
  if (line.startsWith(ENGRAVED_LINE_PREFIX)) {
    return [
      <span key="engraved" className="card-desc-engraved">
        {renderLine(line.slice(ENGRAVED_LINE_PREFIX.length), cardNames, unitNames, disabledKeywords, renderTerm, revealStatRefs, renderCardRef, stats, renderItemTerm)}
      </span>,
    ]
  }
  const parts: ReactNode[] = []
  let lastIndex = 0
  let key = 0
  let itemKey = 0
  // 印の無い地の文。「試薬」だけは、該当する品を見せられるように、字を包んで色を付ける（reagents.ts）。
  const pushText = (text: string) => {
    if (!text.includes(REAGENT_TOKEN)) {
      parts.push(text)
      return
    }
    text.split(REAGENT_TOKEN).forEach((piece, index) => {
      if (index > 0) {
        const id = `item:${itemKey++}`
        const rendered = <span key={id} className="card-desc-itemref" data-item-term="reagent">{REAGENT_WORD}</span>
        parts.push('「', renderItemTerm ? renderItemTerm(rendered, id) : rendered, '」')
      }
      if (piece) parts.push(piece)
    })
  }
  // matchAll で全 marker を順次取り出し、間のテキストと交互に push する。
  for (const m of line.matchAll(MARKER_RE)) {
    const idx = m.index ?? 0
    if (idx > lastIndex) pushText(line.slice(lastIndex, idx))
    const [, kind, value, extra] = m
    parts.push(renderMarker(kind, value, extra, cardNames, unitNames, disabledKeywords, key++, renderTerm, revealStatRefs, renderCardRef, stats))
    lastIndex = idx + m[0].length
  }
  if (lastIndex < line.length) pushText(line.slice(lastIndex))
  return parts
}

function renderMarker(
  kind: string,
  value: string,
  extra: string | undefined,
  cardNames: Record<string, string>,
  unitNames: Record<string, string>,
  disabledKeywords: readonly string[],
  key: number,
  renderTerm?: (term: CardDescTerm, rendered: ReactNode, key: number) => ReactNode,
  revealStatRefs = false,
  renderCardRef?: (card: CardDescCardRef, rendered: ReactNode, key: number) => ReactNode,
  stats: CardStatValues | null = null,
): ReactNode {
  switch (kind) {
    case 'B': return value === 'upgrade' ? <UpgradeBadge key={key} /> : value
    case 'N': {
      // Why: 10.5.C で formatter が `[N:7|up]` / `[N:3|down]` を emit する。
      //   battle 中の hero 統計を反映した結果、base より上振れ → 赤、下振れ → 青。
      //   extra 無しの `[N:5]` は黄 (デフォルト) のまま。
      const cls = ['card-desc-num']
      if (extra === 'up') cls.push('card-desc-num--up')
      else if (extra === 'down') cls.push('card-desc-num--down')
      return (
        <span key={key} className={cls.join(' ')}>
          {value}
        </span>
      )
    }
    case 'P': {
      const label = value === 'calm' ? '静' : value === 'motion' ? '動' : value
      return (
        <span key={key} className={`card-desc-phase card-desc-phase--${value}`}>
          {label}
        </span>
      )
    }
    case 'K': {
      const definition = KEYWORD_DEFS[value]
      const jp = definition?.name ?? value
      const disabled = disabledKeywords.includes(value)
      const { enhanced, count } = parseKeywordExtra(extra)
      const rendered = (
        <span
          key={key}
          className={[
            'card-desc-keyword',
            disabled ? 'card-desc-keyword--disabled' : '',
            enhanced ? 'card-desc-keyword--enhanced' : '',
          ].filter(Boolean).join(' ')}
          data-keyword={value}
        >
          {/* 刻印の蓄電は、足した数ではなく「蓄電」「蓄電×2」と書く（元の蓄電とは別に働く）。 */}
          <span className="card-desc-keyword__label">{jp}{count === null || (value === 'storeCharge' && count <= 1) ? null : <span className="card-desc-num">{value === 'storeCharge' ? `×${count}` : count}</span>}</span>
          {disabled ? <span className="card-desc-keyword__disabled"> (無効)</span> : null}
        </span>
      )
      return definition && renderTerm
        ? renderTerm({ kind: 'keyword', id: value, name: definition.name, desc: keywordDesc(definition.desc, count) }, rendered, key)
        : rendered
    }
    case 'S': {
      const definition = STATUS_DEFS[value]
      const jp = definition?.name ?? value
      const rendered = (
        <span key={key} className="card-desc-status" data-status={value}>
          {jp}
        </span>
      )
      return definition && renderTerm
        ? renderTerm({ kind: 'status', id: value, name: definition.name, desc: definition.desc }, rendered, key)
        : rendered
    }
    case 'T': {
      const jp = TRIGGER_JP[value] ?? value
      return (
        <span key={key} className="card-desc-trigger">
          {value === 'OnHit' && (
            <img
              className="card-desc-trigger__icon"
              src={statusIcon('on_hit')}
              alt=""
              draggable={false}
            />
          )}
          {jp}
        </span>
      )
    }
    case 'V': {
      const label = extra ?? '?'
      // 能力値参照（A = 攻撃力・D = 守備力）: 「(自身のA)」。能力値が分かる所では「5(自身のA)」。
      const statRef = readStatRef(value, stats)
      if (statRef) {
        return (
          <span key={key} className="card-desc-var" data-stat-ref={label}>
            {statRef.amount !== null ? <span className="card-desc-num">{statRef.amount}</span> : null}({label})
          </span>
        )
      }
      return (
        <span key={key} className="card-desc-var">
          {value}(Xは{label})
        </span>
      )
    }
    case 'R': {
      // 能力値参照。カード面（圧縮表示）は具体値、ポップアップ等の展開表示では
      // 「5(自身のA)」として参照元を示し、固定値カードと見分けられるようにする。
      const raw = extra ?? ''
      const separator = raw.indexOf(':')
      const modifier = separator >= 0 ? raw.slice(0, separator) : ''
      const label = separator >= 0 ? raw.slice(separator + 1) : raw
      if (revealStatRefs) {
        // 展開表示（ポップアップ）では代入後の値と参照元を並べる: 「5(自身のA)」。
        return (
          <span key={key} className="card-desc-var" data-stat-ref={label}>
            <span className="card-desc-num">{value}</span>({label})
          </span>
        )
      }
      const cls = ['card-desc-num']
      if (modifier === 'up') cls.push('card-desc-num--up')
      else if (modifier === 'down') cls.push('card-desc-num--down')
      return (
        <span key={key} className={cls.join(' ')} data-stat-ref={label}>
          {value}
        </span>
      )
    }
    case 'C': {
      const name = cardNames[value] ?? value
      const rendered = (
        <span key={key} className="card-desc-cardref">
          {name}
        </span>
      )
      return renderCardRef ? renderCardRef({ id: value, name }, rendered, key) : rendered
    }
    case 'U': {
      // Phase 10.5.M6.7: unit ID → JP 名 (catalog 経由)。catalog 未ロード or
      //  ID が無ければそのまま ID を表示。色は cardref と同系統 (紫)。
      const name = unitNames[value] ?? value
      return (
        <span key={key} className="card-desc-unitref">
          {name}
        </span>
      )
    }
    default:
      return <span key={key}>{value}</span>
  }
}
