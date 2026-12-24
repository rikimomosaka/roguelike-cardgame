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

/** 戦技・奥義を、今使えるか。判定の順と理由の文は v1 の戦闘画面と同じ。 */
export function skillViews(
  state: BattleStateDto, skills: readonly CharacterSkillCatalogEntryDto[], lock: { busy: boolean; ready: boolean },
): SkillView[] {
  const hero = heroOf(state)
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
  const reasonOf = (id: SkillId, skill: CharacterSkillCatalogEntryDto, gaugeCost: number): string | null => {
    if (shared) return shared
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
      id, kind: KIND[id], name: skill.name, description: skillText(skill, used(id)), gaugeCost, energyCost: skill.energyCost ?? 0,
      filled: gaugeCost > 0 ? Math.max(0, Math.min(1, state.comboGauge / gaugeCost)) : 1,
      reason: reasonOf(id, skill, gaugeCost),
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

/** ゲージの目盛り（1 から 10）。使える技の必要量には印を付ける。 */
export function gaugeTicks(gauge: number, skills: readonly SkillView[]) {
  return Array.from({ length: COMBO_GAUGE_MAX }, (_, index) => ({
    filled: index < gauge,
    mark: skills.find(skill => skill.gaugeCost === index + 1)?.id ?? null,
  }))
}

export type ComboView = { count: number; max: number; next: number | '任意' | null }

export function comboView(state: BattleStateDto): ComboView {
  const input = {
    count: state.comboCount, lastPlayedOrigCost: state.lastPlayedOrigCost, nextCardComboFreePass: state.nextCardComboFreePass,
    comboCarryoverPending: state.comboCarryoverPending ?? false,
  }
  return { count: state.comboCount, max: state.maxComboThisTurn, next: nextComboCost(input, (heroOf(state)?.statuses.continuity ?? 0) > 0) }
}

/** 今の手で、まだ使えるカードが残っているか（無ければ、ターンを終えるボタンを目立たせる）。 */
export function hasPlayableCard(state: BattleStateDto): boolean {
  return state.hand.some(card => card.currentCost !== null && card.currentCost <= state.energy
    && !card.cardUsageLimitReached && !card.cardPlayRestricted)
}

/** 戦いの始まりの一言。同じ相手が並ぶ時は数で、3 種類以上は「たち」でまとめる。 */
export function encounterLine(names: readonly string[]): string {
  const kinds = [...new Set(names)]
  if (kinds.length === 0) return '敵が現れた！'
  if (kinds.length === 1) return names.length > 1 ? `${kinds[0]}が${names.length}体現れた！` : `${kinds[0]}が現れた！`
  return kinds.length === 2 ? `${kinds.join('と')}が現れた！` : `${kinds[0]}たちが現れた！`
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

/** コストが変わった訳の 1 行。 */
/** コストが、元の数から変わっているか。訳があっても、0 のまま・差し引き 0 なら、書くことは無い。 */
export const costMoved = (demo: Pick<HandCardDemo, 'cost' | 'costOriginal' | 'costChanges'>): boolean =>
  !!demo.costChanges?.length && String(demo.costOriginal ?? '') !== String(demo.cost)

const STATUS_BY_NAME = new Map(Object.entries(STATUS_DEFS).map(([id, { name }]) => [name, id]))
/** 状態の説明に出てくる、その状態自身の補足は出さない（同じ文が 2 つ並ぶ）。 */
export function statusRef(name: string): { kind: 'status'; id: string } | undefined {
  const id = STATUS_BY_NAME.get(name)
  return id === undefined ? undefined : { kind: 'status', id }
}

export function costChangeLine({ kind, value, sourceName, sourceId }: CardCostChangeDto): string {
  const source = kind === 'combo' ? 'コンボ' : sourceName ?? sourceId ?? '効果'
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
