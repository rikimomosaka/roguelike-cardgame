// src/Client/src/v2/battle/battleModel.ts
// 戦闘の画面に出す字と可否を、サーバーの状態から決める純粋関数。ゲームの計算はしない。
import type {
  BattleCardInstanceDto, BattleParticipantDto, BattleStateDto, CardCostChangeDto, CharacterSkillCatalogEntryDto, CombatActorDto, PendingChoiceDto,
} from '../../api/types'
import type { CardCatalogEntry } from '../../api/catalog'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { nextComboCost } from '../../screens/battleScreen/comboPresentation'
import {
  COMBO_GAUGE_MAX, getComboSkillAvailability, TACTICAL_SKILL_COST, ULTIMATE_SKILL_COST,
} from '../../screens/battleScreen/comboSkillPresentation'
import { findPrimaryParticipant } from '../../screens/battleScreen/participantPresentation'
import { STATUS_DEFS } from '../../components/CardDesc'
import { skillLimit, skillText } from '../ui/labels'

export type SkillId = 'tactical' | 'ultimate'

/** 上の帯の真ん中に出すターン（run/RunHeader.tsx）。film = 行動の記録を見せ直している間（そのターンを出す）。 */
export type BattleTurn = { turn: number; film: boolean }

export type SkillView = {
  id: SkillId
  /** 戦技・奥義。 */
  kind: string
  name: string
  description: string
  gaugeCost: number
  energyCost: number
  /** 必要なゲージに、今どこまで届いているか（0〜1）。 */
  filled: number
  /** 使えない理由。使える時は null。 */
  reason: string | null
  /** 「条件：〇〇。」を満たしていない（説明の、その行だけを赤くする）。 */
  unmet?: boolean
  /** 封印で使えない（ボタンに鎖を掛ける）。解決を流している間・READY 中で、別の理由が先に出ている時も付く。休眠だけの時は付かない。 */
  sealed?: boolean
  /** 種類の横に添える短い一言（行動確認で見ている敵の、決まったターンごとに使う技の「あと2ターン」「このターン」）。 */
  note?: string
}

const KIND: Readonly<Record<SkillId, string>> = { tactical: '戦技', ultimate: '奥義' }

/** 主人公が何人いるか（呼んだ仲間は数えない）。 */
const heroesOf = (state: BattleStateDto) => state.allies.filter(actor => actor.definitionId === 'hero')
export const heroCount = (state: BattleStateDto): number => heroesOf(state).length

/** 操作している主人公。主人公が 1 人なら、いつもその人。何人もいる時は、直下に中身が写してある席の人。 */
export function heroOf(state: BattleStateDto): CombatActorDto | undefined {
  const heroes = heroesOf(state)
  if (heroes.length <= 1) return heroes[0]
  const seat = findPrimaryParticipant(state)
  return heroes.find(actor => actor.instanceId === seat?.actorInstanceId) ?? heroes[0]
}

/** 技が使えない訳が、封印か（休眠だけなら違う）。サーバーは「使えない」を 1 つの印で届けるので、状態で見分ける。 */
export const sealedBy = (actor: CombatActorDto | undefined, restricted: boolean): boolean =>
  (actor?.statuses?.seal ?? 0) > 0 || (restricted && (actor?.statuses?.sleep ?? 0) <= 0)

/**
 * 戦技・奥義を、今使えるか。判定の順と理由の文は v1 の戦闘画面と同じ。
 * owner = 使う人（省くと、操作している主人公）。行動確認で、呼んだ仲間の画面を見る時に渡す（takeover.ts）。
 */
export function skillViews(
  state: BattleStateDto, skills: readonly CharacterSkillCatalogEntryDto[], lock: { busy: boolean; ready: boolean }, owner?: CombatActorDto,
): SkillView[] {
  const hero = owner ?? heroOf(state)
  const find = (id: SkillId) => skills.find(skill => skill.id === id)
  const tactical = find('tactical')
  const ultimate = find('ultimate')
  const perTurn = (skill: CharacterSkillCatalogEntryDto | undefined) => skill ? skillLimit(skill) : 0
  const used = (id: SkillId) => state.characterSkillUsesThisTurn?.[id] ?? (state.usedCharacterSkillIdsThisTurn.includes(id) ? 1 : 0)
  const restricted = !!(state.characterSkillsRestricted || state.backpack?.brewingBlocked)
  const available = getComboSkillAvailability({
    comboGauge: state.comboGauge, energy: state.energy, phase: state.phase, animating: lock.busy, busy: lock.busy,
    hasPendingChoice: state.pendingCardPlay !== null, handCount: state.hand.length,
    tacticalUsedThisTurn: state.usedCharacterSkillIdsThisTurn.includes('tactical'),
    tacticalUsesThisTurn: used('tactical'), tacticalUsesPerTurn: perTurn(tactical),
    ultimateUsesThisTurn: used('ultimate'), ultimateUsesPerTurn: perTurn(ultimate),
    tacticalGaugeCost: tactical?.comboGaugeCost, ultimateGaugeCost: ultimate?.comboGaugeCost,
    tacticalEnergyCost: tactical?.energyCost, ultimateEnergyCost: ultimate?.energyCost,
    skillsRestricted: restricted, ultimateRequiresHand: false,
  })
  const shared = lock.busy ? '効果処理中'
    : lock.ready ? 'READY 中（解除すると使えます）'
      : state.pendingCardPlay ? 'カード選択中'
        : state.phase !== 'PlayerInput' ? '計画フェーズ外'
          : state.backpack?.brewingBlocked ? 'バックパックに縦2マスの空きが必要です'
            : state.characterSkillsRestricted
              ? (hero?.statuses.sleep ?? 0) > 0 ? '休眠中のため使用できません' : '戦技・奥義が封印中'
              : null
  const phase = hero?.phase ?? 'none'
  // 今の封印は、戦技と奥義の両方に掛かる。片方だけを封じる理由が届いた時は、その技だけに掛ける。
  const sealed = sealedBy(hero, state.characterSkillsRestricted === true)
  const sealedOnly = (id: SkillId) => /封印/.test(state.skillRestrictions?.[id] ?? '')
  const wait = (id: SkillId) => Number(/^あと(\d+)ターン$/.exec(state.skillRestrictions?.[id] ?? '')?.[1] ?? 0)
  const reasonOf = (id: SkillId, skill: CharacterSkillCatalogEntryDto, gaugeCost: number): string | null => {
    if (shared) return shared
    if (wait(id) > 0) return `あと${wait(id)}ターンで使用可能`
    const limit = perTurn(skill)
    if (limit > 0 && used(id) >= limit) return 'このターンの使用回数に到達'
    if (state.comboGauge < gaugeCost) return `ゲージ不足 ${state.comboGauge}/${gaugeCost}`
    if (state.energy < (skill.energyCost ?? 0)) return `エナジー不足 ${state.energy}/${skill.energyCost}`
    if (skill.requiresBlock && (hero?.blockDisplay ?? 0) < 1) return 'ブロックが1以上必要です'
    if (skill.requiresPhase && phase === 'none') return '位相がないため使用できません'
    if (state.skillRestrictions?.[id]) return state.skillRestrictions[id]
    return (id === 'tactical' ? available.tacticalDisabled : available.ultimateDisabled) ? '現在使用できません' : null
  }
  return ([['tactical', tactical, TACTICAL_SKILL_COST], ['ultimate', ultimate, ULTIMATE_SKILL_COST]] as const).flatMap(([id, skill, fallback]) => {
    if (!skill) return []
    const gaugeCost = skill.comboGaugeCost ?? fallback
    return [{
      id, kind: KIND[id], name: skill.name, description: skillText(skill, used(id), wait(id)), gaugeCost, energyCost: skill.energyCost ?? 0,
      filled: gaugeCost > 0 ? Math.max(0, Math.min(1, state.comboGauge / gaugeCost)) : 1,
      reason: reasonOf(id, skill, gaugeCost), ...(state.skillRestrictions?.[id] && wait(id) === 0 ? { unmet: true } : {}),
      ...(sealed || sealedOnly(id) ? { sealed: true } : {}),
    }]
  })
}

/**
 * 奥義が使えるようになった瞬間か。貯まってから 1 度だけ知らせ、ゲージが足りなくなったら（使った・減らされた）、また知らせられるようにする。
 * 解決を流している間や封印の間は待つ。戦闘を開いた時に、もう使える物は知らせない。told = 知らせたか（null = まだ見ていない）。
 */
export function ultimateNews(told: boolean | null, skill: SkillView): { told: boolean; now: boolean } {
  if (skill.filled < 1) return { told: false, now: false }
  const usable = skill.reason === null
  return { told: told || usable, now: told === false && usable }
}

/**
 * 見ている技（カーソルを合わせた・フォーカスした戦技か奥義）を使うと、ゲージがいくつ減るか。
 * 今使える技だけ（使えない技では 0 = 何も見せない）。貯まっている分より多くは減らない。
 */
export function gaugeSpend(gauge: number, aim: SkillView | null | undefined): number {
  if (!aim || aim.reason !== null) return 0
  return Math.max(0, Math.min(gauge, aim.gaugeCost))
}

/**
 * ゲージの枠の数。ふだんは 10。停滞の間は増えないので、今のゲージと同じ数まで縮む（使えば枠も減り、0 まで）。
 * 停滞の間に増える効果があっても、枠は今の数に合わせて広がる（10 まで）。
 */
export const gaugeSlots = (gauge: number, actor: Pick<CombatActorDto, 'statuses'> | undefined): number =>
  (actor?.statuses.stagnation ?? 0) > 0 ? Math.max(0, Math.min(COMBO_GAUGE_MAX, gauge)) : COMBO_GAUGE_MAX

/**
 * ゲージの目盛り（slots 個。省くと 10）。使える技の必要量には印を付ける（枠の外になった印は出ない）。
 * aim = 見ている技。使える技なら、使うと減る分（貯まっている目盛りの上から、必要な数だけ）に spend を付ける。
 */
export function gaugeTicks(gauge: number, skills: readonly SkillView[], aim?: SkillView | null, slots = COMBO_GAUGE_MAX) {
  const spend = gaugeSpend(gauge, aim)
  return Array.from({ length: slots }, (_, index) => ({
    filled: index < gauge,
    mark: skills.find(skill => skill.gaugeCost === index + 1)?.id ?? null,
    spend: index < gauge && index >= gauge - spend,
  }))
}

export type ComboView = { count: number; max: number; next: number | '任意' | null }

/** owner = コンボを数えている人（省くと、操作している主人公）。 */
export function comboView(state: BattleStateDto, owner?: CombatActorDto): ComboView {
  const input = {
    count: state.comboCount, lastPlayedOrigCost: state.lastPlayedOrigCost, nextCardComboFreePass: state.nextCardComboFreePass,
    comboCarryoverPending: state.comboCarryoverPending ?? false,
  }
  return { count: state.comboCount, max: state.maxComboThisTurn, next: nextComboCost(input, ((owner ?? heroOf(state))?.statuses.continuity ?? 0) > 0) }
}

/** 今の手で、まだ使えるカードが残っているか（無ければ、ターンを終えるボタンを目立たせる）。 */
export function hasPlayableCard(state: BattleStateDto): boolean {
  return state.hand.some(card => card.currentCost !== null && card.currentCost <= state.energy
    && !card.cardUsageLimitReached && !card.cardPlayRestricted && !((card.turnsRemaining ?? 0) > 0))
}

/**
 * カードの種類のせいで使えない札か（束縛 = アタック、沈黙 = アタック以外）。その札だけに鎖を掛ける。
 * 全部の札が止まる時（休眠・カース）と、その札だけの条件（あとNターンなど）には掛けない。どの札が止まるかは、サーバーの判定のまま。
 */
export const chainedCard = ({ cardPlayRestrictionReason: why }: Pick<BattleCardInstanceDto, 'cardPlayRestrictionReason'>): boolean =>
  why === 'bind' || why === 'silence'

/** 戦いの始まりの一言。同じ相手が並ぶ時は数で、3 種類以上は「たち」でまとめる。 */
export function encounterLine(names: readonly string[]): string {
  const kinds = [...new Set(names)]
  if (kinds.length === 0) return '敵が現れた！'
  if (kinds.length === 1) return names.length > 1 ? `${kinds[0]}が${names.length}体現れた！` : `${kinds[0]}が現れた！`
  return kinds.length === 2 ? `${kinds.join('と')}が現れた！` : `${kinds[0]}たちが現れた！`
}

/** 強敵・ボスの名乗りの帯 1 本（舞台の px）。y = 帯の真ん中、thick = 帯の太さ、font = 名前の字の大きさ。 */
export type FoeBand = { name: string; y: number; thick: number; font: number }

/** 帯を並べてよい範囲: 上の帯（54 px）の下から、手札と操作の道具の上まで。何本も並ぶ時は、いちばん上に位（強敵・ボス）の札を掛ける分を空ける。 */
const BAND_TOP = 62
const RANK_ROOM = 34
const BAND_FOOT = 236
/** 帯と帯の間。 */
const BAND_GAP = 8
/** 本数ごとの、帯の太さの上限（1 本の時は、今までと同じ 184 px）。8 px 刻み（帯は 4 px のドットで、上下に同じだけ開く）。 */
const BAND_THICK = [184, 128, 104, 88, 72, 64] as const
/** 名前の字の、いちばん大きい時と、左右に残す余白。 */
const BAND_FONT = 64
const BAND_SIDE = 100

/**
 * 強敵・ボスの名乗りの帯を、敵 1 体に 1 本ずつ、縦に並べる（同じ名前の敵も、1 体ずつ）。
 * 敵が多い時は、帯を細く・字を小さくして、全員を範囲の中に入れる。
 */
export function foeBands(names: readonly string[], stage: { width: number; height: number }): FoeBand[] {
  const count = Math.max(1, names.length)
  const head = count === 1 ? BAND_TOP : BAND_TOP + RANK_ROOM
  const room = stage.height - BAND_FOOT - head
  const gap = count * (40 + BAND_GAP) - BAND_GAP > room ? 0 : BAND_GAP
  const fit = Math.floor((room - gap * (count - 1)) / count / 8) * 8
  const thick = Math.max(16, Math.min(BAND_THICK[Math.min(count, BAND_THICK.length) - 1], fit))
  const block = count * thick + (count - 1) * gap
  // 1 本の時は、今までと同じ高さ。何本も並ぶ時は、少し下げて、範囲の中に収める。
  const middle = count === 1 ? stage.height * 0.27 : Math.max(head + block / 2, Math.min(stage.height * 0.34, stage.height - BAND_FOOT - block / 2))
  const top = Math.round((middle - block / 2) / 4) * 4
  return Array.from({ length: count }, (_unused, index) => {
    const name = names[index] ?? '敵'
    const font = Math.max(12, Math.min(BAND_FONT, Math.round(thick / 2 / 4) * 4, Math.floor((stage.width - BAND_SIDE * 2) / Math.max(1, name.length))))
    return { name, y: top + thick / 2 + index * (thick + gap), thick, font }
  })
}

// ---------------------------------------------------------------- 札の添え書き

/**
 * 強化していない札は強化した時の、強化した札は強化する前の姿。強化できない札は、同じまま。
 * 強化でコストが変わる札は、戦闘の中で増減している分を残して差し替える。
 */
export function counterpart(demo: HandCardDemo, entry: Pick<CardCatalogEntry, 'cost' | 'upgradedCost'> | null | undefined): HandCardDemo {
  if (!demo.upgradedDescription) return demo
  const upgraded = !demo.upgraded
  const change = entry?.cost != null && entry.upgradedCost != null ? (entry.upgradedCost - entry.cost) * (upgraded ? 1 : -1) : 0
  if (change === 0) return { ...demo, upgraded }
  const cost = typeof demo.cost === 'number' ? Math.max(0, demo.cost + change) : demo.cost
  const costOriginal = demo.costOriginal == null ? demo.costOriginal : Math.max(0, demo.costOriginal + change)
  return { ...demo, upgraded, cost, costOriginal, costOrig: demo.costOrig == null || costOriginal === cost ? null : costOriginal }
}

/** 軽業は差し引き0でも、ジャストガードと使用による内訳を見せる。 */
export const costMoved = (demo: Pick<HandCardDemo, 'cost' | 'costOriginal' | 'costChanges'>): boolean =>
  !!demo.costChanges?.length && (String(demo.costOriginal ?? '') !== String(demo.cost)
    || demo.costChanges.some(change => change.sourceId === 'keigyo'))

const STATUS_BY_NAME = new Map(Object.entries(STATUS_DEFS).map(([id, { name }]) => [name, id]))
/** 状態の説明に出てくる、その状態自身の補足は出さない（同じ文が 2 つ並ぶ）。 */
export function statusRef(name: string): { kind: 'status'; id: string } | undefined {
  const id = STATUS_BY_NAME.get(name)
  return id === undefined ? undefined : { kind: 'status', id }
}

export function costChangeLine({ kind, value, sourceName, sourceId }: CardCostChangeDto): string {
  const source = sourceId === 'keigyo' ? (value > 0 ? '軽業使用' : '軽業')
    : kind === 'combo' ? 'コンボ' : sourceName ?? sourceId ?? '効果'
  return kind === 'fixed' ? `${source}により ${value} になる` : `${source} ${value > 0 ? '＋' : '−'}${Math.abs(value)}`
}

// ---------------------------------------------------------------- カードを選ぶ窓

const CHOICE_TITLE: Readonly<Record<string, string>> = {
  discard: 'カードを捨てる', exhaustCard: 'カードを除外する', upgrade: 'カードを強化する',
  recoverFromDiscard: 'カードを手札に戻す', recoverFromExhaust: '除外から戻すカードを選ぶ',
  modifyCardCost: 'コストを変更するカードを選ぶ', augmentCards: '能力を付与するカードを選ぶ',
}
const CHOICE_WORD: Readonly<Record<string, string>> = {
  discard: '捨てる', exhaustCard: '除外する', upgrade: '強化する', recoverFromDiscard: '手札に戻す', recoverFromExhaust: '戻す',
}

export const choiceTitle = (choice: PendingChoiceDto) => CHOICE_TITLE[choice.action] ?? 'カードを選ぶ'
export const choiceWord = (choice: PendingChoiceDto) => CHOICE_WORD[choice.action] ?? '決める'

/** 選ぶ窓に並べるカード。使っている最中のカード自身は、手札からは選べない。 */
export function choiceCards(state: BattleStateDto, participant: BattleParticipantDto | null): { card: BattleCardInstanceDto; selectable: boolean }[] {
  const pending = participant?.pendingCardPlay ?? state.pendingCardPlay
  if (!pending) return []
  const { pile, candidateInstanceIds } = pending.choice
  const source = pile === 'hand' ? state.hand : pile === 'draw' ? state.drawPile : pile === 'discard' ? state.discardPile : state.exhaustPile
  const candidates = new Set(candidateInstanceIds)
  return source
    .filter(card => pile !== 'hand' || card.instanceId !== pending.cardInstanceId)
    .map(card => ({ card, selectable: candidates.has(card.instanceId) }))
}

/** 選んだカードを切り替える。1 枚だけ選ぶ時は、別のカードを押すと選び直しになる。 */
export function toggleChoice(selected: readonly string[], id: string, count: number): string[] {
  if (selected.includes(id)) return selected.filter(value => value !== id)
  if (count === 1) return [id]
  return selected.length >= count ? [...selected] : [...selected, id]
}
