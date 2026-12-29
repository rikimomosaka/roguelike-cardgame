// src/Client/src/v2/battle/checkModel.ts
// 行動確認の画面（ActorCheck.tsx）に出す物を、サーバーの状態から決める純粋関数。ゲームの計算はしない。
// 味方（主人公・呼んだ仲間）は、手札・山札・捨札・除外の中身まで届いているので、そのまま見せる。
// 敵は、今の状態には枚数しか届かない（手札と山札の中身は公開しない）ので、枚数と、図鑑と同じ行動デッキの一覧だけを見せる。
import type {
  BattleCardInstanceDto, BattleStateDto, CharacterSkillCatalogEntryDto, CombatActorDto, UnitDeckEntryDto,
} from '../../api/types'
import { COMBO_GAUGE_MAX, TACTICAL_SKILL_COST, ULTIMATE_SKILL_COST } from '../../screens/battleScreen/comboSkillPresentation'
import { findParticipantForActor, findPrimaryParticipant } from '../../screens/battleScreen/participantPresentation'
import { skillText } from '../ui/labels'
import type { Doer } from './deeds'

export type CheckPileId = 'hand' | 'draw' | 'discard' | 'exhaust' | 'powers'
export type CheckPile = { id: CheckPileId; label: string; cards: readonly BattleCardInstanceDto[]; empty: string; note?: string }

/** 味方の席: カードの中身まで見える。 */
export type SeatCheck = {
  energy: number
  energyPerTurn: number
  drawPerTurn: number | null
  gauge: number
  /** このターンに使った戦技・奥義の回数（説明の文の「残り N 回」に使う）。 */
  skillUses: Readonly<Record<string, number>>
  piles: readonly CheckPile[]
}

/** 敵の席: 枚数だけ。 */
export type FoeCheck = {
  energy: number
  energyPerTurn: number | null
  drawPerTurn: number | null
  counts: readonly { label: string; count: number }[]
}

export type ActorCheck = {
  actor: CombatActorDto
  /** 行動の記録を読む時の名前（席が無い人は null = 行動の記録は出さない）。 */
  doer: Doer | null
  seat: SeatCheck | null
  foe: FoeCheck | null
}

const PILE_TEXT: Readonly<Record<CheckPileId, { label: string; empty: string; note?: string }>> = {
  hand: { label: '手札', empty: '手札にカードはありません。' },
  draw: { label: '山札', empty: '山札にカードはありません。', note: '並びは名前の順です。引く順番は分かりません。' },
  discard: { label: '捨札', empty: '捨札にカードはありません。' },
  exhaust: { label: '除外', empty: '除外されたカードはありません。' },
  powers: { label: 'アーツ', empty: '効果が続いているアーツはありません。' },
}

type Piles = Pick<BattleStateDto, 'hand' | 'drawPile' | 'discardPile' | 'exhaustPile' | 'powerCards'>

function pilesOf(from: Piles): CheckPile[] {
  const list: [CheckPileId, readonly BattleCardInstanceDto[]][] = [
    ['hand', from.hand], ['draw', from.drawPile], ['discard', from.discardPile], ['exhaust', from.exhaustPile], ['powers', from.powerCards],
  ]
  // アーツは、使っている人にだけ出す（呼んだ仲間には、ふつう無い）。
  return list.filter(([id, cards]) => id !== 'powers' || cards.length > 0).map(([id, cards]) => ({ id, cards, ...PILE_TEXT[id] }))
}

/**
 * その人の行動確認に出す物。actorId の人が戦場にいなければ null。
 * 操作している主人公の分は、画面が直下に写している物（手元の最新）を読む。ほかの味方は、その人の席の物。
 */
export function actorCheckOf(state: BattleStateDto, actorId: string): ActorCheck | null {
  const actor = [...state.allies, ...state.enemies].find(one => one.instanceId === actorId)
  if (!actor) return null
  const seat = findParticipantForActor(state, actorId)
  if (seat) {
    const mine = findPrimaryParticipant(state)?.participantId === seat.participantId
    const from = mine ? state : seat
    return {
      actor, doer: { participantId: seat.participantId, actorInstanceId: actorId }, foe: null,
      seat: {
        energy: from.energy, energyPerTurn: from.energyPerTurn, drawPerTurn: seat.drawPerTurn ?? null, gauge: from.comboGauge,
        skillUses: from.characterSkillUsesThisTurn ?? {}, piles: pilesOf(from),
      },
    }
  }
  const foe = state.enemyParticipants?.find(one => one.actorInstanceId === actorId)
  if (!foe) return { actor, doer: null, seat: null, foe: null }
  return {
    actor, doer: { participantId: foe.participantId, actorInstanceId: actorId }, seat: null,
    foe: {
      energy: foe.energy, energyPerTurn: foe.energyPerTurn ?? null, drawPerTurn: foe.drawPerTurn ?? null,
      counts: [
        { label: '手札', count: foe.handCount }, { label: '山札', count: foe.drawPileCount },
        { label: '捨札', count: foe.discardPileCount }, { label: '除外', count: foe.exhaustPileCount },
      ],
    },
  }
}

/** 山札は、引く順番が分からないように、名前の順に並べる（山の一覧と同じ）。ほかは、届いた順。 */
export function orderPile<T extends { name: string }>(id: CheckPileId, cards: readonly T[]): T[] {
  return id === 'draw' ? [...cards].sort((a, b) => a.name.localeCompare(b.name, 'ja')) : [...cards]
}

export type SeatSkill = {
  id: string
  /** 戦技・奥義。 */
  kind: string
  name: string
  description: string
  gaugeCost: number
  energyCost: number
  /** 今のゲージが、要る数に届いている。 */
  charged: boolean
}

const SKILL_KIND: Readonly<Record<string, { kind: string; cost: number }>> = {
  tactical: { kind: '戦技', cost: TACTICAL_SKILL_COST }, ultimate: { kind: '奥義', cost: ULTIMATE_SKILL_COST },
}

/** 味方の戦技・奥義（図鑑の定義）と、今のゲージで届いているか。 */
export function seatSkills(skills: readonly CharacterSkillCatalogEntryDto[] | null | undefined, seat: Pick<SeatCheck, 'gauge' | 'skillUses'>): SeatSkill[] {
  return (skills ?? []).flatMap((skill): SeatSkill[] => {
    const known = SKILL_KIND[skill.id]
    if (!known) return []
    const gaugeCost = skill.comboGaugeCost ?? known.cost
    return [{
      id: skill.id, kind: known.kind, name: skill.name, description: skillText(skill, seat.skillUses[skill.id] ?? 0), gaugeCost,
      energyCost: skill.energyCost ?? 0, charged: seat.gauge >= gaugeCost,
    }]
  })
}

/** ゲージの目盛り（味方のゲージと同じ 10）。 */
export const GAUGE_MAX = COMBO_GAUGE_MAX

/** 敵の行動デッキ（図鑑と同じ一覧）: 同じカードは 1 枚にまとめて、枚数を添える。 */
export function deckCards(deck: readonly UnitDeckEntryDto[] | null | undefined): { cardId: string; upgraded: boolean; count: number }[] {
  const cards = new Map<string, { cardId: string; upgraded: boolean; count: number }>()
  for (const { cardId, upgraded, count } of deck ?? []) {
    if (count <= 0) continue
    const key = `${cardId}:${upgraded ? '+' : ''}`
    const before = cards.get(key)
    cards.set(key, { cardId, upgraded, count: (before?.count ?? 0) + count })
  }
  return [...cards.values()]
}
